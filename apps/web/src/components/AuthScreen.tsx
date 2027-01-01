import { useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  ChevronDown,
  Lock,
  RefreshCw,
  Server,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react'
import { getSavedHomeserver, setSavedHomeserver } from '../lib/matrixAdapter'

interface AuthScreenProps {
  onAuthenticate: (
    op: 'login' | 'register',
    username: string,
    password: string,
    homeserver?: string
  ) => Promise<void>
}

type OnboardingStep = 'welcome' | 'phone' | 'otp' | 'profile' | 'contacts' | 'login'

export function AuthScreen({ onAuthenticate }: AuthScreenProps) {
  const [step, setStep] = useState<OnboardingStep>('welcome')
  const [homeserver, setHomeserver] = useState(() => getSavedHomeserver())
  const [showServer, setShowServer] = useState(false)

  // Onboarding state
  const [phone, setPhone] = useState('')
  const [otp, setOtp] = useState('')
  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')

  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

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
        `user${phone.replace(/\D/g, '').slice(-4) || '01'}`
      const passToUse = password || 'willow-demo-pass'
      await onAuthenticate(op, userSlug, passToUse, hs)
    } catch (err: any) {
      setError(err?.message || 'Gagal masuk. Periksa username & kata sandi.')
    } finally {
      setLoading(false)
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
      <div className="relative flex flex-1 flex-col justify-between overflow-y-auto bg-white px-6 pb-8 pt-12">
        {waveBg}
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
            The only message that works.
          </p>
        </div>

        <div className="relative z-10 mx-auto w-full max-w-[360px] space-y-3">
          <button
            type="button"
            onClick={() => setStep('phone')}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-willow-dark px-5 py-3.5 text-[15px] font-semibold text-white shadow-[0_8px_20px_rgba(11,122,62,0.22)] transition hover:brightness-105"
          >
            <span>Get started</span>
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setStep('login')}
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

  if (step === 'phone') {
    return (
      <div className="relative flex flex-1 flex-col justify-between overflow-y-auto bg-white px-6 pb-8 pt-6">
        {waveBg}
        <div className="relative z-10">
          <button
            type="button"
            onClick={() => setStep('welcome')}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-willow-light text-willow-dark"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        </div>

        <div className="relative z-10 mx-auto flex w-full max-w-[360px] flex-1 flex-col justify-center">
          {logoLockup}
          <h2 className="mt-5 text-center text-[24px] font-extrabold leading-tight tracking-[-0.03em] text-willow-ink">
            Continue with your{' '}
            <span className="text-willow-primary">phone number</span>
          </h2>
          <p className="mt-1.5 text-center text-[13px] text-willow-muted">
            Kami akan mengirimkan kode verifikasi 6 digit untuk masuk.
          </p>

          <div className="mt-6 grid grid-cols-[92px_1fr] gap-2">
            <div className="flex items-center justify-center rounded-full border border-willow-border bg-willow-surface px-3 py-3 text-[14px] font-semibold text-willow-ink">
              🇮🇩 +62
            </div>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="812 3456 7890"
              className="w-full rounded-full border border-willow-border bg-white px-4 py-3 text-[15px] text-willow-ink outline-none focus:border-willow-primary focus:ring-4 focus:ring-[#00C853]/12"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              setOtp('248160')
              setStep('otp')
            }}
            className="mt-5 inline-flex w-full cursor-pointer items-center justify-center rounded-full bg-willow-dark px-5 py-3.5 text-[15px] font-semibold text-white shadow-[0_8px_20px_rgba(11,122,62,0.22)]"
          >
            Continue
          </button>

          <button
            type="button"
            onClick={() => setStep('login')}
            className="mt-3 cursor-pointer text-center text-[13px] font-semibold text-willow-dark hover:underline"
          >
            Sudah punya akun? Masuk langsung
          </button>

          <div className="mt-5 flex items-center justify-center gap-1.5 text-[11.5px] text-willow-muted">
            <ShieldCheck className="h-4 w-4 text-willow-primary" />
            <span>Nomor Anda digunakan untuk menghubungkan kontak.</span>
          </div>
        </div>
        <div className="h-4" />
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
            onClick={() => setStep('phone')}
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
              +62 {phone || '812 •••• 4567'}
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
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="absolute inset-0 h-full w-full cursor-text opacity-0"
              aria-label="Kode OTP 6 digit"
            />
          </div>

          <p className="mt-3 text-center text-[11.5px] text-willow-muted">
            Kode OTP demo terisi otomatis (248160). Berlaku 5 menit.
          </p>

          <button
            type="button"
            disabled={otp.length < 6}
            onClick={() => setStep('profile')}
            className="mt-5 inline-flex w-full cursor-pointer items-center justify-center rounded-full bg-willow-dark px-5 py-3.5 text-[15px] font-semibold text-white shadow-[0_8px_20px_rgba(11,122,62,0.22)] disabled:opacity-50"
          >
            Verify
          </button>

          <div className="mt-3 flex justify-center gap-4 text-[12.5px] font-semibold text-willow-dark">
            <button type="button" onClick={() => setOtp('248160')} className="cursor-pointer">
              Kirim ulang kode
            </button>
            <button type="button" onClick={() => setStep('phone')} className="cursor-pointer text-willow-muted">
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
            onClick={() => setStep('otp')}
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
              placeholder="@username (untuk chat antar HP)"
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
            onClick={() => setStep('contacts')}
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
            onClick={() => setStep('profile')}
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
            Izinkan sinkronisasi kontak untuk melihat rekan tim yang sudah aktif di Willow.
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
          onClick={() => setStep('welcome')}
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-willow-light text-willow-dark"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
      </div>

      <div className="relative z-10 mx-auto flex w-full max-w-[360px] flex-1 flex-col justify-center">
        <div className="mb-6 flex flex-col items-center text-center">
          {logoLockup}
          <h1 className="mt-3 text-[22px] font-bold tracking-[-0.03em] text-willow-ink">
            Masuk ke Willow
          </h1>
          <p className="mt-1 text-[13px] text-willow-muted">
            Gunakan akun Matrix Anda atau buat akun baru.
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
