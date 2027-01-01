import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import QRCode from 'qrcode'
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  ChevronDown,
  Copy,
  Globe2,
  Lock,
  QrCode,
  RefreshCw,
  Server,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react'
import { getSavedHomeserver, setSavedHomeserver } from '../lib/matrixAdapter'
import {
  DEFAULT_COUNTRY,
  isValidE164,
  normalizeE164,
  type CountryOption,
} from '../data/countries'
import { CountryPickerModal } from './CountryPickerModal'

export interface ProfileMeta {
  fullName?: string
  phone?: string
  countryIso?: string
}

interface AuthScreenProps {
  pendingQrCode?: string | null
  onAuthenticate: (
    op: 'login' | 'register',
    username: string,
    password: string,
    homeserver?: string,
    profileMeta?: ProfileMeta
  ) => Promise<void>
  onAuthenticateToken: (token: string, homeserver?: string) => Promise<void>
}

type OnboardingStep = 'welcome' | 'phone' | 'otp' | 'profile' | 'contacts' | 'login' | 'qr'

interface QrChallenge {
  challengeId: string
  pairCode: string
  secret: string
  qrPayload: string
  expiresAt: number
}

function getDeviceLabel(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser'
  const os = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad/i.test(ua)
      ? 'iOS'
      : /Mac OS X/i.test(ua)
        ? 'macOS'
        : /Windows/i.test(ua)
          ? 'Windows'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Web'
  return `Willow Web (${browser} · ${os})`
}

function formatPairCode(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)}-${code.slice(3)}` : code
}

export function AuthScreen({
  pendingQrCode,
  onAuthenticate,
  onAuthenticateToken,
}: AuthScreenProps) {
  const [step, setStep] = useState<OnboardingStep>('welcome')
  const [homeserver, setHomeserver] = useState(() => getSavedHomeserver())
  const [showServer, setShowServer] = useState(false)

  // Worldwide phone & server-side OTP state
  const [selectedCountry, setSelectedCountry] = useState<CountryOption>(DEFAULT_COUNTRY)
  const [showCountryPicker, setShowCountryPicker] = useState(false)
  const [phone, setPhone] = useState('')
  const [verifiedE164, setVerifiedE164] = useState('')
  const [otpChallengeId, setOtpChallengeId] = useState('')
  const [otpDelivery, setOtpDelivery] = useState<'sms' | 'sandbox_preview' | null>(null)
  const [betaServerCode, setBetaServerCode] = useState('')
  const [otp, setOtp] = useState('')

  // Profile / login state
  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')

  // QR Willow Login state
  const [qrChallenge, setQrChallenge] = useState<QrChallenge | null>(null)
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [qrStatus, setQrStatus] = useState<'loading' | 'pending' | 'approving' | 'expired' | 'rejected' | 'error'>('loading')
  const [qrRemainingSec, setQrRemainingSec] = useState(0)
  const [qrError, setQrError] = useState('')
  const [copiedCode, setCopiedCode] = useState(false)
  const qrPollRef = useRef<number | null>(null)

  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const clearErrorAndGo = (next: OnboardingStep) => {
    setError('')
    setStep(next)
  }

  const requestOtpCode = async () => {
    const e164 = normalizeE164(selectedCountry.dial, phone)
    if (!isValidE164(e164)) {
      setError(`Masukkan nomor telepon yang valid untuk ${selectedCountry.name} (${selectedCountry.dial}).`)
      return false
    }
    setError('')
    setLoading(true)
    try {
      const res = await fetch('/api/auth/otp/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: e164,
          countryIso: selectedCountry.iso,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data?.error || 'Gagal mengirim kode verifikasi.')
      }
      setVerifiedE164(data.phone || e164)
      setOtpChallengeId(String(data.challengeId || ''))
      setOtpDelivery(data.delivery === 'sms' ? 'sms' : 'sandbox_preview')
      setBetaServerCode(typeof data.betaCode === 'string' ? data.betaCode : '')
      setOtp('')
      return true
    } catch (err: any) {
      setError(err?.message || 'Tidak dapat menghubungi layanan verifikasi.')
      return false
    } finally {
      setLoading(false)
    }
  }

  const handlePhoneContinue = async () => {
    const ok = await requestOtpCode()
    if (ok) setStep('otp')
  }

  const handleVerifyOtp = async () => {
    if (!otpChallengeId || otp.length !== 6) return
    setError('')
    setLoading(true)
    try {
      const res = await fetch('/api/auth/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId: otpChallengeId,
          code: otp,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.verified) {
        throw new Error(data?.error || 'Kode verifikasi salah.')
      }
      setVerifiedE164(data.phone || verifiedE164)
      setStep('profile')
    } catch (err: any) {
      setError(err?.message || 'Verifikasi gagal. Silakan coba lagi.')
    } finally {
      setLoading(false)
    }
  }

  const handleMatrixAuth = async (op: 'login' | 'register', e?: FormEvent) => {
    e?.preventDefault()
    setError('')
    setLoading(true)
    try {
      const hs = homeserver.trim().replace(/\/+$/, '') || 'https://web.willowchat.biz.id'
      setSavedHomeserver(hs)
      const userSlug =
        username.trim() ||
        fullName.trim().toLowerCase().replace(/[^a-z0-9_]/g, '') ||
        `user${(verifiedE164 || phone).replace(/\D/g, '').slice(-4) || '01'}`
      const passToUse = password || 'willow-demo-pass'
      const profileMeta: ProfileMeta | undefined =
        op === 'register'
          ? {
              fullName: fullName.trim() || undefined,
              phone: verifiedE164 || undefined,
              countryIso: selectedCountry.iso,
            }
          : undefined
      await onAuthenticate(op, userSlug, passToUse, hs, profileMeta)
    } catch (err: any) {
      setError(err?.message || 'Gagal masuk. Periksa username & kata sandi.')
    } finally {
      setLoading(false)
    }
  }

  const createQrChallenge = useCallback(async () => {
    if (qrPollRef.current !== null) {
      window.clearInterval(qrPollRef.current)
      qrPollRef.current = null
    }
    setQrStatus('loading')
    setQrError('')
    setQrDataUrl('')
    setCopiedCode(false)
    try {
      const res = await fetch('/api/auth/qr/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceLabel: getDeviceLabel() }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.challengeId || !data?.qrPayload) {
        throw new Error(data?.error || 'Gagal membuat sesi QR Willow.')
      }
      const challenge = data as QrChallenge
      setQrChallenge(challenge)
      setQrRemainingSec(Math.max(0, Math.ceil((challenge.expiresAt - Date.now()) / 1000)))

      const url = await QRCode.toDataURL(challenge.qrPayload, {
        width: 240,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: '#084C28', light: '#FFFFFF' },
      })
      setQrDataUrl(url)
      setQrStatus('pending')
    } catch (err: any) {
      setQrStatus('error')
      setQrError(err?.message || 'Tidak dapat menghubungi layanan QR Willow.')
    }
  }, [])

  useEffect(() => {
    if (step !== 'qr') {
      if (qrPollRef.current !== null) {
        window.clearInterval(qrPollRef.current)
        qrPollRef.current = null
      }
      return
    }
    void createQrChallenge()
    return () => {
      if (qrPollRef.current !== null) {
        window.clearInterval(qrPollRef.current)
        qrPollRef.current = null
      }
    }
  }, [step, createQrChallenge])

  useEffect(() => {
    if (step !== 'qr' || !qrChallenge || qrStatus !== 'pending') return

    const countdown = window.setInterval(() => {
      const sec = Math.max(0, Math.ceil((qrChallenge.expiresAt - Date.now()) / 1000))
      setQrRemainingSec(sec)
      if (sec <= 0) {
        setQrStatus('expired')
      }
    }, 1000)

    const poll = window.setInterval(() => {
      void fetch(
        `/api/auth/qr/status/${encodeURIComponent(qrChallenge.challengeId)}?secret=${encodeURIComponent(qrChallenge.secret)}`
      )
        .then(async (res) => {
          const data = await res.json().catch(() => ({}))
          if (data?.status === 'approved' && data?.loginToken) {
            window.clearInterval(poll)
            window.clearInterval(countdown)
            qrPollRef.current = null
            setQrStatus('approving')
            try {
              await onAuthenticateToken(String(data.loginToken), data.homeserverUrl)
            } catch (err: any) {
              setQrStatus('error')
              setQrError(err?.message || 'Token QR gagal digunakan untuk masuk.')
            }
          } else if (data?.status === 'rejected') {
            window.clearInterval(poll)
            window.clearInterval(countdown)
            qrPollRef.current = null
            setQrStatus('rejected')
            setQrError('Permintaan login ditolak dari perangkat lain.')
          } else if (data?.status === 'expired' || res.status === 404) {
            window.clearInterval(poll)
            window.clearInterval(countdown)
            qrPollRef.current = null
            setQrStatus('expired')
          }
        })
        .catch(() => {
          // Ignore transient network errors while polling
        })
    }, 1500)
    qrPollRef.current = poll

    return () => {
      window.clearInterval(countdown)
      window.clearInterval(poll)
      if (qrPollRef.current === poll) qrPollRef.current = null
    }
  }, [step, qrChallenge, qrStatus, onAuthenticateToken])

  const handleCopyPairCode = async () => {
    if (!qrChallenge) return
    try {
      await navigator.clipboard.writeText(formatPairCode(qrChallenge.pairCode))
      setCopiedCode(true)
      window.setTimeout(() => setCopiedCode(false), 1800)
    } catch {
      // Ignore clipboard failure
    }
  }

  const waveBg = (
    <svg
      className="pointer-events-none absolute inset-x-0 bottom-0 h-56 w-full opacity-85"
      viewBox="0 0 430 220"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d="M0,130 C110,70 210,190 430,100 L430,220 L0,220 Z" fill="#E8FBEF" />
      <path
        d="M0,165 C140,120 280,210 430,150 L430,220 L0,220 Z"
        fill="#00C853"
        fillOpacity="0.10"
      />
    </svg>
  )

  const pendingQrBanner = pendingQrCode ? (
    <div className="relative z-10 mx-auto mb-3 w-full max-w-[360px] rounded-2xl border border-willow-primary/35 bg-willow-light/85 px-3.5 py-2.5 text-center text-[12px] font-medium text-willow-wordmark">
      Masuk terlebih dahulu untuk menyetujui tautan <b>QR Willow</b> yang Anda pindai.
    </div>
  ) : null

  const logoLockup = (
    <div className="flex flex-col items-center text-center">
      <img
        src="/logo.svg"
        alt="willow"
        className="mb-2 h-14 w-14 rounded-[16px] shadow-[0_8px_24px_rgba(0,200,83,0.22)]"
      />
      <span className="text-[24px] font-extrabold tracking-[-0.04em] text-willow-wordmark">
        willow
      </span>
    </div>
  )

  if (step === 'welcome') {
    return (
      <div className="relative flex flex-1 flex-col justify-between overflow-y-auto bg-white px-6 pb-8 pt-10">
        {waveBg}
        {pendingQrBanner}
        <div className="relative z-10 mx-auto flex w-full max-w-[360px] flex-1 flex-col items-center justify-center text-center">
          <img
            src="/logo.svg"
            alt="willow"
            className="mb-3 h-20 w-20 rounded-[22px] shadow-[0_12px_32px_rgba(0,200,83,0.25)]"
          />
          <span className="text-[32px] font-extrabold tracking-[-0.04em] text-willow-wordmark">
            willow
          </span>
          <h1 className="mt-5 text-[30px] font-extrabold leading-[1.12] tracking-[-0.04em] text-willow-ink">
            Conversations that turn into{' '}
            <span className="text-willow-primary">work.</span>
          </h1>
          <p className="mt-3 text-[14px] text-willow-muted">
            Terhubung dari seluruh dunia dengan Matrix & QR Willow.
          </p>
        </div>

        <div className="relative z-10 mx-auto w-full max-w-[360px] space-y-2.5">
          <button
            type="button"
            onClick={() => clearErrorAndGo('phone')}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-willow-dark px-5 py-3.5 text-[15px] font-semibold text-white shadow-[0_8px_20px_rgba(11,122,62,0.22)] transition hover:brightness-105"
          >
            <span>Get started</span>
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => clearErrorAndGo('qr')}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-willow-primary/35 bg-willow-light/70 px-5 py-3 text-[14px] font-semibold text-willow-wordmark transition hover:bg-willow-light"
          >
            <QrCode className="h-4 w-4 text-willow-dark" />
            <span>Masuk dengan QR Willow</span>
          </button>
          <button
            type="button"
            onClick={() => clearErrorAndGo('login')}
            className="inline-flex w-full cursor-pointer items-center justify-center rounded-full border border-willow-border bg-white/90 px-5 py-3 text-[14px] font-semibold text-willow-dark transition hover:bg-willow-light/60"
          >
            Sudah punya akun? Masuk
          </button>
          <p className="pt-1 text-center text-[11px] text-willow-muted">
            Terms of Service · Privacy Policy
          </p>
        </div>
      </div>
    )
  }

  if (step === 'qr') {
    const mm = String(Math.floor(qrRemainingSec / 60)).padStart(2, '0')
    const ss = String(qrRemainingSec % 60).padStart(2, '0')

    return (
      <div className="relative flex flex-1 flex-col justify-between overflow-y-auto bg-white px-6 pb-8 pt-6">
        {waveBg}
        <div className="relative z-10 flex items-center justify-between">
          <button
            type="button"
            onClick={() => clearErrorAndGo('welcome')}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-willow-light text-willow-dark"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <span className="rounded-full bg-willow-light px-3 py-1 text-[11.5px] font-semibold text-willow-wordmark">
            Matrix QR Login
          </span>
        </div>

        <div className="relative z-10 mx-auto flex w-full max-w-[360px] flex-1 flex-col items-center justify-center text-center">
          {logoLockup}
          <h2 className="mt-4 text-[23px] font-extrabold leading-tight tracking-[-0.03em] text-willow-ink">
            Masuk dengan <span className="text-willow-primary">QR Willow</span>
          </h2>
          <p className="mt-1 text-[12.5px] text-willow-muted">
            Pindai dari aplikasi Willow yang sudah login atau masukkan kode tautan.
          </p>

          <div className="relative mt-5 flex h-[228px] w-[228px] items-center justify-center rounded-3xl border border-willow-border bg-white p-3 shadow-md">
            {qrStatus === 'loading' && (
              <div className="flex flex-col items-center gap-2 text-willow-muted">
                <RefreshCw className="h-6 w-6 animate-spin text-willow-primary" />
                <span className="text-[12px] font-medium">Membuat QR aman…</span>
              </div>
            )}

            {(qrStatus === 'pending' || qrStatus === 'approving') && qrDataUrl && (
              <>
                <img
                  src={qrDataUrl}
                  alt="Kode QR Login Willow"
                  className={`h-[200px] w-[200px] rounded-xl ${qrStatus === 'approving' ? 'opacity-30' : ''}`}
                />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <img
                    src="/logo.svg"
                    alt=""
                    className="h-11 w-11 rounded-xl bg-white p-1 shadow-md ring-2 ring-white"
                  />
                </div>
                {qrStatus === 'approving' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center rounded-3xl bg-white/80">
                    <RefreshCw className="h-7 w-7 animate-spin text-willow-primary" />
                    <p className="mt-2 text-[13px] font-bold text-willow-wordmark">
                      Terverifikasi, menghubungkan…
                    </p>
                  </div>
                )}
              </>
            )}

            {(qrStatus === 'expired' || qrStatus === 'rejected' || qrStatus === 'error') && (
              <div className="flex flex-col items-center gap-3 px-4">
                <QrCode className="h-10 w-10 text-willow-muted" />
                <p className="text-[12.5px] font-semibold text-willow-ink">
                  {qrStatus === 'expired'
                    ? 'Kode QR sudah kedaluwarsa'
                    : qrError || 'Gagal memuat QR Willow'}
                </p>
                <button
                  type="button"
                  onClick={() => void createQrChallenge()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-willow-dark px-4 py-2 text-[12.5px] font-semibold text-white"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Buat QR Baru</span>
                </button>
              </div>
            )}
          </div>

          {qrChallenge && (qrStatus === 'pending' || qrStatus === 'approving') && (
            <div className="mt-3.5 flex w-full items-center justify-between rounded-2xl border border-willow-border bg-willow-surface/80 px-3.5 py-2.5">
              <div className="text-left">
                <p className="text-[10.5px] font-semibold uppercase tracking-wide text-willow-muted">
                  Kode Tautan · Berlaku {mm}:{ss}
                </p>
                <p className="font-mono text-[18px] font-extrabold tracking-[0.14em] text-willow-wordmark">
                  {formatPairCode(qrChallenge.pairCode)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyPairCode()}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-willow-border bg-white px-3 py-1.5 text-[12px] font-semibold text-willow-dark hover:bg-willow-light"
              >
                {copiedCode ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-willow-primary" />
                    <span>Disalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Salin</span>
                  </>
                )}
              </button>
            </div>
          )}

          <ol className="mt-4 w-full space-y-1.5 rounded-2xl border border-willow-border bg-white/90 p-3.5 text-left text-[12px] text-willow-muted">
            <li>
              <b className="text-willow-ink">1.</b> Buka Willow di perangkat yang sudah masuk.
            </li>
            <li>
              <b className="text-willow-ink">2.</b> Masuk ke <b>Saya → Perangkat & Sinkronisasi</b>.
            </li>
            <li>
              <b className="text-willow-ink">3.</b> Pindai QR ini atau masukkan kode 6 karakter di atas.
            </li>
          </ol>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-[12.5px] font-semibold">
            <button
              type="button"
              onClick={() => clearErrorAndGo('phone')}
              className="cursor-pointer text-willow-dark hover:underline"
            >
              Gunakan nomor telepon
            </button>
            <button
              type="button"
              onClick={() => clearErrorAndGo('login')}
              className="cursor-pointer text-willow-muted hover:text-willow-ink"
            >
              Password Matrix
            </button>
          </div>
        </div>
        <div className="h-2" />
      </div>
    )
  }

  if (step === 'phone') {
    return (
      <div className="relative flex flex-1 flex-col justify-between overflow-y-auto bg-white px-6 pb-8 pt-6">
        {waveBg}
        <div className="relative z-10">
          <button
            type="button"
            onClick={() => clearErrorAndGo('welcome')}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-willow-light text-willow-dark"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        </div>

        <div className="relative z-10 mx-auto flex w-full max-w-[360px] flex-1 flex-col justify-center">
          {pendingQrBanner}
          {logoLockup}
          <h2 className="mt-5 text-center text-[24px] font-extrabold leading-tight tracking-[-0.03em] text-willow-ink">
            Continue with your{' '}
            <span className="text-willow-primary">phone number</span>
          </h2>
          <p className="mt-1.5 text-center text-[13px] text-willow-muted">
            Kami akan mengirimkan kode verifikasi 6 digit untuk masuk.
          </p>

          <div className="mt-6 grid grid-cols-[112px_1fr] gap-2">
            <button
              type="button"
              onClick={() => setShowCountryPicker(true)}
              aria-label="Pilih kode negara"
              className="flex cursor-pointer items-center justify-center gap-1 rounded-full border border-willow-border bg-willow-surface px-2.5 py-3 text-[14px] font-semibold text-willow-ink transition hover:border-willow-primary"
            >
              <span className="text-[16px] leading-none">{selectedCountry.flag}</span>
              <span>{selectedCountry.dial}</span>
              <ChevronDown className="h-3.5 w-3.5 text-willow-muted" />
            </button>
            <input
              type="tel"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value)
                if (error) setError('')
              }}
              placeholder={selectedCountry.sample}
              className="w-full rounded-full border border-willow-border bg-white px-4 py-3 text-[15px] text-willow-ink outline-none focus:border-willow-primary focus:ring-4 focus:ring-[#00C853]/12"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowCountryPicker(true)}
            className="mt-2 inline-flex cursor-pointer items-center justify-center gap-1.5 text-[11.5px] font-medium text-willow-muted hover:text-willow-dark"
          >
            <Globe2 className="h-3.5 w-3.5 text-willow-primary" />
            <span>{selectedCountry.name} · Tersedia untuk pengguna dari seluruh dunia</span>
          </button>

          {error && (
            <p className="mt-3 rounded-2xl bg-red-50 px-3.5 py-2 text-center text-[12px] font-medium text-willow-danger">
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={() => void handlePhoneContinue()}
            className="mt-4 inline-flex w-full cursor-pointer items-center justify-center rounded-full bg-willow-dark px-5 py-3.5 text-[15px] font-semibold text-white shadow-[0_8px_20px_rgba(11,122,62,0.22)] disabled:opacity-60"
          >
            {loading ? 'Mengirim kode…' : 'Continue'}
          </button>

          <button
            type="button"
            onClick={() => clearErrorAndGo('qr')}
            className="mt-2.5 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-willow-primary/35 bg-willow-light/70 px-5 py-3 text-[13.5px] font-semibold text-willow-wordmark transition hover:bg-willow-light"
          >
            <QrCode className="h-4 w-4 text-willow-dark" />
            <span>Masuk dengan QR Willow</span>
          </button>

          <button
            type="button"
            onClick={() => clearErrorAndGo('login')}
            className="mt-3 cursor-pointer text-center text-[13px] font-semibold text-willow-dark hover:underline"
          >
            Sudah punya akun? Masuk langsung
          </button>

          <div className="mt-5 flex items-center justify-center gap-1.5 text-[11.5px] text-willow-muted">
            <ShieldCheck className="h-4 w-4 shrink-0 text-willow-primary" />
            <span>Nomor Anda digunakan untuk menghubungkan kontak di seluruh dunia.</span>
          </div>
        </div>
        <div className="h-4" />

        {showCountryPicker && (
          <CountryPickerModal
            selectedIso={selectedCountry.iso}
            onSelect={(country) => {
              setSelectedCountry(country)
              setError('')
            }}
            onClose={() => setShowCountryPicker(false)}
          />
        )}
      </div>
    )
  }

  if (step === 'otp') {
    const digits = otp.padEnd(6, ' ').slice(0, 6).split('')
    return (
      <div className="relative flex flex-1 flex-col justify-between overflow-y-auto bg-white px-6 pb-8 pt-6">
        {waveBg}
        <div className="relative z-10">
          <button
            type="button"
            onClick={() => clearErrorAndGo('phone')}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-willow-light text-willow-dark"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        </div>

        <div className="relative z-10 mx-auto flex w-full max-w-[360px] flex-1 flex-col justify-center">
          {logoLockup}
          <h2 className="mt-5 text-center text-[24px] font-extrabold tracking-[-0.03em] text-willow-ink">
            Verify your number
          </h2>
          <p className="mt-1.5 text-center text-[13px] text-willow-muted">
            Masukkan 6 digit kode yang dikirim ke{' '}
            <span className="font-semibold text-willow-dark">
              {selectedCountry.flag} {verifiedE164}
            </span>
          </p>

          <div className="relative mt-6 grid grid-cols-6 gap-2">
            {digits.map((d, idx) => (
              <div
                key={idx}
                className={`flex h-13 items-center justify-center rounded-2xl border bg-white text-[22px] font-bold shadow-xs ${
                  d.trim() ? 'border-willow-primary text-willow-ink' : 'border-willow-border text-willow-muted'
                }`}
              >
                {d.trim()}
              </div>
            ))}
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={otp}
              onChange={(e) => {
                setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
                if (error) setError('')
              }}
              className="absolute inset-0 h-full w-full cursor-text opacity-0"
              aria-label="Kode OTP 6 digit"
            />
          </div>

          {otpDelivery === 'sandbox_preview' && betaServerCode && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl border border-willow-primary/30 bg-willow-light/70 px-3 py-2 text-[11.5px] text-willow-wordmark">
              <span>
                Mode Beta Server: SMS gateway belum aktif — kode verifikasi dari server:{' '}
                <b className="font-mono tracking-wider">{betaServerCode}</b>
              </span>
              <button
                type="button"
                onClick={() => setOtp(betaServerCode)}
                className="shrink-0 cursor-pointer rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-willow-dark shadow-xs hover:bg-willow-surface"
              >
                Tempel kode
              </button>
            </div>
          )}

          {otpDelivery === 'sms' && (
            <p className="mt-3 text-center text-[11.5px] text-willow-muted">
              Kode dikirim melalui SMS ke nomor Anda. Berlaku 5 menit.
            </p>
          )}

          {error && (
            <p className="mt-3 rounded-2xl bg-red-50 px-3.5 py-2 text-center text-[12px] font-medium text-willow-danger">
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={otp.length < 6 || loading}
            onClick={() => void handleVerifyOtp()}
            className="mt-5 inline-flex w-full cursor-pointer items-center justify-center rounded-full bg-willow-dark px-5 py-3.5 text-[15px] font-semibold text-white shadow-[0_8px_20px_rgba(11,122,62,0.22)] disabled:opacity-50"
          >
            {loading ? 'Memverifikasi…' : 'Verify'}
          </button>

          <div className="mt-3 flex justify-center gap-4 text-[12.5px] font-semibold text-willow-dark">
            <button
              type="button"
              disabled={loading}
              onClick={() => void requestOtpCode()}
              className="cursor-pointer disabled:opacity-50"
            >
              Kirim ulang kode
            </button>
            <button
              type="button"
              onClick={() => clearErrorAndGo('phone')}
              className="cursor-pointer text-willow-muted"
            >
              Ubah nomor
            </button>
          </div>
        </div>
        <div className="h-4" />
      </div>
    )
  }

  if (step === 'profile') {
    return (
      <div className="relative flex flex-1 flex-col justify-between overflow-y-auto bg-white px-6 pb-8 pt-6">
        {waveBg}
        <div className="relative z-10">
          <button
            type="button"
            onClick={() => clearErrorAndGo('otp')}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-willow-light text-willow-dark"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        </div>

        <div className="relative z-10 mx-auto flex w-full max-w-[360px] flex-1 flex-col justify-center">
          {logoLockup}
          <h2 className="mt-4 text-center text-[24px] font-extrabold tracking-[-0.03em] text-willow-ink">
            Create your <span className="text-willow-primary">profile</span>
          </h2>
          <p className="mt-1 text-center text-[13px] text-willow-muted">
            Pilih nama tampilan dan username Matrix Anda.
          </p>

          <div className="relative mx-auto my-5 flex h-24 w-24 items-center justify-center rounded-full bg-willow-light text-[28px] font-bold text-willow-dark ring-4 ring-white shadow-md">
            {(fullName || username || 'W').slice(0, 2).toUpperCase()}
            <span className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full bg-willow-primary text-white ring-2 ring-white">
              <Camera className="h-4 w-4" />
            </span>
          </div>

          <div className="grid gap-2.5">
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nama lengkap"
              className="w-full rounded-full border border-willow-border bg-white px-4 py-3 text-[14.5px] outline-none focus:border-willow-primary"
            />
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="@username (untuk chat seluruh dunia)"
              className="w-full rounded-full border border-willow-border bg-white px-4 py-3 text-[14.5px] outline-none focus:border-willow-primary"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Kata sandi akun (min. 6 karakter)"
              className="w-full rounded-full border border-willow-border bg-white px-4 py-3 text-[14.5px] outline-none focus:border-willow-primary"
            />
          </div>

          <button
            type="button"
            onClick={() => clearErrorAndGo('contacts')}
            className="mt-5 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-willow-dark px-5 py-3.5 text-[15px] font-semibold text-white shadow-[0_8px_20px_rgba(11,122,62,0.22)]"
          >
            <span>Continue</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
        <div className="h-4" />
      </div>
    )
  }

  if (step === 'contacts') {
    return (
      <div className="relative flex flex-1 flex-col justify-between overflow-y-auto bg-white px-6 pb-8 pt-6">
        {waveBg}
        <div className="relative z-10">
          <button
            type="button"
            onClick={() => clearErrorAndGo('profile')}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-willow-light text-willow-dark"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        </div>

        <div className="relative z-10 mx-auto flex w-full max-w-[360px] flex-1 flex-col justify-center text-center">
          {logoLockup}
          <span className="mx-auto mt-4 inline-block rounded-full bg-willow-light px-3 py-1 text-[11px] font-semibold text-willow-dark">
            ✦ Opsional namun disarankan
          </span>
          <h2 className="mt-2.5 text-[24px] font-extrabold tracking-[-0.03em] text-willow-ink">
            Find people you know
          </h2>
          <p className="mt-1.5 text-[13px] text-willow-muted">
            Izinkan sinkronisasi kontak untuk melihat rekan tim yang sudah aktif di Willow di seluruh dunia.
          </p>

          <div className="mx-auto my-6 flex items-center justify-center gap-3 rounded-3xl border border-willow-border bg-willow-surface/80 p-5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-willow-light text-willow-dark">
              <Users className="h-6 w-6" />
            </div>
            <RefreshCw className="h-5 w-5 text-willow-primary" />
            <div className="flex -space-x-2">
              {['AN', 'RI', 'NA'].map((av) => (
                <span
                  key={av}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-willow-primary text-[12px] font-bold text-white ring-2 ring-white"
                >
                  {av}
                </span>
              ))}
            </div>
          </div>

          {error && (
            <p className="mb-3 rounded-2xl bg-red-50 px-3.5 py-2 text-[12px] font-medium text-willow-danger">
              {error}
            </p>
          )}

          <div className="grid gap-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleMatrixAuth('register')}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-willow-dark px-5 py-3.5 text-[15px] font-semibold text-white shadow-[0_8px_20px_rgba(11,122,62,0.22)] disabled:opacity-60"
            >
              <span>{loading ? 'Mendaftarkan akun…' : 'Sync contacts & Masuk'}</span>
              {!loading && <ArrowRight className="h-4 w-4" />}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleMatrixAuth('register')}
              className="inline-flex w-full cursor-pointer items-center justify-center rounded-full border border-willow-border bg-white px-5 py-3 text-[14px] font-semibold text-willow-ink"
            >
              Lewati dulu
            </button>
          </div>

          <p className="mt-4 text-[11px] text-willow-muted">
            🔒 Chat pribadi tetap privat. AI tidak membaca chat pribadi Anda secara default.
          </p>
        </div>
        <div className="h-4" />
      </div>
    )
  }

  // Direct Login / Register screen
  return (
    <div className="relative flex flex-1 flex-col justify-between overflow-y-auto bg-white px-6 pb-8 pt-6">
      {waveBg}
      <div className="relative z-10">
        <button
          type="button"
          onClick={() => clearErrorAndGo('welcome')}
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-willow-light text-willow-dark"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
      </div>

      <div className="relative z-10 mx-auto flex w-full max-w-[360px] flex-1 flex-col justify-center">
        {pendingQrBanner}
        <div className="mb-6 flex flex-col items-center text-center">
          {logoLockup}
          <h1 className="mt-3 text-[22px] font-bold tracking-[-0.03em] text-willow-ink">
            Masuk ke Willow
          </h1>
          <p className="mt-1 text-[13px] text-willow-muted">
            Gunakan akun Matrix Anda atau tautkan via QR Willow.
          </p>
        </div>

        <form onSubmit={(e) => void handleMatrixAuth('login', e)} className="grid gap-3">
          <div className="relative">
            <User className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-willow-muted" />
            <input
              className="w-full rounded-full border border-willow-border bg-white py-3.5 pl-11 pr-4 text-[15px] text-willow-ink outline-none focus:border-willow-primary focus:ring-4 focus:ring-[#00C853]/12"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Username (contoh: anna)"
              required
              autoComplete="username"
            />
          </div>

          <div className="relative">
            <Lock className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-willow-muted" />
            <input
              className="w-full rounded-full border border-willow-border bg-white py-3.5 pl-11 pr-4 text-[15px] text-willow-ink outline-none focus:border-willow-primary focus:ring-4 focus:ring-[#00C853]/12"
              type="password"
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Kata sandi"
              required
            />
          </div>

          {error && (
            <p className="rounded-2xl bg-red-50 px-3.5 py-2 text-center text-[12px] font-medium text-willow-danger">
              {error}
            </p>
          )}

          <button
            className="mt-1 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-willow-dark px-5 py-3.5 text-[15px] font-semibold text-white shadow-[0_8px_20px_rgba(11,122,62,0.22)] disabled:opacity-60"
            type="submit"
            disabled={loading}
          >
            <span>{loading ? 'Menghubungkan…' : 'Masuk'}</span>
            {!loading && <ArrowRight className="h-4 w-4" />}
          </button>

          <button
            className="inline-flex w-full cursor-pointer items-center justify-center rounded-full border border-willow-border bg-white px-5 py-3 text-[14px] font-semibold text-willow-dark hover:bg-willow-light/60 disabled:opacity-60"
            type="button"
            disabled={loading}
            onClick={() => void handleMatrixAuth('register')}
          >
            Daftar Akun Baru di Server
          </button>

          <button
            type="button"
            onClick={() => clearErrorAndGo('qr')}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-willow-primary/35 bg-willow-light/70 px-5 py-3 text-[14px] font-semibold text-willow-wordmark transition hover:bg-willow-light"
          >
            <QrCode className="h-4 w-4 text-willow-dark" />
            <span>Masuk dengan QR Willow</span>
          </button>

          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={() => setShowServer((v) => !v)}
              className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] font-medium text-willow-muted hover:text-willow-ink"
            >
              <Server className="h-3.5 w-3.5 text-willow-primary" />
              <span>Server: {homeserver.replace(/^https?:\/\//, '')}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${showServer ? 'rotate-180' : ''}`}
              />
            </button>

            {showServer && (
              <div className="mt-2.5 grid gap-2 rounded-2xl border border-willow-border bg-willow-surface p-3 text-left">
                <input
                  className="w-full rounded-xl border border-willow-border bg-white px-3 py-2 text-[13px] text-willow-ink outline-none focus:border-willow-primary"
                  type="url"
                  value={homeserver}
                  onChange={(e) => setHomeserver(e.target.value)}
                />
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'Willow Server', url: 'https://web.willowchat.biz.id' },
                    { label: 'matrix.org', url: 'https://matrix.org' },
                  ].map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => setHomeserver(preset.url)}
                      className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-semibold ${
                        homeserver === preset.url
                          ? 'bg-willow-primary text-white'
                          : 'bg-white text-willow-muted border border-willow-border'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </form>
      </div>
      <div className="h-4" />
    </div>
  )
}
