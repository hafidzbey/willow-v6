import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Clock, Lock, Search, Send } from 'lucide-react'
import { formatChatTime } from '../lib/helpers'
import { getPrivacyPrefs } from '../lib/willowApiAdapter'
import type { ChatRoom } from '../types'

interface AiWorkbuddyScreenProps {
  rooms: ChatRoom[]
  onOpenRoom: (roomId: string) => void
}

const PAGE_SIZE = 8

export function AiWorkbuddyScreen({ rooms, onOpenRoom }: AiWorkbuddyScreenProps) {
  const [query, setQuery] = useState('')
  const [searched, setSearched] = useState('')
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [includePrivateLocal, setIncludePrivateLocal] = useState(false)

  useEffect(() => {
    let active = true
    getPrivacyPrefs()
      .then((prefs) => {
        if (active && !prefs.privateRoomDefault) {
          // Still keep opt-in false by default for local search safety
          setIncludePrivateLocal(false)
        }
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const found = useMemo(() => {
    const clean = searched.trim().toLowerCase()
    if (!clean) return []
    return rooms
      .filter((room) => includePrivateLocal || room.kind !== 'Private Room')
      .flatMap((room) =>
        room.messages
          .filter((m) => {
            if (!m.text.toLowerCase().includes(clean)) return false
            if (!includePrivateLocal && room.kind === 'Workspace' && m.eligible === false) {
              return false
            }
            return true
          })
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
  }, [rooms, searched, includePrivateLocal])

  const matches = found.slice(0, limit)

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = query.trim()
    setSearched(trimmed)
    setLimit(PAGE_SIZE)
  }

  const resultSummary = !searched
    ? null
    : found.length === 0
      ? `Belum ada pesan yang cocok dengan "${searched}".`
      : found.length > matches.length
        ? `Menampilkan ${matches.length} dari ${found.length} pesan terbaru untuk "${searched}".`
        : `Ditemukan ${found.length} pesan terbaru untuk "${searched}".`

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      <header className="border-b border-willow-border px-4 pb-3 pt-4">
        <div className="flex items-center justify-center gap-2">
          <h1 className="text-[20px] font-extrabold tracking-[-0.02em] text-willow-ink">
            Pencarian Pesan
          </h1>
          <span className="rounded-full bg-willow-light px-2.5 py-0.5 text-[10.5px] font-bold text-willow-wordmark">
            Lokal
          </span>
        </div>
        <p className="mt-1 text-center text-[12.5px] text-willow-muted">
          Cari pesan lintas ruang di perangkat ini. Fitur AI Workbuddy (ringkasan &amp; draf) segera hadir.
        </p>
      </header>

      <div className="flex-1 overflow-y-auto px-4 pb-4 pt-3.5">
        {/* Honest beta status banner */}
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/80 p-3 text-[12px] text-amber-950">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="font-bold">AI Workbuddy segera hadir</p>
            <p className="mt-0.5 text-amber-900">
              Layar ini saat ini hanya melakukan pencarian teks langsung dari pesan yang sudah tersinkron di perangkat Anda — belum terhubung ke model AI.
            </p>
          </div>
        </div>

        {/* Opt-in privacy filter */}
        <label
          htmlFor="search-include-private"
          className="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-willow-border bg-willow-surface/60 px-3.5 py-2.5"
        >
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0 text-willow-muted" />
            <span className="text-[12.5px] font-medium text-willow-ink">
              Sertakan pesan dari ruang privat (lokal saja)
            </span>
          </div>
          <input
            id="search-include-private"
            type="checkbox"
            checked={includePrivateLocal}
            onChange={(e) => {
              setIncludePrivateLocal(e.target.checked)
              setLimit(PAGE_SIZE)
            }}
            className="h-4 w-4 shrink-0 accent-willow-primary"
          />
        </label>

        {!searched && (
          <div className="my-10 flex flex-col items-center text-center text-willow-muted">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-willow-light text-willow-dark">
              <Search className="h-6 w-6" />
            </span>
            <p className="mt-3 text-[14px] font-semibold text-willow-ink">
              Mulai cari pesan Anda
            </p>
            <p className="mt-1 max-w-xs text-[12.5px]">
              Ketik kata kunci di kolom bawah untuk melihat hasil terbaru dari semua ruang yang tersinkron.
            </p>
          </div>
        )}

        {resultSummary && (
          <div className="mt-4 rounded-2xl border border-willow-primary/25 bg-willow-light/55 p-3.5">
            <p className="text-[13px] font-semibold text-willow-wordmark">
              {resultSummary}
            </p>

            {matches.length > 0 && (
              <div className="mt-2.5 space-y-2">
                {matches.map((m) => (
                  <button
                    key={`${m.roomId}:${m.id}`}
                    type="button"
                    onClick={() => onOpenRoom(m.roomId)}
                    className="block w-full cursor-pointer rounded-xl bg-white px-3 py-2.5 text-left shadow-2xs transition hover:bg-willow-surface"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[12px] font-bold text-willow-dark">
                        {m.roomName} · {m.by}
                      </span>
                      <span className="shrink-0 text-[11px] text-willow-muted">
                        {formatChatTime(m.time)}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-3 text-[12.5px] text-willow-ink">
                      {m.text}
                    </p>
                  </button>
                ))}
              </div>
            )}

            {found.length > matches.length && (
              <button
                type="button"
                onClick={() => setLimit((prev) => prev + PAGE_SIZE)}
                className="mt-3 w-full cursor-pointer rounded-full border border-willow-border bg-white py-2 text-[12.5px] font-semibold text-willow-dark hover:bg-willow-surface"
              >
                Tampilkan lebih banyak ({found.length - matches.length} tersisa)
              </button>
            )}
          </div>
        )}
      </div>

      {/* Bottom message search bar */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-willow-border bg-white px-3.5 py-2.5"
      >
        <label htmlFor="message-search-input" className="sr-only">
          Cari pesan
        </label>
        <input
          id="message-search-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ketik kata kunci pencarian…"
          className="flex-1 rounded-full bg-willow-surface px-4 py-2.5 text-[14px] text-willow-ink outline-none placeholder:text-willow-muted focus:ring-2 focus:ring-willow-primary/25"
        />
        <button
          type="submit"
          aria-label="Cari pesan"
          disabled={!query.trim()}
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-willow-primary text-white disabled:cursor-not-allowed disabled:opacity-45"
        >
          {query.trim() ? <Send className="h-4 w-4" /> : <Search className="h-4 w-4" />}
        </button>
      </form>
    </div>
  )
}
