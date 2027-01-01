import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Download, Flag, Trash2 } from 'lucide-react'
import {
  createReport,
  exportMyAccountData,
  listMyReports,
  withdrawReport,
  type ReportReason,
  type ReportSummaryDto,
} from '../../lib/willowFeatureApi'

const REASONS: Array<{ value: ReportReason; label: string }> = [
  { value: 'SPAM', label: 'Spam' },
  { value: 'SCAM', label: 'Penipuan' },
  { value: 'HARASSMENT', label: 'Pelecehan' },
  { value: 'IMPERSONATION', label: 'Penyamaran' },
  { value: 'VIOLENCE', label: 'Kekerasan' },
  { value: 'SEXUAL_CONTENT', label: 'Konten Seksual' },
  { value: 'OTHER', label: 'Lainnya' },
]

export function ReportsView() {
  const [reports, setReports] = useState<ReportSummaryDto[]>([])
  const [reason, setReason] = useState<ReportReason>('SPAM')
  const [note, setNote] = useState('')
  const [subjectUserId, setSubjectUserId] = useState('')
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const list = await listMyReports()
      setReports(Array.isArray(list) ? list : [])
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat laporan.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setNotice('')
    try {
      const created = await createReport({
        reason,
        ...(note.trim() ? { note: note.trim() } : {}),
        ...(subjectUserId.trim() ? { subjectUserId: subjectUserId.trim() } : {}),
      })
      setReports((prev) => [created, ...prev])
      setNote('')
      setSubjectUserId('')
      setNotice('Laporan tercatat di server.')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim laporan (perlu ID user/percakapan valid).')
    }
  }

  const handleWithdraw = async (id: string) => {
    try {
      await withdrawReport(id)
      setReports((prev) => prev.filter((r) => r.id !== id))
      setNotice('Laporan ditarik.')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menarik laporan.')
    }
  }

  const handleExport = async () => {
    setExporting(true)
    setError('')
    setNotice('')
    try {
      const payload = await exportMyAccountData()
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'willow-account-export.json'
      a.click()
      URL.revokeObjectURL(url)
      setNotice('Ekspor metadata akun diunduh (tanpa isi pesan sesuai ADR-0015).')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengekspor data akun.')
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="rounded-full bg-willow-light px-2.5 py-0.5 text-[11px] font-bold text-willow-dark">
          PostgreSQL Live
        </span>
        <button
          type="button"
          disabled={exporting}
          onClick={() => void handleExport()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-willow-dark px-3.5 py-1.5 text-[11.5px] font-semibold text-white disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" />
          {exporting ? 'Menyiapkan…' : 'Ekspor Data Akun'}
        </button>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2.5 rounded-2xl border border-willow-border bg-willow-surface/50 p-3.5">
        <p className="inline-flex items-center gap-1.5 text-[13px] font-bold text-willow-ink">
          <Flag className="h-4 w-4 text-willow-dark" />
          Buat Laporan Baru
        </p>
        <select
          value={reason}
          onChange={(e) => setReason(e.target.value as ReportReason)}
          className="w-full rounded-xl border border-willow-border bg-white px-3 py-2 text-[13px]"
        >
          {REASONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
        <input
          value={subjectUserId}
          onChange={(e) => setSubjectUserId(e.target.value)}
          placeholder="UUID Pengguna (opsional)"
          className="w-full rounded-xl border border-willow-border bg-white px-3 py-2 text-[12.5px] outline-none focus:border-willow-primary"
        />
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          placeholder="Catatan laporan (opsional)…"
          className="w-full rounded-xl border border-willow-border bg-white px-3 py-2 text-[12.5px] outline-none focus:border-willow-primary"
        />
        <button
          type="submit"
          className="cursor-pointer rounded-full bg-willow-primary px-4 py-2 text-[12.5px] font-semibold text-white"
        >
          Kirim Laporan
        </button>
      </form>

      {notice && <p className="rounded-xl bg-willow-light/60 px-3 py-2 text-[12px] text-willow-dark">{notice}</p>}
      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-[12px] text-willow-danger">{error}</p>}

      <div className="space-y-2">
        <p className="text-[11.5px] font-bold uppercase tracking-wider text-willow-muted">
          Laporan Saya ({reports.length})
        </p>
        {loading && reports.length === 0 ? (
          <p className="py-4 text-center text-[13px] text-willow-muted">Memuat laporan…</p>
        ) : reports.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-willow-border p-4 text-center text-[12.5px] text-willow-muted">
            Belum ada laporan yang dikirim.
          </p>
        ) : (
          reports.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-2 rounded-2xl border border-willow-border p-3">
              <div>
                <p className="text-[13px] font-bold text-willow-ink">{r.reason}</p>
                <p className="text-[11.5px] text-willow-muted">
                  Status: <b>{r.state}</b>
                </p>
              </div>
              {!r.withdrawnAt && (
                <button
                  type="button"
                  onClick={() => void handleWithdraw(r.id)}
                  aria-label="Tarik laporan"
                  className="cursor-pointer rounded-full p-1.5 text-willow-muted hover:bg-red-50 hover:text-willow-danger"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  )
}
