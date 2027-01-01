import { useState } from 'react'
import {
  Bell,
  ChevronRight,
  CreditCard,
  Laptop,
  Layers,
  LogOut,
  QrCode,
  Settings,
  Shield,
  Sparkles,
  User,
} from 'lucide-react'
import { getSavedHomeserver } from '../lib/matrixAdapter'

interface MeScreenProps {
  me: string
  onOpenWork: () => void
  onOpenAi: () => void
  onLogout: () => void
}

export function MeScreen({ me, onOpenWork, onOpenAi, onLogout }: MeScreenProps) {
  const [showBilling, setShowBilling] = useState(false)
  const initial = me.replace(/^@/, '').slice(0, 2).toUpperCase() || 'W'
  const hs = getSavedHomeserver().replace(/^https?:\/\//, '')

  const rows = [
    { icon: CreditCard, label: 'Paket & Kuota', sub: 'Gratis · 30 menit Notulen AI', onClick: () => setShowBilling((v) => !v) },
    { icon: User, label: 'Akun Saya', sub: `@${me}:${hs}` },
    { icon: Shield, label: 'Privasi & Keamanan', sub: 'PRIVATE_ROOM & E2EE' },
    { icon: Bell, label: 'Notifikasi', sub: 'Aktif' },
    { icon: Laptop, label: 'Perangkat & Sinkronisasi', sub: 'Matrix v1.20' },
    { icon: Layers, label: 'Workspace', onClick: onOpenWork },
    { icon: Sparkles, label: 'AI Workbuddy', onClick: onOpenAi },
    { icon: Settings, label: 'Pengaturan', sub: 'Tema & Bahasa' },
  ]

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      <header className="px-4 pb-2 pt-3">
        <h1 className="text-[24px] font-extrabold tracking-[-0.03em] text-willow-ink">
          Profil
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
          <QrCode className="h-6 w-6 text-willow-muted" />
        </div>

        {/* Paket & Kuota (Membership Beta V4) */}
        {showBilling && (
          <div className="mb-4 space-y-2 rounded-2xl border border-willow-primary/30 bg-willow-light/60 p-3.5">
            <p className="text-[13px] font-bold text-willow-dark">
              Paket & Kuota (Membership Beta V4)
            </p>
            <div className="grid gap-2 text-[12px]">
              <div className="rounded-xl bg-white p-2.5 border border-willow-border">
                <b>Gratis · Rp0</b> — Chat pribadi/grup, tugas manual, 30 menit Notulen AI sekali coba.
              </div>
              <div className="rounded-xl bg-white p-2.5 border border-willow-border">
                <b>Pro · Rp49.000/bulan</b> — 360 menit (6 jam) Notulen AI pribadi/bulan + Action Plan & Mind Map.
              </div>
              <div className="rounded-xl bg-white p-2.5 border border-willow-border">
                <b>Team · Rp199.000/bulan/workspace</b> — 5 anggota inti & 1.800 menit (30 jam) Notulen AI bersama.
              </div>
            </div>
          </div>
        )}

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
