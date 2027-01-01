import { useState } from 'react'
import { Plus, RefreshCw, Search, Sparkles, X } from 'lucide-react'
import { formatChatTime, roomUnread } from '../lib/helpers'
import type { ChatRoom } from '../types'

interface ChatsScreenProps {
  me: string
  rooms: ChatRoom[]
  search: string
  onSearchChange: (val: string) => void
  onOpenRoom: (id: string) => void
  onSync: () => void
  onNewChat: () => void
  onOpenAi: () => void
}

type ChatFilterTab = 'All' | 'Chats' | 'Work' | 'AI'

const AVATAR_COLORS = [
  'bg-[#E8FBEF] text-[#0B7A3E]',
  'bg-[#E3F2FD] text-[#1565C0]',
  'bg-[#FFF3E0] text-[#E65100]',
  'bg-[#F3E5F5] text-[#6A1B9A]',
  'bg-[#E0F2F1] text-[#00695C]',
]

function avatarTone(name: string) {
  let sum = 0
  for (let i = 0; i < name.length; i++) sum += name.charCodeAt(i)
  return AVATAR_COLORS[sum % AVATAR_COLORS.length]
}

export function ChatsScreen({
  me,
  rooms,
  search,
  onSearchChange,
  onOpenRoom,
  onSync,
  onNewChat,
  onOpenAi,
}: ChatsScreenProps) {
  const [filter, setFilter] = useState<ChatFilterTab>('All')
  const [showSearch, setShowSearch] = useState(false)

  const filtered = rooms.filter((r) => {
    if (filter === 'Chats' && (r.kind === 'Workspace' || r.kind === 'Willow')) return false
    if (filter === 'Work' && r.kind !== 'Workspace') return false
    if (filter === 'AI' && r.kind !== 'Willow') return false
    if (!search.trim()) return true
    const q = search.trim().toLowerCase()
    const last = r.messages[r.messages.length - 1]?.text || ''
    return r.name.toLowerCase().includes(q) || last.toLowerCase().includes(q)
  })

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      {/* Header matching Brand Board Chat Inbox */}
      <header className="flex items-center justify-between px-4 pb-2 pt-3">
        <div className="flex items-center gap-2">
          <img src="/logo.svg" alt="willow" className="h-7 w-7 rounded-[8px]" />
          <span className="text-[22px] font-extrabold tracking-[-0.03em] text-willow-wordmark">
            willow
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onSync}
            title="Sinkronkan"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-surface"
          >
            <RefreshCw className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            onClick={() => setShowSearch((v) => !v)}
            title="Cari"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-surface"
          >
            <Search className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onNewChat}
            title="Obrolan Baru"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-willow-primary text-white shadow-[0_4px_12px_rgba(0,200,83,0.3)] transition hover:brightness-95 active:scale-95"
          >
            <Plus className="h-5 w-5" strokeWidth={2.5} />
          </button>
        </div>
      </header>

      {/* Expandable Search */}
      {showSearch && (
        <div className="px-4 pb-2">
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-willow-muted" />
            <input
              autoFocus
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari obrolan atau pesan..."
              className="w-full rounded-full bg-willow-surface py-2 pl-9 pr-9 text-[14px] text-willow-ink outline-none focus:ring-2 focus:ring-willow-primary/30"
            />
            {search && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-3 cursor-pointer text-willow-muted"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Filter Pills: All | Chats | Work | AI */}
      <div className="flex items-center gap-2 px-4 py-2">
        {(['All', 'Chats', 'Work', 'AI'] as const).map((tab) => {
          const active = filter === tab
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition ${
                active
                  ? 'bg-willow-primary text-white shadow-[0_2px_8px_rgba(0,200,83,0.25)]'
                  : 'bg-willow-surface text-willow-muted hover:bg-willow-light hover:text-willow-dark'
              }`}
            >
              {tab}
            </button>
          )
        })}
      </div>

      {/* Chat List */}
      <div className="flex-1 overflow-y-auto px-2 pb-3">
        {/* Pinned AI Workbuddy quick row when on All or AI */}
        {(filter === 'All' || filter === 'AI') && !search.trim() && (
          <button
            type="button"
            onClick={onOpenAi}
            className="flex w-full cursor-pointer items-center gap-3 rounded-2xl px-2.5 py-2.5 text-left transition hover:bg-willow-surface"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-willow-primary text-white shadow-[0_4px_14px_rgba(0,200,83,0.28)]">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[15px] font-semibold text-willow-ink">
                  Willow AI Workbuddy
                </span>
                <span className="text-[11px] font-medium text-willow-primary">AI</span>
              </div>
              <p className="truncate text-[13px] text-willow-muted">
                Ringkas obrolan & ubah chat jadi tugas otomatis
              </p>
            </div>
          </button>
        )}

        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-willow-light text-willow-dark">
              <Plus className="h-6 w-6" />
            </div>
            <p className="text-[15px] font-semibold text-willow-ink">
              Belum ada percakapan
            </p>
            <p className="mt-1 text-[13px] text-willow-muted">
              Tekan tombol + di kanan atas untuk memulai obrolan baru.
            </p>
            <button
              type="button"
              onClick={onNewChat}
              className="mt-4 cursor-pointer rounded-full bg-willow-primary px-5 py-2 text-[13px] font-semibold text-white"
            >
              Mulai Obrolan
            </button>
          </div>
        ) : (
          filtered.map((room) => {
            const last = room.messages[room.messages.length - 1]
            const unread = roomUnread(room, me)
            const initial = room.name.replace(/^@/, '').slice(0, 2).toUpperCase() || 'W'
            return (
              <button
                key={room.id}
                type="button"
                onClick={() => onOpenRoom(room.id)}
                className="flex w-full cursor-pointer items-center gap-3 rounded-2xl px-2.5 py-2.5 text-left transition hover:bg-willow-surface active:bg-willow-light/50"
              >
                <div
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-[15px] font-bold ${avatarTone(
                    room.name
                  )}`}
                >
                  {initial}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[15px] font-semibold text-willow-ink">
                      {room.name}
                    </span>
                    <span
                      className={`shrink-0 text-[11px] ${
                        unread > 0 ? 'font-semibold text-willow-primary' : 'text-willow-muted'
                      }`}
                    >
                      {last ? formatChatTime(last.time) : ''}
                    </span>
                  </div>

                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <p className="truncate text-[13px] text-willow-muted">
                      {last
                        ? `${last.by === me ? 'Anda: ' : `${last.by}: `}${last.text}`
                        : `${room.kind} · Belum ada pesan`}
                    </p>
                    {unread > 0 && (
                      <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-willow-primary px-1.5 text-[11px] font-bold text-white">
                        {unread}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            )
          })
        )}
      </div>
    </div>
  )
}
