import { useState } from 'react'
import {
  Bell,
  ChevronRight,
  CreditCard,
  Download,
  Flag,
  Laptop,
  Layers,
  LogOut,
  Palette,
  QrCode,
  Shield,
  Sparkles,
  User,
  Users,
} from 'lucide-react'
import { getApiHostLabel } from '../lib/willowApiAdapter'
import { AccountSubScreens, type AccountSubView } from './AccountSubScreens'

interface MeScreenProps {
  me: string
  initialSubView?: AccountSubView
  onOpenWork: () => void
  onOpenAi: () => void
  onLogout: () => void
}

export function MeScreen({
  me,
  initialSubView = null,
  onOpenWork,
  onOpenAi,
  onLogout,
}: MeScreenProps) {
  const [subView, setSubView] = useState<AccountSubView>(initialSubView)
  const initial = me.replace(/^@/, '').slice(0, 2).toUpperCase() || 'W'
  const hs = getApiHostLabel()

  if (subView) {
    return (
      <AccountSubScreens
        view={subView}
        me={me}
        onBack={() => setSubView(null)}
        onNavigate={(next) => setSubView(next)}
      />
    )
  }

  const rows = [
    { icon: CreditCard, label: 'Paket & Kuota', sub: 'Pratinjau paket beta', onClick: () => setSubView('billing') },
    { icon: User, label: 'Akun Saya', sub: `@${me} · ${hs}` },
    { icon: Shield, label: 'Privasi & Keamanan', sub: 'PRIVATE_ROOM & HTTPS/TLS', onClick: () => setSubView('privacy') },
    { icon: Bell, label: 'Notifikasi', sub: 'Inbox server (PostgreSQL)', onClick: () => setSubView('notifications') },
    { icon: Users, label: 'Kontak & Blokir', sub: 'Izin kontak & blokir user', onClick: () => setSubView('contacts') },
    { icon: Flag, label: 'Laporan & Ekspor Data', sub: 'Lapor penyalahgunaan & ekspor akun', onClick: () => setSubView('reports') },
    { icon: Laptop, label: 'Perangkat & Sinkronisasi', sub: 'Willow NestJS API', onClick: () => setSubView('devices') },
    { icon: Layers, label: 'Workspace', onClick: onOpenWork },
    { icon: Sparkles, label: 'AI Catch Up & Pencarian', sub: 'Mode lokal (tanpa LLM cloud)', onClick: onOpenAi },
    { icon: Palette, label: 'Tampilan & Tema', sub: 'Willow Hijau', onClick: () => setSubView('appearance') },
  ]

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      <header className="px-4 pb-2 pt-3">
        <h1 className="text-[24px] font-extrabold tracking-[-0.03em] text-willow-ink">
          Saya
        </h1>
      </header>

      <div className="flex-1 overflow-y-auto px-4 pb-6">
        <div className="mb-4 flex items-center justify-between rounded-2xl border border-willow-border bg-willow-surface/60 p-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-willow-primary text-[18px] font-bold text-white">
              {initial}
            </div>
            <div>
              <h2 className="text-[17px] font-bold text-willow-ink">@{me}</h2>
              <div className="mt-0.5 flex items-center gap-1.5 text-[12.5px] font-medium text-willow-dark">
                <span className="h-2 w-2 rounded-full bg-willow-primary" />
                <span>Tersedia · {hs}</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            aria-label="Tautkan QR Willow"
            onClick={() => setSubView('devices')}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl bg-white text-willow-dark shadow-xs ring-1 ring-willow-border transition hover:bg-willow-light"
          >
            <QrCode className="h-5 w-5" />
          </button>
        </div>

        {/* Download Android APK */}
        <a
          href="/download/willow-v6.apk"
          target="_blank"
          rel="noreferrer"
          className="mb-4 flex items-center justify-between rounded-2xl border border-willow-primary/30 bg-willow-light/70 px-3.5 py-3 text-left transition hover:bg-willow-light"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-willow-primary text-white">
              <Download className="h-[18px] w-[18px]" />
            </span>
            <div>
              <p className="text-[14px] font-bold text-willow-wordmark">
                Unduh Aplikasi Android (APK)
              </p>
              <p className="text-[11.5px] text-willow-dark">
                Willow v6 Kotlin · Tema & Logo Hijau (~21 MB)
              </p>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-willow-dark" />
        </a>

        <div className="divide-y divide-willow-border rounded-2xl border border-willow-border bg-white">
          {rows.map((r) => {
            const Icon = r.icon
            return (
              <button
                key={r.label}
                type="button"
                onClick={r.onClick}
                className="flex w-full cursor-pointer items-center justify-between px-3.5 py-3 text-left transition hover:bg-willow-surface"
              >
                <div className="flex items-center gap-3">
                  <Icon className="h-[18px] w-[18px] text-willow-ink" />
                  <div>
                    <p className="text-[14px] font-semibold text-willow-ink">{r.label}</p>
                    {r.sub && (
                      <p className="text-[11.5px] text-willow-muted">{r.sub}</p>
                    )}
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-willow-muted" />
              </button>
            )
          })}
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="mt-4 flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-red-200 bg-red-50/70 py-3 text-[14px] font-semibold text-willow-danger transition hover:bg-red-100/70"
        >
          <LogOut className="h-4 w-4" />
          <span>Keluar Akun</span>
        </button>
      </div>
    </div>
  )
}
