import { CheckSquare, LogOut, Plus, RefreshCw } from 'lucide-react'
import { roomName, unreadCount } from '../lib/helpers'
import type { ChatRoom } from '../types'

interface ChatsScreenProps {
  me: string
  rooms: ChatRoom[]
  search: string
  onSearchChange: (q: string) => void
  onOpenRoom: (roomId: string) => void
  onOpenTodo: () => void
  onSync: () => void
  onLogout: () => void
  onNewChat: () => void
}

export function ChatsScreen({
  me,
  rooms,
  search,
  onSearchChange,
  onOpenRoom,
  onOpenTodo,
  onSync,
  onLogout,
  onNewChat,
}: ChatsScreenProps) {
  const q = search.trim().toLowerCase()
  const visible = rooms
    .filter((r) => !r.personalPlan)
    .filter((r) => {
      if (!q) return true
      return (
        roomName(r, me).toLowerCase().includes(q) ||
        r.messages.some((m) => m.text.toLowerCase().includes(q))
      )
    })

  return (
    <>
      <header className="flex min-h-[60px] shrink-0 items-center gap-2 border-b border-willow-outline bg-willow-surface px-3.5 py-3">
        <div className="min-w-0 flex-1">
          <strong className="block truncate text-[18px] font-bold tracking-[-0.3px] text-willow-ink">
            willow
          </strong>
          <small className="block truncate text-[12px] text-willow-muted">@{me}</small>
        </div>
        <button
          type="button"
          onClick={onOpenTodo}
          title="To-do Hub"
          aria-label="To-do Hub"
          className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-soft hover:text-willow-primary"
        >
          <CheckSquare className="h-[20px] w-[20px]" />
        </button>
        <button
          type="button"
          onClick={onSync}
          title="Sinkronkan"
          aria-label="Sinkronkan"
          className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-soft hover:text-willow-primary"
        >
          <RefreshCw className="h-[19px] w-[19px]" />
        </button>
        <button
          type="button"
          onClick={onLogout}
          title="Keluar"
          aria-label="Keluar"
          className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-soft hover:text-willow-primary"
        >
          <LogOut className="h-[19px] w-[19px]" />
        </button>
      </header>

      <div className="bg-willow-bg px-3.5 pb-1 pt-2.5">
        <input
          className="w-full rounded-[14px] border border-[#d5e2da] bg-white px-3.5 py-2.5 text-[15px] text-willow-ink outline-none focus:border-willow-primary focus:shadow-[0_0_0_3px_rgba(7,135,68,0.12)]"
          placeholder="Cari chat atau pesan"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
        />
      </div>

      <div className="flex-1 overflow-y-auto px-3.5 py-3">
        {visible.length > 0 ? (
          visible.map((r) => {
            const title = roomName(r, me)
            const unread = unreadCount(r, me)
            const lastMsg = r.messages[r.messages.length - 1]
            const preview = lastMsg?.text?.split('\n')[0] || r.kind
            const official = r.kind === 'Willow'
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => onOpenRoom(r.id)}
                className="flex w-full cursor-pointer items-center gap-3 border-b border-willow-outline bg-transparent px-1.5 py-3 text-left transition-colors hover:rounded-xl hover:bg-willow-soft/45"
              >
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[16px] font-bold ${
                    official
                      ? 'bg-willow-primary text-white'
                      : 'bg-willow-soft text-willow-soft-text'
                  }`}
                >
                  {(title[0] || 'W').toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <strong className="block truncate text-[15px] font-semibold text-willow-ink">
                    {title}
                  </strong>
                  <small className="mt-0.5 block truncate text-[13px] text-willow-muted">
                    {preview}
                  </small>
                </div>
                {unread > 0 && (
                  <span className="inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-willow-primary px-1.5 text-[11px] font-bold text-white">
                    {unread}
                  </span>
                )}
              </button>
            )
          })
        ) : (
          <div className="px-4 py-9 text-center text-[14px] text-willow-muted">
            Belum ada percakapan yang cocok.
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onNewChat}
        title="Chat baru"
        aria-label="Chat baru"
        className="absolute bottom-5 right-[18px] flex h-[54px] w-[54px] cursor-pointer items-center justify-center rounded-[18px] bg-willow-primary text-white shadow-[0_10px_24px_rgba(7,135,68,0.35)] transition-[filter] hover:brightness-105"
      >
        <Plus className="h-6 w-6" />
      </button>
    </>
  )
}
