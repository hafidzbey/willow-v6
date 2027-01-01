import { useState } from 'react'
import {
  ArrowLeft,
  BarChart3,
  Bell,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  CreditCard,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  HardDrive,
  HelpCircle,
  KeyRound,
  Laptop,
  Lock,
  Mic,
  Palette,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Presentation,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  Video,
  Zap,
} from 'lucide-react'
import type { RouteItem } from '../data/routesRegistry'
import { STREAM_APP_ID } from '../lib/streamConfig'

interface RouteCatalogRendererProps {
  route: RouteItem
  me: string
  onBack: () => void
  onSelectRoute: (routeId: string) => void
}

export function RouteCatalogRenderer({
  route,
  me,
  onBack,
  onSelectRoute,
}: RouteCatalogRendererProps) {
  const [pollChoice, setPollChoice] = useState<number | null>(0)
  const [toggles, setToggles] = useState<Record<string, boolean>>({
    a: true,
    b: false,
    c: true,
  })
  const [docText, setDocText] = useState(
    'Launch plan\n\nObjective: introduce our new Willow v6 release.\n\nNext steps: approve pricing, finalize photography, and send the catalog to sales.'
  )
  const [noteInput, setNoteInput] = useState('')
  const [toastMsg, setToastMsg] = useState('')

  const notify = (msg: string) => {
    setToastMsg(msg)
    window.setTimeout(() => setToastMsg(''), 2200)
  }

  const toggle = (k: string) => setToggles((p) => ({ ...p, [k]: !p[k] }))

  const renderBody = () => {
    const id = route.id

    // --- ONBOARDING ---
    if (route.group === 'Onboarding') {
      if (id === 'QR login') {
        return (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-44 w-44 items-center justify-center rounded-3xl border border-willow-border bg-white p-4 shadow-sm">
              <QrCode className="h-32 w-32 text-willow-ink" />
            </div>
            <p className="text-[13.5px] text-willow-muted">
              Pindai kode QR ini dari perangkat Willow utama Anda untuk masuk instan.
            </p>
            <button
              type="button"
              onClick={() => notify('Kode QR diperbarui')}
              className="rounded-full bg-willow-primary px-6 py-2.5 text-[13.5px] font-semibold text-white cursor-pointer"
            >
              Muat Ulang QR
            </button>
          </div>
        )
      }
      if (id === 'OTP' || id === 'Two-step verification') {
        return (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-willow-light text-willow-dark">
              <KeyRound className="h-7 w-7" />
            </div>
            <h3 className="text-[20px] font-bold text-willow-ink">{route.title}</h3>
            <div className="grid grid-cols-6 gap-2">
              {['2', '4', '8', '1', '6', '0'].map((n, i) => (
                <div
                  key={i}
                  className="flex h-12 items-center justify-center rounded-xl border border-willow-primary bg-white text-[20px] font-bold text-willow-ink"
                >
                  {n}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => notify('Kode terverifikasi')}
              className="w-full rounded-full bg-willow-dark py-3 text-[14px] font-semibold text-white cursor-pointer"
            >
              Verifikasi
            </button>
          </div>
        )
      }
      return (
        <div className="space-y-3.5">
          <div className="rounded-3xl bg-[linear-gradient(155deg,#FFFFFF,#E8FBEF)] p-5 border border-willow-border">
            <img src="/logo.svg" alt="willow" className="mb-3 h-12 w-12 rounded-xl" />
            <h3 className="text-[20px] font-extrabold text-willow-ink">{route.title}</h3>
            <p className="mt-1 text-[13px] text-willow-muted">{route.subtitle}</p>
          </div>
          <input
            placeholder="Masukkan data atau nomor +62..."
            className="w-full rounded-full border border-willow-border bg-white px-4 py-3 text-[14px] outline-none focus:border-willow-primary"
          />
          <button
            type="button"
            onClick={() => notify(`${route.title} berhasil diproses`)}
            className="w-full rounded-full bg-willow-dark py-3 text-[14px] font-semibold text-white cursor-pointer"
          >
            Lanjutkan
          </button>
        </div>
      )
    }

    // --- MESSENGER ---
    if (route.group === 'Messenger') {
      if (id === 'Poll') {
        const opts = ['Rilis Jumat ini', 'Tunggu QA Senin depan', 'Soft launch bertahap']
        return (
          <div className="space-y-3">
            <div className="rounded-2xl border border-willow-border bg-white p-4">
              <p className="text-[15px] font-bold text-willow-ink">
                Kapan kita rilis katalog Willow v6?
              </p>
              <div className="mt-3 space-y-2">
                {opts.map((o, idx) => (
                  <button
                    key={o}
                    type="button"
                    onClick={() => setPollChoice(idx)}
                    className={`flex w-full cursor-pointer items-center justify-between rounded-xl border px-3.5 py-2.5 text-[13.5px] font-semibold ${
                      pollChoice === idx
                        ? 'border-willow-primary bg-willow-light text-willow-dark'
                        : 'border-willow-border bg-willow-surface text-willow-ink'
                    }`}
                  >
                    <span>{o}</span>
                    {pollChoice === idx && <CheckCircle2 className="h-4 w-4 text-willow-primary" />}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )
      }
      if (id === 'Camera') {
        return (
          <div className="flex h-72 flex-col items-center justify-center rounded-3xl bg-[#111B15] p-6 text-center text-white">
            <Camera className="mb-3 h-10 w-10 text-willow-primary" />
            <p className="text-[15px] font-bold">Kamera Siap</p>
            <p className="mt-1 text-[12px] text-white/70">Ambil foto atau pindai dokumen langsung ke obrolan</p>
            <button
              type="button"
              onClick={() => notify('Foto diambil')}
              className="mt-4 h-12 w-12 rounded-full bg-willow-primary ring-4 ring-white/30 cursor-pointer"
            />
          </div>
        )
      }
      return (
        <div className="space-y-3">
          <div className="rounded-2xl border border-willow-border bg-willow-surface p-3.5">
            <div className="flex items-center gap-2 text-[13px] font-bold text-willow-dark">
              {id === 'Private room' ? <Lock className="h-4 w-4" /> : <Star className="h-4 w-4" />}
              <span>{route.title}</span>
            </div>
            <p className="mt-1 text-[12.5px] text-willow-muted">{route.subtitle}</p>
          </div>
          {[
            { by: 'Nara', text: 'Foto kemasan sudah siap, kita pakai latar krem.', mine: false },
            { by: me, text: 'Siap, saya cek dan teruskan ke tim sales.', mine: true },
          ].map((m, i) => (
            <div
              key={i}
              className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-[13.5px] ${
                m.mine
                  ? 'ml-auto rounded-tr-sm bg-willow-bubble-out text-willow-ink'
                  : 'rounded-tl-sm bg-willow-bubble-in text-willow-ink'
              }`}
            >
              <p className="text-[11px] font-bold text-willow-muted">{m.by}</p>
              <p className="mt-0.5">{m.text}</p>
            </div>
          ))}
          <div className="flex gap-2 pt-2">
            <input
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Ketik pesan..."
              className="flex-1 rounded-full bg-willow-surface px-4 py-2.5 text-[13.5px] outline-none"
            />
            <button
              type="button"
              onClick={() => {
                if (noteInput.trim()) notify(`Terkirim: ${noteInput}`)
                setNoteInput('')
              }}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-willow-primary text-white cursor-pointer"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </div>
      )
    }

    // --- CALLS ---
    if (route.group === 'Calls') {
      return (
        <div className="space-y-4">
          <div className="rounded-3xl bg-[linear-gradient(155deg,#084C28,#0B7A3E)] p-6 text-center text-white">
            <span className="inline-block rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold">
              Stream Video · App {STREAM_APP_ID}
            </span>
            <div className="mx-auto my-4 flex h-20 w-20 items-center justify-center rounded-full bg-white/20 text-[24px] font-bold">
              {id === 'Incoming call' ? <PhoneIncoming className="h-8 w-8" /> : 'AN'}
            </div>
            <h3 className="text-[20px] font-bold">{route.title}</h3>
            <p className="mt-1 text-[12.5px] text-white/80">{route.subtitle}</p>
            <div className="mt-5 flex justify-center gap-4">
              <button
                type="button"
                onClick={() => notify('Panggilan aktif')}
                className="flex h-12 w-12 items-center justify-center rounded-full bg-willow-primary text-white cursor-pointer"
              >
                {id === 'Video call' || id === 'Group call' ? (
                  <Video className="h-5 w-5" />
                ) : (
                  <Phone className="h-5 w-5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => notify('Panggilan diakhiri')}
                className="flex h-12 w-12 items-center justify-center rounded-full bg-willow-danger text-white cursor-pointer"
              >
                <PhoneOff className="h-5 w-5" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[12px]">
            {['Recording', 'Transcription', 'Noise NC', 'Screen Share', 'HLS / RTMP', 'Phone Dial-In'].map(
              (f) => (
                <div
                  key={f}
                  className="rounded-xl border border-willow-border bg-willow-surface px-3 py-2 font-semibold text-willow-ink"
                >
                  ✓ {f}
                </div>
              )
            )}
          </div>
        </div>
      )
    }

    // --- PROJECTS ---
    if (route.group === 'Projects') {
      if (id === 'Gantt') {
        return (
          <div className="space-y-3">
            {[
              { name: 'Desain Brand Board', pct: '85%', w: 'w-4/5' },
              { name: 'Integrasi Matrix v1.20', pct: '100%', w: 'w-full' },
              { name: 'Stream Video Calling', pct: '70%', w: 'w-2/3' },
            ].map((bar) => (
              <div key={bar.name} className="rounded-2xl border border-willow-border p-3.5">
                <div className="flex justify-between text-[13px] font-semibold">
                  <span>{bar.name}</span>
                  <span className="text-willow-dark">{bar.pct}</span>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-willow-light">
                  <div className={`h-full rounded-full bg-willow-primary ${bar.w}`} />
                </div>
              </div>
            ))}
          </div>
        )
      }
      if (id === 'Automation rules') {
        return (
          <div className="space-y-2.5">
            {[
              { k: 'a', label: 'Jika pesan ditandai Tugas → masuk ke Board' },
              { k: 'b', label: 'Jika status Review → kirim notifikasi ke Reviewer' },
              { k: 'c', label: 'Ringkasan harian otomatis pukul 21:00 WITA' },
            ].map((r) => (
              <div
                key={r.k}
                className="flex items-center justify-between rounded-2xl border border-willow-border p-3.5"
              >
                <div className="flex items-center gap-2.5 pr-3">
                  <Zap className="h-4 w-4 shrink-0 text-willow-primary" />
                  <span className="text-[13px] font-semibold text-willow-ink">{r.label}</span>
                </div>
                <input
                  type="checkbox"
                  checked={!!toggles[r.k]}
                  onChange={() => toggle(r.k)}
                  className="h-5 w-5 accent-[#00C853]"
                />
              </div>
            ))}
          </div>
        )
      }
      return (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between rounded-2xl bg-willow-light/60 p-3.5">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-willow-dark" />
              <span className="text-[14px] font-bold text-willow-dark">{route.title}</span>
            </div>
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-willow-dark">
              Aktif
            </span>
          </div>
          {[
            { name: 'Approve launch pricing', owner: `@${me}`, status: 'To Do' },
            { name: 'Send catalog to sales', owner: '@rio', status: 'In Progress' },
            { name: 'Review sample photos', owner: '@anna', status: 'Review' },
          ].map((t) => (
            <div
              key={t.name}
              className="flex items-center justify-between rounded-2xl border border-willow-border bg-white p-3.5"
            >
              <div>
                <p className="text-[13.5px] font-semibold text-willow-ink">{t.name}</p>
                <p className="text-[11.5px] text-willow-muted">{t.owner}</p>
              </div>
              <span className="rounded-full bg-willow-light px-2.5 py-1 text-[11px] font-bold text-willow-dark">
                {t.status}
              </span>
            </div>
          ))}
        </div>
      )
    }

    // --- OFFICE ---
    if (route.group === 'Office') {
      if (id === 'Docs' || id === 'Templates') {
        return (
          <div className="space-y-3">
            <textarea
              rows={7}
              value={docText}
              onChange={(e) => setDocText(e.target.value)}
              className="w-full rounded-2xl border border-willow-border bg-white p-4 text-[13.5px] leading-relaxed outline-none focus:border-willow-primary"
            />
            <button
              type="button"
              onClick={() => notify('Dokumen disimpan')}
              className="w-full rounded-full bg-willow-primary py-2.5 text-[13.5px] font-semibold text-white cursor-pointer"
            >
              Simpan Perubahan
            </button>
          </div>
        )
      }
      if (id === 'Sheets') {
        return (
          <div className="overflow-hidden rounded-2xl border border-willow-border">
            <table className="w-full border-collapse text-[13px]">
              <thead className="bg-willow-light text-willow-dark">
                <tr>
                  <th className="border-b border-willow-border p-2.5 text-left">Item</th>
                  <th className="border-b border-willow-border p-2.5 text-left">Qty</th>
                  <th className="border-b border-willow-border p-2.5 text-left">Harga</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border-b border-willow-border p-2.5">Samples</td>
                  <td className="border-b border-willow-border p-2.5">12</td>
                  <td className="border-b border-willow-border p-2.5">Rp250.000</td>
                </tr>
                <tr>
                  <td className="p-2.5">Packaging</td>
                  <td className="p-2.5">100</td>
                  <td className="p-2.5">Rp20.000</td>
                </tr>
              </tbody>
            </table>
          </div>
        )
      }
      if (id === 'Slides' || id === 'Presentation mode') {
        return (
          <div className="flex aspect-video flex-col justify-center rounded-3xl bg-[linear-gradient(135deg,#084C28,#00C853)] p-6 text-white shadow-lg">
            <Presentation className="mb-3 h-8 w-8" />
            <h3 className="text-[22px] font-extrabold">Willow Launch Deck</h3>
            <p className="mt-1 text-[13px] text-white/85">
              Message. Work. Together. — Matrix v1.20 + Stream Video
            </p>
          </div>
        )
      }
      return (
        <div className="space-y-3">
          <div className="flex items-center gap-3 rounded-2xl border border-willow-border bg-willow-surface p-4">
            {id === 'Scanner' ? (
              <ScanLine className="h-6 w-6 text-willow-primary" />
            ) : (
              <FolderOpen className="h-6 w-6 text-willow-primary" />
            )}
            <div>
              <p className="text-[14px] font-bold text-willow-ink">{route.title}</p>
              <p className="text-[12px] text-willow-muted">{route.subtitle}</p>
            </div>
          </div>
          {['Launch Brief.docx', 'Launch Budget.xlsx', 'Product Deck.pptx'].map((f) => (
            <div
              key={f}
              className="flex items-center justify-between rounded-2xl border border-willow-border p-3"
            >
              <div className="flex items-center gap-2.5">
                {f.endsWith('xlsx') ? (
                  <FileSpreadsheet className="h-4 w-4 text-willow-primary" />
                ) : (
                  <FileText className="h-4 w-4 text-willow-primary" />
                )}
                <span className="text-[13.5px] font-semibold">{f}</span>
              </div>
              <Share2 className="h-4 w-4 text-willow-muted" />
            </div>
          ))}
        </div>
      )
    }

    // --- WORKSPACE / AI / ACCOUNT / MEMBERSHIP BETA ---
    const isBilling =
      id === 'Billing' ||
      id === 'Checkout' ||
      id === 'Payment history' ||
      id === 'Pilihan paket' ||
      id === 'Status pembayaran' ||
      id === 'Kelola paket' ||
      id === 'Batalkan paket'

    if (isBilling) {
      return (
        <div className="space-y-3">
          <div className="rounded-2xl border border-willow-primary/30 bg-willow-light/60 p-4">
            <div className="flex items-center gap-2 text-willow-dark">
              <CreditCard className="h-5 w-5" />
              <b className="text-[15px]">{route.title}</b>
            </div>
            <p className="mt-1 text-[12.5px] text-willow-muted">{route.subtitle}</p>
          </div>
          <div className="grid gap-2 text-[12.5px]">
            <div className="rounded-xl border border-willow-border p-3">
              <b>Gratis · Rp0</b> — 30 menit Notulen AI sekali coba
            </div>
            <div className="rounded-xl border border-willow-border p-3">
              <b>Pro · Rp49.000/bulan</b> — 360 menit Notulen AI pribadi/bulan
            </div>
            <div className="rounded-xl border border-willow-border p-3">
              <b>Team · Rp199.000/bulan/workspace</b> — 5 kursi inti & 1.800 menit bersama
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onSelectRoute('Checkout')}
              className="flex-1 rounded-full bg-willow-primary py-2.5 text-[13px] font-semibold text-white cursor-pointer"
            >
              Checkout
            </button>
            <button
              type="button"
              onClick={() => onSelectRoute('Status pembayaran')}
              className="flex-1 rounded-full border border-willow-border py-2.5 text-[13px] font-semibold text-willow-ink cursor-pointer"
            >
              Pulihkan
            </button>
          </div>
        </div>
      )
    }

    return (
      <div className="space-y-3">
        <div className="rounded-2xl border border-willow-border bg-willow-light/50 p-4">
          <div className="flex items-center gap-2.5 text-willow-dark">
            {route.group === 'AI' ? (
              <Sparkles className="h-5 w-5" />
            ) : route.group === 'Account' ? (
              id === 'Devices' ? (
                <Laptop className="h-5 w-5" />
              ) : id === 'Storage' ? (
                <HardDrive className="h-5 w-5" />
              ) : id === 'Appearance' ? (
                <Palette className="h-5 w-5" />
              ) : id === 'Support' ? (
                <HelpCircle className="h-5 w-5" />
              ) : id === 'Notifications' ? (
                <Bell className="h-5 w-5" />
              ) : (
                <ShieldCheck className="h-5 w-5" />
              )
            ) : id === 'Meetings' || id === 'Record conversation' ? (
              <Mic className="h-5 w-5" />
            ) : id === 'Catch Up' ? (
              <Clock className="h-5 w-5" />
            ) : (
              <Users className="h-5 w-5" />
            )}
            <b className="text-[16px]">{route.title}</b>
          </div>
          <p className="mt-1 text-[13px] text-willow-muted">{route.subtitle}</p>
        </div>

        <div className="rounded-2xl border border-willow-border bg-white p-4 space-y-2.5">
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-semibold text-willow-ink">Status Modul</span>
            <span className="rounded-full bg-willow-light px-2.5 py-0.5 text-[11px] font-bold text-willow-dark">
              Matrix v1.20 Ready
            </span>
          </div>
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-semibold text-willow-ink">Akun Aktif</span>
            <span className="text-willow-muted">@{me}</span>
          </div>
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-semibold text-willow-ink">Privasi AI</span>
            <span className="text-willow-muted">PRIVATE_ROOM Default</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => notify(`${route.title} diperbarui`)}
          className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-willow-primary py-3 text-[13.5px] font-semibold text-white"
        >
          <RefreshCw className="h-4 w-4" />
          <span>Simpan & Sinkronkan</span>
        </button>
      </div>
    )
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      <header className="flex items-center justify-between border-b border-willow-border px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-surface"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h2 className="truncate text-[16px] font-bold text-willow-ink">{route.title}</h2>
            <p className="truncate text-[11px] text-willow-muted">{route.group}</p>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-willow-light px-2.5 py-1 text-[10.5px] font-bold text-willow-dark">
          95+ Routes
        </span>
      </header>

      <div className="flex-1 overflow-y-auto p-4">{renderBody()}</div>

      {toastMsg && (
        <div className="mx-4 mb-4 rounded-full bg-willow-ink px-4 py-2 text-center text-[12.5px] font-medium text-white">
          {toastMsg}
        </div>
      )}
    </div>
  )
}
