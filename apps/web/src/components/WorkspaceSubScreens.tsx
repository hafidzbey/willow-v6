import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  Calendar as CalendarIcon,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Mic,
  Presentation,
  ShieldCheck,
  Sparkles,
  Square,
  Users,
} from 'lucide-react'

export type WorkspaceSubView =
  | null
  | 'record'
  | 'quota'
  | 'minutes'
  | 'calendar'
  | 'drive'
  | 'team'

interface WorkspaceSubScreensProps {
  view: Exclude<WorkspaceSubView, null>
  onBack: () => void
  onNavigate: (next: WorkspaceSubView) => void
  onOpenBilling: () => void
}

export function WorkspaceSubScreens({
  view,
  onBack,
  onNavigate,
  onOpenBilling,
}: WorkspaceSubScreensProps) {
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [minuteTab, setMinuteTab] = useState<'action' | 'summary' | 'mindmap' | 'transcript'>('action')
  const [driveTab, setDriveTab] = useState<'docs' | 'sheets' | 'slides'>('docs')
  const [selectedDay, setSelectedDay] = useState(18)

  useEffect(() => {
    if (!recording) return
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => window.clearInterval(t)
  }, [recording])

  const fmtTime = (sec: number) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0')
    const s = String(sec % 60).padStart(2, '0')
    return `${m}:${s}`
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      <header className="flex items-center gap-2 border-b border-willow-border px-3 py-3">
        <button
          type="button"
          onClick={onBack}
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-surface"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h2 className="text-[18px] font-bold text-willow-ink">
          {view === 'record' && 'Rekam Percakapan'}
          {view === 'quota' && 'Periksa Kuota Notulen AI'}
          {view === 'minutes' && 'Meeting Minutes & Action Plan'}
          {view === 'calendar' && 'Kalender & Jadwal'}
          {view === 'drive' && 'Willow Drive & Office'}
          {view === 'team' && 'Pengaturan Team Workspace'}
        </h2>
      </header>

      <div className="flex-1 overflow-y-auto p-4">
        {view === 'record' && (
          <div className="space-y-4">
            <div className="rounded-3xl bg-[linear-gradient(155deg,#084C28,#0B7A3E)] p-6 text-center text-white">
              <p className="text-[12px] font-semibold uppercase tracking-wider text-white/75">
                Notulen AI · Audio Terenkripsi
              </p>
              <div className="my-4 font-mono text-[44px] font-extrabold tracking-tight">
                {fmtTime(seconds)}
              </div>
              <button
                type="button"
                onClick={() => setRecording((r) => !r)}
                className={`mx-auto inline-flex cursor-pointer items-center gap-2 rounded-full px-6 py-3 text-[14px] font-bold shadow-lg ${
                  recording ? 'bg-willow-danger text-white' : 'bg-willow-primary text-white'
                }`}
              >
                {recording ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                <span>{recording ? 'Berhenti Rekam' : 'Mulai Rekam'}</span>
              </button>
            </div>

            <div className="rounded-2xl border border-willow-border bg-willow-surface p-3.5 text-[13px] text-willow-muted">
              Audio tersimpan lokal terlebih dahulu. Pemrosesan Notulen AI hanya berjalan setelah konfirmasi kuota.
            </div>

            <button
              type="button"
              onClick={() => onNavigate('quota')}
              className="w-full cursor-pointer rounded-full bg-willow-dark py-3 text-[14px] font-semibold text-white"
            >
              Periksa Kuota & Buat Notulen
            </button>
          </div>
        )}

        {view === 'quota' && (
          <div className="space-y-3.5">
            <div className="rounded-2xl border border-willow-border bg-willow-surface p-4">
              <div className="flex items-center justify-between text-[13px]">
                <span className="text-willow-muted">Sumber Kuota</span>
                <span className="font-bold text-willow-dark">Gratis (Trial 30 menit)</span>
              </div>
              <div className="mt-2 flex items-center justify-between text-[13px]">
                <span className="text-willow-muted">Durasi Rekaman</span>
                <span className="font-bold text-willow-ink">
                  {Math.max(1, Math.ceil(seconds / 60))} menit
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-[13px]">
                <span className="text-willow-muted">Sisa Setelah Proses</span>
                <span className="font-bold text-willow-primary">
                  {Math.max(0, 30 - Math.max(1, Math.ceil(seconds / 60)))} menit
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('minutes')}
              className="w-full cursor-pointer rounded-full bg-willow-primary py-3.5 text-[14.5px] font-semibold text-white"
            >
              Konfirmasi & Buat Notulen
            </button>
            <button
              type="button"
              onClick={onOpenBilling}
              className="w-full cursor-pointer rounded-full border border-willow-border bg-white py-3 text-[14px] font-semibold text-willow-ink"
            >
              Lihat Paket Pro / Team
            </button>
          </div>
        )}

        {view === 'minutes' && (
          <div className="space-y-3.5">
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {[
                { id: 'action', label: 'Action Plan' },
                { id: 'summary', label: 'Ringkasan' },
                { id: 'mindmap', label: 'Mind Map' },
                { id: 'transcript', label: 'Transkrip' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setMinuteTab(t.id as any)}
                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold whitespace-nowrap ${
                    minuteTab === t.id
                      ? 'bg-willow-primary text-white'
                      : 'bg-willow-surface text-willow-muted'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {minuteTab === 'action' && (
              <div className="space-y-2.5">
                {[
                  { title: 'Approve launch pricing', pic: '@anna', due: 'Hari ini' },
                  { title: 'Kirim katalog ke tim sales', pic: '@rio', due: 'Besok' },
                ].map((item, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between rounded-2xl border border-willow-border bg-white p-3.5"
                  >
                    <div>
                      <p className="text-[14px] font-semibold text-willow-ink">{item.title}</p>
                      <p className="text-[12px] text-willow-muted">
                        PIC: {item.pic} · Tenggat: {item.due}
                      </p>
                    </div>
                    <CheckCircle2 className="h-5 w-5 text-willow-primary" />
                  </div>
                ))}
              </div>
            )}

            {minuteTab === 'summary' && (
              <div className="rounded-2xl border border-willow-border bg-willow-surface p-4 text-[13.5px] leading-relaxed text-willow-ink">
                Tim menyepakati peluncuran produk minggu ini, finalisasi foto kemasan, dan pengiriman katalog ke divisi penjualan.
              </div>
            )}

            {minuteTab === 'mindmap' && (
              <div className="space-y-2">
                {['1. Peluncuran Produk', '2. Finalisasi Harga', '3. Distribusi Katalog'].map((node) => (
                  <div
                    key={node}
                    className="rounded-xl border-l-4 border-willow-primary bg-willow-light/60 p-3 text-[13.5px] font-semibold text-willow-dark"
                  >
                    {node}
                  </div>
                ))}
              </div>
            )}

            {minuteTab === 'transcript' && (
              <div className="space-y-2 rounded-2xl border border-willow-border bg-white p-3.5 text-[13px] text-willow-ink">
                <p><b>@anna:</b> Foto kemasan sudah siap, kita pakai latar krem.</p>
                <p><b>@rio:</b> Siap, besok saya kirim katalog ke tim sales.</p>
              </div>
            )}
          </div>
        )}

        {view === 'calendar' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-willow-border bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-[15px] font-bold text-willow-ink">Desember 2026</span>
                <CalendarIcon className="h-4 w-4 text-willow-primary" />
              </div>
              <div className="grid grid-cols-7 gap-1 text-center text-[12px]">
                {['Sn', 'Sl', 'Rb', 'Km', 'Jm', 'Sb', 'Mg'].map((d) => (
                  <span key={d} className="py-1 font-semibold text-willow-muted">
                    {d}
                  </span>
                ))}
                {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    className={`h-9 cursor-pointer rounded-xl font-semibold transition ${
                      selectedDay === day
                        ? 'bg-willow-primary text-white'
                        : 'hover:bg-willow-surface text-willow-ink'
                    }`}
                  >
                    {day}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-willow-border bg-willow-light/50 p-3.5">
              <p className="text-[13px] font-bold text-willow-dark">
                Agenda {selectedDay} Desember
              </p>
              <p className="mt-1 text-[13px] text-willow-ink">
                10:00 WITA — Product Sprint Review (Stream Video + Notulen AI)
              </p>
            </div>
          </div>
        )}

        {view === 'drive' && (
          <div className="space-y-3.5">
            <div className="flex gap-2">
              {[
                { id: 'docs', label: 'Docs', icon: FileText },
                { id: 'sheets', label: 'Sheets', icon: FileSpreadsheet },
                { id: 'slides', label: 'Slides', icon: Presentation },
              ].map((t) => {
                const Icon = t.icon
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDriveTab(t.id as any)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${
                      driveTab === t.id
                        ? 'bg-willow-primary text-white'
                        : 'bg-willow-surface text-willow-muted'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{t.label}</span>
                  </button>
                )
              })}
            </div>

            <div className="rounded-2xl border border-willow-border bg-white p-4">
              {driveTab === 'docs' && (
                <div className="space-y-2 text-[13.5px]">
                  <p className="font-bold text-willow-ink">Launch Brief — Willow v6</p>
                  <p className="text-willow-muted">
                    Dokumen kolaboratif tersimpan di Matrix Media Repository (/_matrix/media/v3).
                  </p>
                </div>
              )}
              {driveTab === 'sheets' && (
                <table className="w-full border-collapse text-[12.5px]">
                  <thead>
                    <tr className="bg-willow-light text-left text-willow-dark">
                      <th className="border border-willow-border p-2">Item</th>
                      <th className="border border-willow-border p-2">Qty</th>
                      <th className="border border-willow-border p-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-willow-border p-2">Paket Pro</td>
                      <td className="border border-willow-border p-2">12</td>
                      <td className="border border-willow-border p-2">Aktif</td>
                    </tr>
                  </tbody>
                </table>
              )}
              {driveTab === 'slides' && (
                <div className="flex aspect-video flex-col justify-center rounded-2xl bg-[linear-gradient(135deg,#084C28,#00C853)] p-5 text-white">
                  <p className="text-[18px] font-extrabold">Willow Launch Deck</p>
                  <p className="mt-1 text-[12.5px] text-white/85">
                    Message. Work. Together.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {view === 'team' && (
          <div className="space-y-3.5">
            <div className="rounded-2xl border border-willow-border bg-willow-light/60 p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-willow-dark" />
                  <span className="text-[14px] font-bold text-willow-dark">
                    Kursi Inti Team (5 / 5)
                  </span>
                </div>
                <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-willow-dark">
                  Tamu Gratis
                </span>
              </div>
              <p className="mt-1.5 text-[12.5px] text-willow-muted">
                1.800 menit (30 jam) Notulen AI bersama per workspace per bulan. Undangan tamu tetap gratis tanpa mengurangi kursi inti.
              </p>
            </div>

            <div className="rounded-2xl border border-willow-border bg-white p-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-willow-primary" />
                <div>
                  <p className="text-[13.5px] font-semibold text-willow-ink">Izin AI Workspace</p>
                  <p className="text-[11.5px] text-willow-muted">Tamu tidak otomatis memakai kuota Team</p>
                </div>
              </div>
              <Sparkles className="h-4 w-4 text-willow-primary" />
            </div>

            <button
              type="button"
              onClick={onOpenBilling}
              className="w-full cursor-pointer rounded-full bg-willow-dark py-3 text-[14px] font-semibold text-white"
            >
              Kelola Tagihan Workspace
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
