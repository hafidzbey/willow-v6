import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { CheckCircle2, Lock, Search, Send, ShieldCheck, Sparkles } from 'lucide-react'
import { formatChatTime } from '../lib/helpers'
import {
  getAiConsentStatus,
  grantAiConsent,
  revokeAiConsent,
  runAiCatchUp,
  type AiCatchUpItem,
  type AiCatchUpResultDto,
  type AiConsentStatusDto,
} from '../lib/willowFeatureApi'
import type { ChatRoom } from '../types'

interface AiWorkbuddyScreenProps {
  rooms: ChatRoom[]
  onOpenRoom: (roomId: string) => void
}

const PAGE_SIZE = 8

function renderItemText(item: string | AiCatchUpItem): string {
  if (typeof item === 'string') return item
  return String(item.text || item.title || item.summary || JSON.stringify(item))
}

export function AiWorkbuddyScreen({ rooms, onOpenRoom }: AiWorkbuddyScreenProps) {
  const [tab, setTab] = useState<'catchup' | 'search'>('catchup')

  // Real backend AI Catch Up & Consent (PostgreSQL + AI_PROVIDER=local).
  // Server enforces ADR-0002: AI actions are only permitted in ORGANIZATION Workspace rooms.
  const eligibleRooms = useMemo(
    () => rooms.filter((r) => r.kind === 'Workspace'),
    [rooms]
  )
  const [selectedRoomId, setSelectedRoomId] = useState<string>('')
  const [consent, setConsent] = useState<AiConsentStatusDto | null>(null)
  const [loadingConsent, setLoadingConsent] = useState(false)
  const [runningCatchUp, setRunningCatchUp] = useState(false)
  const [catchUpResult, setCatchUpResult] = useState<AiCatchUpResultDto | null>(null)
  const [aiError, setAiError] = useState('')

  useEffect(() => {
    if (!selectedRoomId && eligibleRooms.length > 0) {
      setSelectedRoomId(eligibleRooms[0].id)
    }
  }, [eligibleRooms, selectedRoomId])

  useEffect(() => {
    if (!selectedRoomId) {
      setConsent(null)
      setCatchUpResult(null)
      return
    }
    let active = true
    setLoadingConsent(true)
    setAiError('')
    setCatchUpResult(null)
    getAiConsentStatus(selectedRoomId)
      .then((res) => {
        if (active) setConsent(res)
      })
      .catch((err: unknown) => {
        if (active) {
          setConsent(null)
          setAiError(err instanceof Error ? err.message : 'Gagal memuat status izin AI.')
        }
      })
      .finally(() => {
        if (active) setLoadingConsent(false)
      })
    return () => {
      active = false
    }
  }, [selectedRoomId])

  const handleToggleConsent = async () => {
    if (!selectedRoomId || loadingConsent) return
    setLoadingConsent(true)
    setAiError('')
    try {
      if (consent?.granted) {
        await revokeAiConsent(selectedRoomId)
      } else {
        await grantAiConsent(selectedRoomId)
      }
      const updated = await getAiConsentStatus(selectedRoomId)
      setConsent(updated)
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Gagal mengubah izin AI.')
    } finally {
      setLoadingConsent(false)
    }
  }

  const handleRunCatchUp = async () => {
    if (!selectedRoomId || runningCatchUp) return
    setRunningCatchUp(true)
    setAiError('')
    try {
      const res = await runAiCatchUp(selectedRoomId)
      setCatchUpResult(res)
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Gagal menjalankan Catch Up.')
    } finally {
      setRunningCatchUp(false)
    }
  }

  // Real local cross-room message search
  const [query, setQuery] = useState('')
  const [searched, setSearched] = useState('')
  const [limit, setLimit] = useState(PAGE_SIZE)

  const found = useMemo(() => {
    const clean = searched.trim().toLowerCase()
    if (!clean) return []
    return rooms
      .filter((room) => room.kind !== 'Private Room')
      .flatMap((room) =>
        room.messages
          .filter((m) => m.text.toLowerCase().includes(clean) && m.eligible === true)
          .map((m) => ({
            id: m.id,
            roomId: room.id,
            roomName: room.name,
            roomKind: room.kind,
            by: m.by,
            text: m.text,
            time: m.time,
          }))
      )
      .sort((a, b) => b.time - a.time)
  }, [rooms, searched])

  const matches = found.slice(0, limit)

  const handleSubmitSearch = (e: FormEvent) => {
    e.preventDefault()
    setSearched(query.trim())
    setLimit(PAGE_SIZE)
  }

  const summarySections: Array<{ label: string; items: Array<string | AiCatchUpItem> }> = catchUpResult
    ? [
        { label: 'Keputusan', items: catchUpResult.summary.decisions },
        { label: 'Tugas', items: catchUpResult.summary.tasks },
        { label: 'Persetujuan', items: catchUpResult.summary.approvals },
        { label: 'Risiko', items: catchUpResult.summary.risks },
        { label: 'Pertanyaan', items: catchUpResult.summary.questions },
        { label: 'Konteks', items: catchUpResult.summary.context },
      ].filter((s) => s.items.length > 0)
    : []

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      <header className="border-b border-willow-border px-4 pb-3 pt-4">
        <div className="flex items-center justify-center gap-2">
          <h1 className="text-[20px] font-extrabold tracking-[-0.02em] text-willow-ink">
            AI Catch Up &amp; Pencarian
          </h1>
          <span className="rounded-full bg-willow-light px-2.5 py-0.5 text-[10.5px] font-bold text-willow-dark">
            Mode Lokal
          </span>
        </div>
        <p className="mt-1 text-center text-[12px] text-willow-muted">
          Tersambung ke <code>/v1/conversations/:id/ai/*</code> (PostgreSQL). Tanpa LLM cloud.
        </p>

        <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-full bg-willow-surface p-1">
          <button
            type="button"
            onClick={() => setTab('catchup')}
            className={`cursor-pointer rounded-full py-1.5 text-[12.5px] font-semibold transition ${
              tab === 'catchup' ? 'bg-white text-willow-dark shadow-sm' : 'text-willow-muted'
            }`}
          >
            Catch Up Server
          </button>
          <button
            type="button"
            onClick={() => setTab('search')}
            className={`cursor-pointer rounded-full py-1.5 text-[12.5px] font-semibold transition ${
              tab === 'search' ? 'bg-white text-willow-dark shadow-sm' : 'text-willow-muted'
            }`}
          >
            Cari Pesan
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {tab === 'catchup' ? (
          <div className="space-y-3.5">
            {eligibleRooms.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-willow-border p-5 text-center text-[13px] text-willow-muted">
                Belum ada ruang <b>Workspace</b> organisasi. Sesuai ADR-0002, AI Catch Up dan izin AI hanya tersedia di ruang Workspace — obrolan pribadi dan grup personal otomatis dikecualikan.
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="ai-room-select" className="text-[12px] font-semibold text-willow-muted">
                    Pilih Ruang (selain PRIVATE_ROOM)
                  </label>
                  <select
                    id="ai-room-select"
                    value={selectedRoomId}
                    onChange={(e) => setSelectedRoomId(e.target.value)}
                    className="w-full rounded-2xl border border-willow-border bg-white px-3.5 py-2.5 text-[13.5px] text-willow-ink outline-none focus:border-willow-primary"
                  >
                    {eligibleRooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.kind})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="rounded-2xl border border-willow-border bg-willow-surface/60 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-willow-dark" />
                      <div>
                        <p className="text-[13px] font-bold text-willow-ink">
                          Izin Pemrosesan AI ({consent?.policyVersion || 'v1'})
                        </p>
                        <p className="text-[11.5px] text-willow-muted">
                          {loadingConsent
                            ? 'Memeriksa status izin…'
                            : consent?.granted
                              ? 'Anda sudah menyetujui pemrosesan AI untuk ruang ini.'
                              : 'Belum disetujui. AI tidak akan memproses ruang ini.'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={loadingConsent || !selectedRoomId}
                      onClick={() => void handleToggleConsent()}
                      className={`shrink-0 cursor-pointer rounded-full px-3 py-1.5 text-[11.5px] font-semibold ${
                        consent?.granted
                          ? 'border border-willow-border bg-white text-willow-ink'
                          : 'bg-willow-dark text-white'
                      }`}
                    >
                      {consent?.granted ? 'Cabut Izin' : 'Setujui'}
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={runningCatchUp || !consent?.granted}
                  onClick={() => void handleRunCatchUp()}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-willow-primary py-3 text-[13.5px] font-semibold text-white hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>{runningCatchUp ? 'Menjalankan Catch Up…' : 'Jalankan Catch Up Ruang'}</span>
                </button>

                {aiError && (
                  <p className="rounded-2xl bg-red-50 px-3.5 py-2.5 text-[12.5px] text-willow-danger">
                    {aiError}
                  </p>
                )}

                {catchUpResult && (
                  <div className="space-y-3 rounded-2xl border border-willow-border bg-white p-4">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="inline-flex items-center gap-1 font-bold text-willow-dark">
                        <CheckCircle2 className="h-4 w-4" />
                        Seq {catchUpResult.fromSeq}–{catchUpResult.toSeq}
                      </span>
                      <span className="text-willow-muted">
                        {catchUpResult.grounded ? 'Berbasis pesan' : 'Kosong'}
                      </span>
                    </div>

                    {catchUpResult.reason && summarySections.length === 0 && (
                      <p className="text-[12.5px] text-willow-muted">{catchUpResult.reason}</p>
                    )}

                    {summarySections.length === 0 && !catchUpResult.reason && (
                      <p className="text-[12.5px] text-willow-muted">
                        Tidak ada ringkasan baru yang ditemukan pada rentang pesan ini.
                      </p>
                    )}

                    {summarySections.map((section) => (
                      <div key={section.label} className="space-y-1">
                        <p className="text-[11.5px] font-bold uppercase tracking-wider text-willow-muted">
                          {section.label}
                        </p>
                        <ul className="list-disc space-y-1 pl-4 text-[13px] text-willow-ink">
                          {section.items.map((item, i) => (
                            <li key={`${section.label}-${i}`}>{renderItemText(item)}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="space-y-3.5">
            <form onSubmit={handleSubmitSearch} className="flex gap-2">
              <label htmlFor="local-search-input" className="sr-only">
                Cari pesan yang diizinkan AI
              </label>
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-willow-muted" />
                <input
                  id="local-search-input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cari pesan di ruang non-pribadi…"
                  className="w-full rounded-full border border-willow-border bg-willow-surface py-2 pl-10 pr-4 text-[13px] text-willow-ink outline-none focus:border-willow-primary focus:bg-white"
                />
              </div>
              <button
                type="submit"
                aria-label="Cari"
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-willow-primary text-white hover:brightness-95"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>

            <div className="flex items-start gap-2 rounded-2xl bg-willow-surface p-3 text-[11.5px] text-willow-muted">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-willow-dark" />
              <span>
                Hanya menampilkan pesan yang memiliki flag <code>eligible === true</code> dan bukan dari ruang <code>PRIVATE_ROOM</code>.
              </span>
            </div>

            {searched && (
              <p className="text-[12px] font-medium text-willow-muted">
                {found.length === 0
                  ? `Tidak ada pesan yang cocok dengan "${searched}".`
                  : `Menampilkan ${matches.length} dari ${found.length} hasil terbaru.`}
              </p>
            )}

            <div className="space-y-2">
              {matches.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenRoom(item.roomId)}
                  className="w-full cursor-pointer rounded-2xl border border-willow-border bg-white p-3 text-left hover:bg-willow-surface"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-willow-muted">
                    <span className="truncate font-semibold text-willow-dark">
                      {item.roomName} · {item.by}
                    </span>
                    <span className="shrink-0">{formatChatTime(item.time)}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[13px] text-willow-ink">{item.text}</p>
                </button>
              ))}
            </div>

            {found.length > matches.length && (
              <button
                type="button"
                onClick={() => setLimit((l) => l + PAGE_SIZE)}
                className="w-full cursor-pointer rounded-full border border-willow-border py-2 text-[12.5px] font-semibold text-willow-dark hover:bg-willow-surface"
              >
                Tampilkan lebih banyak
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
