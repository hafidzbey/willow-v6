import { useState, type FormEvent } from 'react'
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
      const hs = homeserver.trim().replace(/\/+$/, '') || 'https://matrix.org'
      setSavedHomeserver(hs)
      await onAuthenticate(op, username.trim(), password, hs)
    } catch (err: any) {
      setError(err?.message || 'Login gagal')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-1 flex-col justify-center overflow-y-auto px-5 py-6 bg-[linear-gradient(165deg,#f9fdfa_0%,#e6f8ec_65%,#f5f9f6_100%)]">
      <form
        onSubmit={handleSubmit}
        className="grid gap-3 rounded-[24px] bg-white px-[22px] py-[26px] shadow-[0_18px_46px_rgba(23,75,43,0.10)]"
      >
        <div className="mx-auto mb-0.5 flex h-[68px] w-[68px] items-center justify-center rounded-full bg-willow-soft">
          <img src="/logo.svg" alt="Willow" className="h-11 w-11" />
        </div>

        <h1 className="m-0 text-center text-[23px] font-bold tracking-[-0.5px] text-willow-ink">
          Willow v6
        </h1>
        <p className="m-0 text-center text-[13px] text-willow-muted">
          Matrix v1.20 · Mulai dari obrolan. Lanjutkan jadi pekerjaan.
        </p>

        <div className="grid gap-1">
          <label className="px-1 text-[11px] font-semibold uppercase tracking-wide text-willow-muted">
            Matrix Homeserver
          </label>
          <input
            className="w-full rounded-[14px] border border-[#d5e2da] bg-white px-3.5 py-2.5 text-[14px] text-willow-ink outline-none focus:border-willow-primary focus:shadow-[0_0_0_3px_rgba(7,135,68,0.12)]"
            name="homeserver"
            type="url"
            value={homeserver}
            onChange={(e) => setHomeserver(e.target.value)}
            placeholder="https://matrix.org"
            required
          />
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {[
              { label: 'Willow VPS', url: 'https://matrix.willowchat.biz.id' },
              { label: 'matrix.org', url: 'https://matrix.org' },
              { label: 'Local Synapse', url: 'http://localhost:8008' },
            ].map((preset) => (
              <button
                key={preset.url}
                type="button"
                onClick={() => setHomeserver(preset.url)}
                className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  homeserver === preset.url
                    ? 'bg-willow-soft text-willow-soft-text'
                    : 'bg-[#f3f6f4] text-willow-muted hover:bg-[#e8eeea]'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <input
          className="w-full rounded-[14px] border border-[#d5e2da] bg-white px-3.5 py-3 text-[15px] text-willow-ink outline-none focus:border-willow-primary focus:shadow-[0_0_0_3px_rgba(7,135,68,0.12)]"
          name="user"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Username (contoh: @nama:matrix.org)"
          required
          autoComplete="username"
        />
        <input
          className="w-full rounded-[14px] border border-[#d5e2da] bg-white px-3.5 py-3 text-[15px] text-willow-ink outline-none focus:border-willow-primary focus:shadow-[0_0_0_3px_rgba(7,135,68,0.12)]"
          name="pass"
          type="password"
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Kata sandi"
          required
        />

        <div className="min-h-4 text-center text-[12px] text-willow-danger">{error}</div>

        <button
          className="inline-flex w-full cursor-pointer items-center justify-center rounded-full bg-willow-primary px-4 py-[11px] text-[14px] font-semibold text-white transition-[filter] hover:brightness-95 disabled:cursor-default disabled:opacity-55"
          type="submit"
          value="login"
          disabled={loading}
        >
          {loading ? 'Menghubungkan…' : 'Masuk'}
        </button>
        <button
          className="inline-flex w-full cursor-pointer items-center justify-center rounded-full border border-[#c6dfd0] bg-white px-4 py-[11px] text-[14px] font-semibold text-willow-primary transition-[filter] hover:brightness-95 disabled:cursor-default disabled:opacity-55"
          type="submit"
          value="register"
          disabled={loading}
        >
          Daftar akun di Homeserver
        </button>
      </form>
    </div>
  )
}
