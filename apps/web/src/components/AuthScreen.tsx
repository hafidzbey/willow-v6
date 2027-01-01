import { useState, type FormEvent } from 'react'
import { ArrowRight, ChevronDown, Lock, Server, User } from 'lucide-react'
import { getSavedHomeserver, setSavedHomeserver } from '../lib/matrixAdapter'

interface AuthScreenProps {
  onAuthenticate: (
    op: 'login' | 'register',
    username: string,
    password: string,
    homeserver?: string
  ) => Promise<void>
}

export function AuthScreen({ onAuthenticate }: AuthScreenProps) {
  const [homeserver, setHomeserver] = useState(() => getSavedHomeserver())
  const [showServer, setShowServer] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    const op = submitter?.value === 'register' ? 'register' : 'login'
    setError('')
    setLoading(true)
    try {
      const hs = homeserver.trim().replace(/\/+$/, '') || 'https://web.willowchat.biz.id'
      setSavedHomeserver(hs)
      await onAuthenticate(op, username.trim(), password, hs)
    } catch (err: any) {
      setError(err?.message || 'Gagal masuk. Periksa username & kata sandi.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative flex flex-1 flex-col justify-between overflow-y-auto bg-white px-6 pb-8 pt-10">
      {/* Soft mint wave background at bottom matching approved UI direction */}
      <svg
        className="pointer-events-none absolute inset-x-0 bottom-0 h-56 w-full opacity-80"
        viewBox="0 0 430 220"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M0,130 C110,70 210,190 430,100 L430,220 L0,220 Z"
          fill="#E8FBEF"
        />
        <path
          d="M0,165 C140,120 280,210 430,150 L430,220 L0,220 Z"
          fill="#00C853"
          fillOpacity="0.10"
        />
      </svg>

      <div className="relative z-10 mx-auto flex w-full max-w-[360px] flex-1 flex-col justify-center">
        {/* Brand Lockup */}
        <div className="mb-7 flex flex-col items-center text-center">
          <img
            src="/logo.svg"
            alt="willow"
            className="mb-2.5 h-16 w-16 rounded-[18px] shadow-[0_10px_28px_rgba(0,200,83,0.22)]"
          />
          <span className="text-[28px] font-extrabold tracking-[-0.04em] text-willow-wordmark">
            willow
          </span>
          <h1 className="mt-2 text-[22px] font-bold leading-[1.2] tracking-[-0.03em] text-willow-ink">
            Conversations that turn into{' '}
            <span className="text-willow-primary">work.</span>
          </h1>
          <p className="mt-1.5 text-[13px] text-willow-muted">
            The only message that works.
          </p>
        </div>

        {/* Clean Form */}
        <form onSubmit={handleSubmit} className="grid gap-3">
          <div className="relative">
            <User className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-willow-muted" />
            <input
              className="w-full rounded-full border border-willow-border bg-white py-3.5 pl-11 pr-4 text-[15px] text-willow-ink outline-none transition focus:border-willow-primary focus:ring-4 focus:ring-[#00C853]/12"
              name="user"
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
              className="w-full rounded-full border border-willow-border bg-white py-3.5 pl-11 pr-4 text-[15px] text-willow-ink outline-none transition focus:border-willow-primary focus:ring-4 focus:ring-[#00C853]/12"
              name="pass"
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
            className="mt-1 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-willow-dark px-5 py-3.5 text-[15px] font-semibold text-white shadow-[0_8px_20px_rgba(11,122,62,0.22)] transition hover:brightness-105 active:scale-[0.99] disabled:cursor-default disabled:opacity-60"
            type="submit"
            value="login"
            disabled={loading}
          >
            <span>{loading ? 'Menghubungkan…' : 'Masuk'}</span>
            {!loading && <ArrowRight className="h-4 w-4" />}
          </button>

          <button
            className="inline-flex w-full cursor-pointer items-center justify-center rounded-full border border-willow-border bg-white px-5 py-3 text-[14px] font-semibold text-willow-dark transition hover:bg-willow-light/60 active:scale-[0.99] disabled:cursor-default disabled:opacity-60"
            type="submit"
            value="register"
            disabled={loading}
          >
            Buat Akun Baru
          </button>

          {/* Compact Homeserver Switcher */}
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
                  placeholder="https://web.willowchat.biz.id"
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
                      className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-semibold transition ${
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

      <p className="relative z-10 text-center text-[11px] font-medium text-willow-muted">
        End-to-end Matrix Protocol · Willow Messenger
      </p>
    </div>
  )
}
