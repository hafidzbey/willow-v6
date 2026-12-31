import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ChevronLeft, Columns3, Sparkles } from 'lucide-react'
import { allConsented, formatShortDateTime, roomName } from '../lib/helpers'
import type { ChatMessage, ChatRoom } from '../types'

interface ChatDetailScreenProps {
  me: string
  room: ChatRoom
  excludeFromAi: boolean
  onExcludeChange: (val: boolean) => void
  onBack: () => void
  onOpenBoard: () => void
  onOpenAssistant: () => void
  onActivateWorkspace: () => void
  onToggleConsent: (allow: boolean) => void
  onSendMessage: (text: string) => Promise<void>
  onOpenMessageMenu: (msg: ChatMessage) => void
  onJumpRoom: (roomId: string) => void
}

export function ChatDetailScreen({
  me,
  room,
  excludeFromAi,
  onExcludeChange,
  onBack,
  onOpenBoard,
  onOpenAssistant,
  onActivateWorkspace,
  onToggleConsent,
  onSendMessage,
  onOpenMessageMenu,
  onJumpRoom,
}: ChatDetailScreenProps) {
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const logRef = useRef<HTMLDivElement>(null)

  const isWs = room.kind === 'Workspace'
  const isWillow = room.kind === 'Willow'
  const fullyConsented = allConsented(room)
  const myYes = room.yes.includes(me)

  useEffect(() => {
    const el = logRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [room.id, room.messages.length])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = draft.trim()
    if (!trimmed || sending) return
    setSending(true)
    try {
      await onSendMessage(trimmed)
      setDraft('')
    } finally {
      setSending(false)
    }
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
            {roomName(room, me)}
          </strong>
          <small className="block truncate text-[12px] text-willow-muted">
            {isWs
              ? `${room.users.length} anggota · Izin AI ${room.yes.length}/${room.users.length}`
              : room.kind}
          </small>
        </div>

        {isWs ? (
          <>
            <button
              type="button"
              onClick={onOpenAssistant}
              title="Ask Willow & WorkBuddy"
              aria-label="Ask Willow & WorkBuddy"
              className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-soft hover:text-willow-primary"
            >
              <Sparkles className="h-[19px] w-[19px]" />
            </button>
            <button
              type="button"
              onClick={onOpenBoard}
              title="Board"
              aria-label="Board"
              className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-soft hover:text-willow-primary"
            >
              <Columns3 className="h-[19px] w-[19px]" />
            </button>
          </>
        ) : (
          room.kind === 'Group' &&
          room.users[0] === me && (
            <button
              type="button"
              onClick={onActivateWorkspace}
              className="inline-flex cursor-pointer items-center justify-center rounded-full bg-willow-soft px-3 py-[7px] text-[12px] font-semibold text-willow-soft-text hover:brightness-95"
            >
              Aktifkan
            </button>
          )
        )}
      </header>

      {isWs && (
        <div className="flex shrink-0 items-center justify-between gap-2 bg-willow-soft px-3.5 py-2 text-[12px] text-willow-soft-text">
          <span>
            {fullyConsented
              ? 'Catch Up & Ask Willow aktif'
              : 'Menunggu izin AI semua anggota'}
          </span>
          <button
            type="button"
            onClick={() => onToggleConsent(!myYes)}
            className="cursor-pointer rounded-lg px-2 py-1 text-[12px] font-bold text-willow-primary hover:bg-willow-primary/10"
          >
            {myYes ? 'Cabut izin' : 'Setujui'}
          </button>
        </div>
      )}

      <div ref={logRef} className="flex-1 overflow-y-auto px-3 py-2">
        {room.messages.length > 0 ? (
          room.messages.map((m) => {
            if (isWillow) {
              return (
                <div
                  key={m.id}
                  className="mb-2.5 rounded-2xl border-l-4 border-l-willow-primary bg-white p-3.5 shadow-[0_2px_8px_rgba(17,34,24,0.05)]"
                >
                  <small className="text-[12px] font-bold text-willow-soft-text">
                    Willow · {formatShortDateTime(m.time)}
                  </small>
                  <p className="mb-2.5 mt-1 whitespace-pre-wrap text-[13px] leading-[1.45] text-willow-ink">
                    {m.text}
                  </p>
                  {m.sourceRoom && (
                    <button
                      type="button"
                      onClick={() => onJumpRoom(m.sourceRoom!)}
                      className="inline-flex cursor-pointer items-center justify-center rounded-full bg-willow-soft px-3 py-1.5 text-[12px] font-semibold text-willow-soft-text hover:brightness-95"
                    >
                      Buka ruang
                    </button>
                  )}
                </div>
              )
            }

            const mine = m.by === me
            const reacts = (m.reactions || []).map((x) => x.emoji).join(' ')
            const meta = [
              reacts,
              m.tag ? `${m.tag} · @${m.owner}${m.done ? ' ✓' : ''}` : '',
              isWs && !m.eligible ? 'Di luar AI' : '',
            ]
              .filter(Boolean)
              .join(' · ')

            return (
              <div
                key={m.id}
                className={`mb-2.5 flex max-w-full flex-col ${
                  mine ? 'items-end' : 'items-start'
                }`}
              >
                <span className="mx-1 mb-[3px] text-[11px] text-willow-muted">
                  {m.by}
                  {m.pinned ? ' · 📌' : ''}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenMessageMenu(m)}
                  className={`max-w-[84%] cursor-pointer whitespace-pre-wrap break-words px-3.5 py-2.5 text-left text-[14px] leading-[1.45] shadow-[0_1px_4px_rgba(17,34,24,0.06)] ${
                    mine
                      ? 'rounded-[18px_18px_4px_18px] bg-willow-primary text-white'
                      : 'rounded-[18px_18px_18px_4px] bg-white text-willow-ink'
                  }`}
                >
                  {m.text}
                </button>
                {meta && (
                  <span className="mx-1 mt-[3px] text-[11px] text-willow-muted">{meta}</span>
                )}
              </div>
            )
          })
        ) : (
          <div className="px-4 py-9 text-center text-[14px] text-willow-muted">
            Kirim pesan pertama Anda.
          </div>
        )}
      </div>

      {!isWillow && !room.personalPlan && (
        <form
          onSubmit={handleSubmit}
          className="shrink-0 border-t border-willow-outline bg-white px-3 pb-2.5 pt-2"
        >
          <div className="flex items-center gap-2">
            <input
              className="w-full rounded-[14px] border border-[#d5e2da] bg-white px-3.5 py-2.5 text-[15px] text-willow-ink outline-none focus:border-willow-primary focus:shadow-[0_0_0_3px_rgba(7,135,68,0.12)]"
              placeholder="Tulis pesan…"
              maxLength={2000}
              autoComplete="off"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              className="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full bg-willow-primary px-4 py-[11px] text-[14px] font-semibold text-white transition-[filter] hover:brightness-95 disabled:cursor-default disabled:opacity-55"
            >
              Kirim
            </button>
          </div>
          {fullyConsented && (
            <label className="mt-1.5 flex items-center gap-1.5 text-[12px] text-willow-muted">
              <input
                type="checkbox"
                checked={excludeFromAi}
                onChange={(e) => onExcludeChange(e.target.checked)}
                className="accent-willow-primary"
              />
              Kecualikan dari AI
            </label>
          )}
        </form>
      )}
    </>
  )
}
