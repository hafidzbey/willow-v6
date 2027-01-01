import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import QRCode from 'qrcode'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  Globe2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  User,
} from 'lucide-react'
import {
  completeQrLogin,
  createQrChallenge,
  pollQrStatus,
  requestOtp,
  updateMyProfile,
  verifyOtp,
  type QrChallengeDto,
} from '../lib/willowApiAdapter'
import {
  DEFAULT_COUNTRY,
  isValidE164,
  normalizeE164,
  type CountryOption,
} from '../data/countries'
import { CountryPickerModal } from './CountryPickerModal'

interface AuthScreenProps {
  pendingQrCode?: string | null
  onAuthenticated: (displayUser: string, method: 'otp' | 'qr') => Promise<void>
}

type OnboardingStep = 'welcome' | 'phone' | 'otp' | 'profile' | 'qr'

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

export function AuthScreen({ pendingQrCode, onAuthenticated }: AuthScreenProps) {
  const [step, setStep] = useState<OnboardingStep>('welcome')
  const [selectedCountry, setSelectedCountry] = useState<CountryOption>(DEFAULT_COUNTRY)
  const [showCountryPicker, setShowCountryPicker] = useState(false)
  const [phone, setPhone] = useState('')
  const [e164Phone, setE164Phone] = useState('')
  const [otpToken, setOtpToken] = useState('')
  const [devCodeHint, setDevCodeHint] = useState('')
  const [otp, setOtp] = useState('')

  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [pendingUserLabel, setPendingUserLabel] = useState('')

  const [qrChallenge, setQrChallenge] = useState<QrChallengeDto | null>(null)
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [qrStatus, setQrStatus] = useState<
    'loading' | 'pending' | 'approving' | 'expired' | 'rejected' | 'error'
  >('loading')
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

  const handleRequestOtp = async () => {
    const e164 = normalizeE164(selectedCountry.dial, phone)
    if (!isValidE164(e164)) {
      setError(
        `Masukkan nomor telepon yang valid untuk ${selectedCountry.name} (${selectedCountry.dial}).`
      )
      return false
    }
    setError('')
    setLoading(true)
    try {
      const res = await requestOtp(e164, selectedCountry.iso)
      setE164Phone(e164)
      setOtpToken(res.otpToken)
      setDevCodeHint(res.devCode || '')
      setOtp('')
      return true
    } catch (err: unknown) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Gagal mengirim kode verifikasi OTP.'
      )
      return false
    } finally {
      setLoading(false)
    }
  }

  const handlePhoneSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const ok = await handleRequestOtp()
    if (ok) setStep('otp')
  }

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault()
    if (!otpToken || otp.length !== 6) return
    setError('')
    setLoading(true)
    try {
      const { session, isNewUser } = await verifyOtp(otpToken, otp)
      const label = session.username || session.displayName || session.userId.slice(0, 8)
      if (isNewUser || session.displayName === 'New member') {
        setPendingUserLabel(label)
        setFullName(session.displayName === 'New member' ? '' : session.displayName)
        setUsername(session.username || '')
        setStep('profile')
      } else {
        await onAuthenticated(label, 'otp')
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Kode OTP tidak valid atau sudah kedaluwarsa.'
      )
    } finally {
      setLoading(false)
    }
  }

  const handleProfileSave = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const cleanName = fullName.trim()
      const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '')
      await updateMyProfile({
        displayName: cleanName || undefined,
        username: cleanUsername || undefined,
      })
      await onAuthenticated(cleanUsername || cleanName || pendingUserLabel, 'otp')
    } catch (err: unknown) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Gagal menyimpan profil. Coba username lain.'
      )
    } finally {
      setLoading(false)
    }
  }

  const startQrFlow = useCallback(async () => {
    if (qrPollRef.current !== null) {
      window.clearInterval(qrPollRef.current)
      qrPollRef.current = null
    }
    setQrStatus('loading')
    setQrError('')
    setQrDataUrl('')
    setCopiedCode(false)
    try {
      const challenge = await createQrChallenge(getDeviceLabel())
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
    } catch (err: unknown) {
      setQrStatus('error')
      setQrError(
        err instanceof Error && err.message
          ? err.message
          : 'Tidak dapat menghubungi layanan QR Willow.'
      )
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
    void startQrFlow()
    return () => {
      if (qrPollRef.current !== null) {
        window.clearInterval(qrPollRef.current)
        qrPollRef.current = null
      }
    }
  }, [step, startQrFlow])

  useEffect(() => {
    if (step !== 'qr' || !qrChallenge || qrStatus !== 'pending') return

    const countdown = window.setInterval(() => {
      const sec = Math.max(0, Math.ceil((qrChallenge.expiresAt - Date.now()) / 1000))
      setQrRemainingSec(sec)
      if (sec <= 0) setQrStatus('expired')
    }, 1000)

    const poll = window.setInterval(() => {
      void pollQrStatus(qrChallenge.challengeId, qrChallenge.secret)
        .then(async (res) => {
          if (res.status === 'approved' && res.auth) {
            window.clearInterval(poll)
            window.clearInterval(countdown)
            qrPollRef.current = null
            setQrStatus('approving')
            const session = completeQrLogin(res.auth)
            await onAuthenticated(
              session.username || session.displayName || session.userId.slice(0, 8),
              'qr'
            )
          } else if (res.status === 'rejected') {
            window.clearInterval(poll)
            window.clearInterval(countdown)
            qrPollRef.current = null
            setQrStatus('rejected')
            setQrError('Permintaan login ditolak dari perangkat lain.')
          }
        })
        .catch(() => {
          // ignore transient poll errors until TTL expires
        })
    }, 1500)
    qrPollRef.current = poll

    return () => {
      window.clearInterval(countdown)
      window.clearInterval(poll)
      if (qrPollRef.current === poll) qrPollRef.current = null
    }
  }, [step, qrChallenge, qrStatus, onAuthenticated])

  const handleCopyPairCode = async () => {
    if (!qrChallenge) return
    try {
      await navigator.clipboard.writeText(formatPairCode(qrChallenge.pairCode))
      setCopiedCode(true)
      window.setTimeout(() => setCopiedCode(false), 1800)
    } catch {
      // clipboard blocked
    }
  }

  return (
    <div className="flex min-h-full w-full items-center justify-center bg-willow-surface px-4 py-8">
      <div className="w-full max-w-[430px] rounded-[28px] border border-willow-border bg-white p-6 shadow-[0_18px_60px_rgba(11,122,62,0.08)] sm:p-8">
        {pendingQrCode && (
          <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12px] text-amber-900">
            Masuk terlebih dahulu untuk menyetujui tautan QR perangkat baru.
          </div>
        )}

        {step === 'welcome' && (
          <div className="space-y-6 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-willow-light shadow-sm">
              <img src="/logo.svg" alt="Willow" className="h-11 w-11" />
            </div>
            <div>
              <h1 className="text-[28px] font-extrabold tracking-[-0.03em] text-willow-wordmark">
                willow
              </h1>
              <p className="mt-1.5 text-[14px] text-willow-muted">
                Messenger kerja, panggilan video & kolaborasi real-time.
                Terhubung langsung ke API NestJS & Stream Video.
              </p>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => clearErrorAndGo('phone')}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-willow-primary py-3.5 text-[14.5px] font-bold text-white shadow-[0_6px_20px_rgba(0,200,83,0.28)] transition hover:brightness-95"
              >
                <span>Lanjutkan dengan Nomor HP</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => clearErrorAndGo('qr')}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-willow-border bg-white py-3 text-[14px] font-semibold text-willow-dark transition hover:bg-willow-light"
              >
                <QrCode className="h-4 w-4" />
                <span>Masuk dengan QR Willow</span>
              </button>
            </div>

            <div className="flex items-center justify-center gap-1.5 text-[11.5px] text-willow-muted">
              <ShieldCheck className="h-4 w-4 text-willow-primary" />
              <span>Satu akun terpadu untuk Web & Android</span>
            </div>
          </div>
        )}

        {step === 'phone' && (
          <form onSubmit={handlePhoneSubmit} className="space-y-4">
            <button
              type="button"
              onClick={() => clearErrorAndGo('welcome')}
              aria-label="Kembali"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-surface"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div>
              <h2 className="text-[22px] font-extrabold tracking-[-0.02em] text-willow-ink">
                Masukkan nomor HP Anda
              </h2>
              <p className="mt-1 text-[13px] text-willow-muted">
                Kami akan mengirimkan kode verifikasi 6 digit untuk masuk atau daftar otomatis.
              </p>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowCountryPicker(true)}
                className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-2xl border border-willow-border bg-willow-surface px-3 py-3 text-[14px] font-semibold text-willow-ink hover:border-willow-primary"
              >
                <span>{selectedCountry.flag}</span>
                <span>{selectedCountry.dial}</span>
                <ChevronDown className="h-3.5 w-3.5 text-willow-muted" />
              </button>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="812 3456 7890"
                autoFocus
                required
                className="min-w-0 flex-1 rounded-2xl border border-willow-border bg-white px-4 py-3 text-[15px] text-willow-ink outline-none focus:border-willow-primary"
              />
            </div>

            {error && (
              <p className="rounded-2xl bg-red-50 px-3.5 py-2.5 text-[12.5px] font-medium text-willow-danger">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading || !phone.trim()}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-willow-primary py-3.5 text-[14.5px] font-bold text-white disabled:opacity-55"
            >
              <span>{loading ? 'Mengirim kode…' : 'Kirim Kode OTP'}</span>
            </button>

            <p className="flex items-center justify-center gap-1 text-[11.5px] text-willow-muted">
              <Globe2 className="h-3.5 w-3.5 text-willow-primary" />
              <span>Mendukung nomor telepon dari 200+ negara</span>
            </p>
          </form>
        )}

        {step === 'otp' && (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <button
              type="button"
              onClick={() => clearErrorAndGo('phone')}
              aria-label="Kembali"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-surface"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div>
              <h2 className="text-[22px] font-extrabold text-willow-ink">
                Verifikasi kode OTP
              </h2>
              <p className="mt-1 text-[13px] text-willow-muted">
                Masukkan 6 digit kode untuk <b className="text-willow-ink">{e164Phone}</b>.
              </p>
            </div>

            {devCodeHint && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12px] text-amber-900">
                Mode staging (OTP console): kode Anda{' '}
                <b className="font-mono tracking-wider">{devCodeHint}</b>
              </div>
            )}

            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••••"
              autoFocus
              required
              className="w-full rounded-2xl border border-willow-border bg-white px-4 py-3.5 text-center font-mono text-[24px] font-bold tracking-[0.4em] text-willow-ink outline-none focus:border-willow-primary"
            />

            {error && (
              <p className="rounded-2xl bg-red-50 px-3.5 py-2.5 text-[12.5px] font-medium text-willow-danger">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading || otp.length !== 6}
              className="w-full cursor-pointer rounded-full bg-willow-primary py-3.5 text-[14.5px] font-bold text-white disabled:opacity-55"
            >
              {loading ? 'Memverifikasi…' : 'Verifikasi & Masuk'}
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => void handleRequestOtp()}
              className="w-full cursor-pointer rounded-full py-2 text-[12.5px] font-semibold text-willow-dark hover:bg-willow-surface"
            >
              Kirim ulang kode OTP
            </button>
          </form>
        )}

        {step === 'profile' && (
          <form onSubmit={handleProfileSave} className="space-y-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-willow-light text-willow-dark">
              <User className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-[22px] font-extrabold text-willow-ink">
                Lengkapi profil Anda
              </h2>
              <p className="mt-1 text-[13px] text-willow-muted">
                Pilih nama tampilan dan username agar mudah ditemukan rekan Anda.
              </p>
            </div>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nama lengkap"
              required
              className="w-full rounded-2xl border border-willow-border bg-white px-4 py-3 text-[15px] text-willow-ink outline-none focus:border-willow-primary"
            />
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
              placeholder="Username (opsional, mis: anna)"
              className="w-full rounded-2xl border border-willow-border bg-white px-4 py-3 text-[15px] text-willow-ink outline-none focus:border-willow-primary"
            />
            {error && (
              <p className="rounded-2xl bg-red-50 px-3.5 py-2.5 text-[12.5px] font-medium text-willow-danger">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={loading || !fullName.trim()}
              className="w-full cursor-pointer rounded-full bg-willow-primary py-3.5 text-[14.5px] font-bold text-white disabled:opacity-55"
            >
              {loading ? 'Menyimpan…' : 'Mulai Gunakan Willow'}
            </button>
          </form>
        )}

        {step === 'qr' && (
          <div className="space-y-4 text-center">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => clearErrorAndGo('welcome')}
                aria-label="Kembali"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-surface"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <span className="text-[13px] font-bold text-willow-dark">
                QR Willow Login
              </span>
              <span className="w-9" />
            </div>

            <div className="mx-auto flex h-[260px] w-[260px] items-center justify-center rounded-3xl border border-willow-border bg-willow-surface p-3">
              {qrStatus === 'loading' && (
                <p className="text-[13px] text-willow-muted">Membuat kode QR…</p>
              )}
              {(qrStatus === 'pending' || qrStatus === 'approving') && qrDataUrl && (
                <img src={qrDataUrl} alt="QR Login Willow" className="h-full w-full rounded-2xl" />
              )}
              {(qrStatus === 'expired' || qrStatus === 'rejected' || qrStatus === 'error') && (
                <div className="space-y-2.5 px-3">
                  <p className="text-[13px] text-willow-ink">
                    {qrError || 'Kode QR sudah kedaluwarsa.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => void startQrFlow()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-willow-primary px-4 py-2 text-[12.5px] font-semibold text-white"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Muat QR Baru</span>
                  </button>
                </div>
              )}
            </div>

            {qrChallenge && qrStatus === 'pending' && (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => void handleCopyPairCode()}
                  className="mx-auto inline-flex cursor-pointer items-center gap-2 rounded-full border border-willow-border bg-willow-surface px-4 py-1.5 font-mono text-[14px] font-bold tracking-widest text-willow-wordmark"
                >
                  <span>{formatPairCode(qrChallenge.pairCode)}</span>
                  {copiedCode ? (
                    <Check className="h-3.5 w-3.5 text-willow-primary" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-willow-muted" />
                  )}
                </button>
                <p className="text-[12px] text-willow-muted">
                  Buka Willow di perangkat yang sudah login → Saya → Perangkat → Pindai QR.
                  Berlaku <b>{qrRemainingSec}</b> detik.
                </p>
              </div>
            )}

            {qrStatus === 'approving' && (
              <p className="text-[13px] font-semibold text-willow-dark">
                Menghubungkan sesi Anda…
              </p>
            )}
          </div>
        )}
      </div>

      {showCountryPicker && (
        <CountryPickerModal
          selectedIso={selectedCountry.iso}
          onSelect={(c) => {
            setSelectedCountry(c)
            setShowCountryPicker(false)
          }}
          onClose={() => setShowCountryPicker(false)}
        />
      )}
    </div>
  )
}
