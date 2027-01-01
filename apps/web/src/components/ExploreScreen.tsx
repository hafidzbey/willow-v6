import { useState, type FormEvent } from 'react'
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarCheck,
  Coffee,
  Plus,
  QrCode,
  Send,
  Store,
  Wallet,
} from 'lucide-react'

interface StatusItem {
  id: string
  author: string
  text: string
  time: string
  tone: string
}

interface ExploreScreenProps {
  me: string
  onToast: (msg: string) => void
}

const INITIAL_STATUSES: StatusItem[] = [
  {
    id: 'st-1',
    author: 'Anna',
    text: 'Draft katalog peluncuran Willow v6 sudah siap ditinjau tim!',
    time: '12 mnt lalu',
    tone: 'bg-[linear-gradient(135deg,#00C853,#0B7A3E)]',
  },
  {
    id: 'st-2',
    author: 'Rio',
    text: 'Meeting sprint siang ini lanjut pakai Stream Video & Notulen AI.',
    time: '1 jam lalu',
    tone: 'bg-[linear-gradient(135deg,#0E7490,#22D3EE)]',
  },
  {
    id: 'st-3',
    author: 'Nara',
    text: 'Foto kemasan baru sudah diunggah ke Workspace.',
    time: '3 jam lalu',
    tone: 'bg-[linear-gradient(135deg,#15803D,#0B7A3E)]',
  },
]

const MINI_APPS = [
  {
    id: 'kopi',
    name: 'Kopi Nusantara',
    desc: 'Pesan kopi & promo tim langsung dari chat',
    badge: 'Promo 20%',
    icon: Coffee,
    tone: 'bg-[#E8FBEF] text-[#0B7A3E]',
  },
  {
    id: 'hr',
    name: 'HR Cuti',
    desc: 'Ajukan izin, cuti & cek saldo hari libur',
    badge: 'Internal',
    icon: CalendarCheck,
    tone: 'bg-[#E3F2FD] text-[#1565C0]',
  },
  {
    id: 'kasir',
    name: 'Kasir UMKM',
    desc: 'Catat penjualan cepat & kirim struk QRIS',
    badge: 'Beta',
    icon: Store,
    tone: 'bg-[#FFF3E0] text-[#E65100]',
  },
]

function formatIdr(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount)
}

export function ExploreScreen({ me, onToast }: ExploreScreenProps) {
  const [statuses, setStatuses] = useState<StatusItem[]>(INITIAL_STATUSES)
  const [newStatus, setNewStatus] = useState('')
  const [balance, setBalance] = useState(1_250_000)

  const handleAddStatus = (e: FormEvent) => {
    e.preventDefault()
    const clean = newStatus.trim()
    if (!clean) return
    setStatuses((prev) => [
      {
        id: `st-${Date.now()}`,
        author: me,
        text: clean,
        time: 'Baru saja',
        tone: 'bg-[linear-gradient(135deg,#00C853,#084C28)]',
      },
      ...prev,
    ])
    setNewStatus('')
    onToast('Status pembaruan ditambahkan (lokal)')
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      <header className="border-b border-willow-border px-4 pb-3 pt-4">
        <h1 className="text-[24px] font-extrabold tracking-[-0.03em] text-willow-ink">
          Jelajah
        </h1>
        <p className="text-[12.5px] text-willow-muted">
          Pembaruan Tim · WillowPay (Sandbox) · Mini Apps
        </p>
      </header>

      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {/* WillowPay Sandbox Card */}
        <section className="rounded-[22px] bg-[linear-gradient(135deg,#00C853,#0B7A3E)] p-5 text-white shadow-[0_12px_28px_rgba(0,200,83,0.22)]">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-white/90">
              <Wallet className="h-4 w-4" />
              WillowPay (Sandbox)
            </span>
            <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[10.5px] font-bold">
              Regional · Demo
            </span>
          </div>

          <p className="mt-2 text-[28px] font-extrabold tracking-tight">
            {formatIdr(balance)}
          </p>

          <div className="mt-4 grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                setBalance((b) => Math.max(0, b - 25_000))
                onToast('Simulasi kirim Rp25.000 berhasil (Sandbox)')
              }}
              className="flex cursor-pointer items-center justify-center gap-1.5 rounded-full bg-white/18 py-2 text-[12px] font-semibold text-white transition hover:bg-white/28"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              Kirim
            </button>
            <button
              type="button"
              onClick={() => {
                setBalance((b) => b + 100_000)
                onToast('Simulasi top-up Rp100.000 berhasil (Sandbox)')
              }}
              className="flex cursor-pointer items-center justify-center gap-1.5 rounded-full bg-white/18 py-2 text-[12px] font-semibold text-white transition hover:bg-white/28"
            >
              <ArrowDownLeft className="h-3.5 w-3.5" />
              Topup
            </button>
            <button
              type="button"
              onClick={() => onToast('QRIS Demo siap dipindai (Sandbox)')}
              className="flex cursor-pointer items-center justify-center gap-1.5 rounded-full bg-white py-2 text-[12px] font-bold text-[#0B7A3E] transition hover:brightness-95"
            >
              <QrCode className="h-3.5 w-3.5" />
              QRIS
            </button>
          </div>
        </section>

        {/* Team Status / Pembaruan */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-bold text-willow-ink">
              Status & Pembaruan Tim
            </h2>
            <span className="text-[11.5px] font-medium text-willow-muted">
              {statuses.length} pembaruan
            </span>
          </div>

          <form onSubmit={handleAddStatus} className="flex items-center gap-2">
            <input
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value)}
              placeholder="Bagikan pembaruan singkat tim..."
              className="flex-1 rounded-full border border-willow-border bg-willow-surface px-4 py-2 text-[13.5px] text-willow-ink outline-none focus:border-willow-primary"
            />
            <button
              type="submit"
              disabled={!newStatus.trim()}
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-willow-primary text-white disabled:opacity-40"
              title="Kirim status"
            >
              {newStatus.trim() ? <Send className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            </button>
          </form>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {statuses.map((st) => (
              <div
                key={st.id}
                className={`${st.tone} flex min-h-[112px] flex-col justify-between rounded-2xl p-3.5 text-white shadow-sm`}
              >
                <p className="text-[13.5px] font-medium leading-snug">
                  {st.text}
                </p>
                <div className="mt-3 flex items-center justify-between text-[11px] text-white/85">
                  <span className="font-bold">@{st.author}</span>
                  <span>{st.time}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Mini Apps */}
        <section className="space-y-2.5">
          <h2 className="text-[15px] font-bold text-willow-ink">Mini Apps</h2>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {MINI_APPS.map((app) => {
              const Icon = app.icon
              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => onToast(`Membuka ${app.name} (Mode Demo)`)}
                  className="flex cursor-pointer flex-col items-start gap-2 rounded-2xl border border-willow-border bg-white p-3.5 text-left transition hover:border-willow-primary/40 hover:bg-willow-surface"
                >
                  <div className="flex w-full items-center justify-between">
                    <span
                      className={`flex h-10 w-10 items-center justify-center rounded-xl ${app.tone}`}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="rounded-full bg-willow-light px-2.5 py-0.5 text-[10.5px] font-bold text-willow-dark">
                      {app.badge}
                    </span>
                  </div>
                  <div>
                    <p className="text-[14px] font-bold text-willow-ink">
                      {app.name}
                    </p>
                    <p className="mt-0.5 text-[12px] text-willow-muted">
                      {app.desc}
                    </p>
                  </div>
                </button>
              )
            })}
          </div>
        </section>
      </div>
    </div>
  )
}
