import { useState, type FormEvent } from 'react'
import { ChevronLeft } from 'lucide-react'
import { ASSISTANT_HINTS, roomName } from '../lib/helpers'
import type { AssistantResult, ChatRoom, TaskProposal } from '../types'

interface AssistantScreenProps {
  me: string
  room: ChatRoom
  askResult: AssistantResult | null
  proposals: TaskProposal[]
  loadingProposals: boolean
  onBack: () => void
  onAsk: (q: string) => Promise<void>
  onConfirmProposal: (proposal: TaskProposal) => Promise<void>
}

export function AssistantScreen({
  me,
  room,
  askResult,
  proposals,
  loadingProposals,
  onBack,
  onAsk,
  onConfirmProposal,
}: AssistantScreenProps) {
  const [query, setQuery] = useState('')
  const [asking, setAsking] = useState(false)

  const runAsk = async (q: string) => {
    const trimmed = q.trim()
    if (!trimmed || asking) return
    setQuery(trimmed)
    setAsking(true)
    try {
      await onAsk(trimmed)
    } finally {
      setAsking(false)
    }
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    void runAsk(query)
  }

  return (
    <>
      <header className="flex min-h-[60px] shrink-0 items-center gap-2 border-b border-willow-outline bg-willow-surface px-3.5 py-3">
        <button
          type="button"
          onClick={onBack}
          title="Kembali"
          aria-label="Kembali"
          className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-soft hover:text-willow-primary"
        >
          <ChevronLeft className="h-[22px] w-[22px]" />
        </button>
        <div className="min-w-0 flex-1">
          <strong className="block truncate text-[18px] font-bold tracking-[-0.3px] text-willow-ink">
            Ask Willow &amp; WorkBuddy
          </strong>
          <small className="block truncate text-[12px] text-willow-muted">
            {roomName(room, me)}
          </small>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-3.5 py-3">
        <form onSubmit={handleSubmit} className="mb-2 flex gap-2">
          <input
            className="w-full rounded-[14px] border border-[#d5e2da] bg-white px-3.5 py-2.5 text-[15px] text-willow-ink outline-none focus:border-willow-primary focus:shadow-[0_0_0_3px_rgba(7,135,68,0.12)]"
            placeholder="Cari topik, PIC, atau keputusan…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            required
          />
          <button
            type="submit"
            disabled={asking}
            className="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full bg-willow-primary px-4 py-2.5 text-[14px] font-semibold text-white hover:brightness-95 disabled:opacity-55"
          >
            Tanya
          </button>
        </form>

        <div className="mb-2.5 flex gap-1.5 overflow-x-auto pb-1.5">
          {ASSISTANT_HINTS.map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => void runAsk(h)}
              className="cursor-pointer whitespace-nowrap rounded-full border border-transparent bg-[#f1f4f2] px-3 py-[7px] text-[12px] font-semibold text-willow-ink hover:border-[#b7e2c7] hover:bg-willow-soft hover:text-willow-soft-text"
            >
              {h}
            </button>
          ))}
        </div>

        {askResult && (
          <div className="mb-3">
            <div className="mb-2.5 rounded-[14px] bg-willow-soft p-[13px] text-[13px] leading-[1.5] text-[#124f30]">
              {askResult.answer}
            </div>
            {askResult.items.map((m) => (
              <div
                key={m.id}
                className="mb-2.5 rounded-[14px] bg-white p-[13px] shadow-[0_2px_6px_rgba(17,34,24,0.04)]"
              >
                <small className="text-[12px] text-willow-muted">
                  @{m.by} {m.tag || ''}
                </small>
                <div className="mt-1 text-[13px] text-willow-ink">{m.text}</div>
              </div>
            ))}
          </div>
        )}

        <h3 className="mb-2 mt-3.5 text-[15px] font-bold text-willow-ink">
          Usulan Tugas · WorkBuddy ({proposals.length})
        </h3>

        {loadingProposals ? (
          <div className="rounded-[14px] bg-white p-[13px] shadow-[0_2px_6px_rgba(17,34,24,0.04)]">
            <small className="text-willow-muted">Memuat usulan…</small>
          </div>
        ) : proposals.length > 0 ? (
          proposals.map((p) => (
            <div
              key={p.id}
              className="mb-2.5 rounded-[14px] bg-white p-[13px] shadow-[0_2px_6px_rgba(17,34,24,0.04)]"
            >
              <div className="text-[13px] text-willow-ink">{p.text}</div>
              <small className="mb-2.5 mt-1 block text-[12px] text-willow-muted">
                PIC saran: @{p.owner || me} · {p.due || 'Tanpa tenggat'}
              </small>
              <button
                type="button"
                onClick={() => void onConfirmProposal(p)}
                className="inline-flex cursor-pointer items-center justify-center rounded-full bg-willow-primary px-3.5 py-[7px] text-[12px] font-semibold text-white hover:brightness-95"
              >
                Konfirmasi ke Board
              </button>
            </div>
          ))
        ) : (
          <div className="rounded-[14px] bg-white p-[13px] shadow-[0_2px_6px_rgba(17,34,24,0.04)]">
            <small className="text-willow-muted">Tidak ada usulan instruksi baru.</small>
          </div>
        )}
      </div>
    </>
  )
}
