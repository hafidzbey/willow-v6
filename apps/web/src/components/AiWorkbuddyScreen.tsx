import { useState, type FormEvent } from 'react'
import {
  CheckSquare,
  FileText,
  Mic,
  PenLine,
  Search,
  Send,
  Sparkles,
} from 'lucide-react'
import type { ChatRoom } from '../types'

interface AiWorkbuddyScreenProps {
  rooms: ChatRoom[]
  onOpenRoom: (roomId: string) => void
}

export function AiWorkbuddyScreen({ rooms, onOpenRoom }: AiWorkbuddyScreenProps) {
  const [query, setQuery] = useState('')
  const [answer, setAnswer] = useState<string | null>(null)
  const [matches, setMatches] = useState<Array<{ room: ChatRoom; text: string; by: string }>>([])

  const runSearch = (q: string) => {
    const clean = q.trim().toLowerCase()
    if (!clean) return
    const found: Array<{ room: ChatRoom; text: string; by: string }> = []
    for (const r of rooms) {
      for (const m of r.messages) {
        if (m.eligible !== false && m.text.toLowerCase().includes(clean)) {
          found.push({ room: r, text: m.text, by: m.by })
        }
      }
    }
    setMatches(found.slice(0, 8))
    setAnswer(
      found.length > 0
        ? `Ditemukan ${found.length} pesan terkait "${q}".`
        : `Belum ada pesan yang cocok dengan "${q}".`
    )
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    runSearch(query)
  }

  const actions = [
    {
      icon: FileText,
      label: 'Summarize conversations',
      onClick: () => {
        const total = rooms.reduce((acc, r) => acc + r.messages.length, 0)
        setMatches([])
        setAnswer(
          `Kamu memiliki ${rooms.length} ruang obrolan aktif dengan total ${total} pesan tersinkron via Matrix v1.20.`
        )
      },
    },
    {
      icon: CheckSquare,
      label: 'Turn chat into tasks',
      onClick: () => runSearch('tolong'),
    },
    {
      icon: PenLine,
      label: 'Draft a reply',
      onClick: () => {
        setMatches([])
        setAnswer(
          'Draft balasan cepat: "Siap, sudah saya cek dan sedang diproses. Update menyusul ya!"'
        )
      },
    },
    {
      icon: Search,
      label: 'Find any information',
      onClick: () => runSearch('halo'),
    },
  ]

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      <header className="px-4 pb-2 pt-4 text-center">
        <h1 className="text-[20px] font-extrabold tracking-[-0.02em] text-willow-ink">
          AI Workbuddy
        </h1>
        <p className="mt-0.5 text-[12.5px] text-willow-muted">
          Your AI partner for work and communication.
        </p>
      </header>

      <div className="flex-1 overflow-y-auto px-4 pb-4">
        {/* Glowing Orb matching Brand Board */}
        <div className="my-5 flex justify-center">
          <div className="relative flex h-24 w-24 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_35%,#5CFF9D_0%,#00C853_55%,#0B7A3E_100%)] shadow-[0_12px_36px_rgba(0,200,83,0.38)]">
            <Sparkles className="h-10 w-10 text-white" />
          </div>
        </div>

        {/* 2x2 Quick Action Cards */}
        <div className="grid grid-cols-2 gap-2.5">
          {actions.map((act) => {
            const Icon = act.icon
            return (
              <button
                key={act.label}
                type="button"
                onClick={act.onClick}
                className="flex cursor-pointer flex-col items-start gap-2 rounded-2xl border border-willow-border bg-willow-surface/70 p-3.5 text-left transition hover:border-willow-primary/40 hover:bg-willow-light/50"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-willow-light text-willow-dark">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="text-[12.5px] font-semibold leading-snug text-willow-ink">
                  {act.label}
                </span>
              </button>
            )
          })}
        </div>

        {answer && (
          <div className="mt-4 rounded-2xl border border-willow-primary/25 bg-willow-light/60 p-3.5">
            <p className="text-[13.5px] font-medium text-willow-ink">{answer}</p>
            {matches.length > 0 && (
              <div className="mt-2.5 space-y-1.5">
                {matches.map((m, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onOpenRoom(m.room.id)}
                    className="block w-full cursor-pointer rounded-xl bg-white px-3 py-2 text-left text-[12.5px] shadow-2xs hover:bg-willow-surface"
                  >
                    <span className="font-bold text-willow-dark">
                      {m.room.name} · {m.by}:{' '}
                    </span>
                    <span className="text-willow-ink">{m.text}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Ask Workbuddy bar */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-willow-border bg-white px-3.5 py-2.5"
      >
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ask Workbuddy..."
          className="flex-1 rounded-full bg-willow-surface px-4 py-2.5 text-[14px] text-willow-ink outline-none placeholder:text-willow-muted focus:ring-2 focus:ring-willow-primary/25"
        />
        <button
          type="submit"
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-willow-primary text-white"
        >
          {query.trim() ? <Send className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
      </form>
    </div>
  )
}
