import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  ArrowLeft,
  CheckCheck,
  Columns3,
  FileText,
  MoreVertical,
  Paperclip,
  Phone,
  Pin,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Video,
} from 'lucide-react'
import { formatChatTime } from '../lib/helpers'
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
  onSendFile?: (file: File) => Promise<void>
  onTyping?: (typing: boolean) => void
  onOpenMessageMenu: (msg: ChatMessage) => void
  onStartCall?: (kind: 'voice' | 'video') => void
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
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
  onSendFile,
  onTyping,
  onOpenMessageMenu,
  onStartCall,
}: ChatDetailScreenProps) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [showActions, setShowActions] = useState(false)
  const listRef = useRef<HTMLDivElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const typingTimerRef = useRef<number | null>(null)
  const isTypingRef = useRef(false)

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [room.id, room.messages.length])

  useEffect(() => {
    return () => {
      if (typingTimerRef.current !== null) {
        window.clearTimeout(typingTimerRef.current)
      }
      if (isTypingRef.current) {
        isTypingRef.current = false
        onTyping?.(false)
      }
    }
  }, [room.id, onTyping])

  const handleInputChange = (val: string) => {
    setText(val)
    if (!onTyping) return
    if (val.trim().length > 0) {
      if (!isTypingRef.current) {
        isTypingRef.current = true
        onTyping(true)
      }
      if (typingTimerRef.current !== null) {
        window.clearTimeout(typingTimerRef.current)
      }
      typingTimerRef.current = window.setTimeout(() => {
        isTypingRef.current = false
        onTyping(false)
      }, 4000)
    } else if (isTypingRef.current) {
      isTypingRef.current = false
      onTyping(false)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const clean = text.trim()
    if (!clean || sending) return
    setSending(true)
    setText('')
    if (typingTimerRef.current !== null) {
      window.clearTimeout(typingTimerRef.current)
      typingTimerRef.current = null
    }
    if (isTypingRef.current) {
      isTypingRef.current = false
      onTyping?.(false)
    }
    try {
      await onSendMessage(clean)
    } finally {
      setSending(false)
    }
  }

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !onSendFile || uploading) return
    setUploading(true)
    try {
      await onSendFile(file)
    } finally {
      setUploading(false)
    }
  }

  const pinnedMsgs = room.messages.filter((m) => m.pinned)
  const initial = room.name.replace(/^@/, '').slice(0, 2).toUpperCase() || 'W'
  const typingUsers = room.typingUsers || []

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      {/* Top Bar matching Brand Board Conversation */}
      <header className="flex items-center justify-between border-b border-willow-border bg-white px-2.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-surface"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-willow-light text-[13px] font-bold text-willow-dark">
            {initial}
          </div>

          <div className="min-w-0">
            <h2 className="truncate text-[15px] font-bold text-willow-ink">{room.name}</h2>
            <p className={`truncate text-[11px] ${typingUsers.length > 0 ? 'font-semibold text-willow-primary' : 'text-willow-muted'}`}>
              {typingUsers.length > 0
                ? `${typingUsers.join(', ')} sedang mengetik…`
                : room.users.length > 0
                  ? `${room.users.length} anggota`
                  : room.kind}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => onStartCall?.('voice')}
            title="Panggilan Suara"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-surface"
          >
            <Phone className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            onClick={() => onStartCall?.('video')}
            title="Panggilan Video"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-surface"
          >
            <Video className="h-[19px] w-[19px]" />
          </button>
          <button
            type="button"
            onClick={() => setShowActions((v) => !v)}
            title="Menu Ruang"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-surface"
          >
            <MoreVertical className="h-[18px] w-[18px]" />
          </button>
        </div>
      </header>

      {/* Dropdown quick actions for Workspace / Board / AI */}
      {showActions && (
        <div className="flex flex-wrap items-center gap-2 border-b border-willow-border bg-willow-surface px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => {
              setShowActions(false)
              onOpenBoard()
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12px] font-semibold text-willow-ink border border-willow-border"
          >
            <Columns3 className="h-3.5 w-3.5 text-willow-primary" />
            <span>Board Tugas</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowActions(false)
              onOpenAssistant()
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12px] font-semibold text-willow-ink border border-willow-border"
          >
            <Sparkles className="h-3.5 w-3.5 text-willow-primary" />
            <span>AI Workbuddy</span>
          </button>
          {room.kind !== 'Workspace' && (
            <button
              type="button"
              onClick={() => {
                setShowActions(false)
                onActivateWorkspace()
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-willow-light px-3 py-1.5 text-[12px] font-semibold text-willow-dark"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Aktifkan Workspace</span>
            </button>
          )}
          {room.kind === 'Workspace' && (
            <button
              type="button"
              onClick={() => onToggleConsent(!room.yes.includes(me))}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-willow-light px-3 py-1.5 text-[12px] font-semibold text-willow-dark"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{room.yes.includes(me) ? 'Izin AI: Aktif' : 'Izinkan AI'}</span>
            </button>
          )}
        </div>
      )}

      {/* Pinned banner */}
      {pinnedMsgs.length > 0 && (
        <div className="flex items-center gap-2 border-b border-willow-border bg-willow-light/60 px-3.5 py-2 text-[12px] text-willow-dark">
          <Pin className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate font-medium">
            Disematkan: {pinnedMsgs[pinnedMsgs.length - 1].text}
          </span>
        </div>
      )}

      {/* Messages */}
      <div
        ref={listRef}
        className="flex-1 space-y-2.5 overflow-y-auto bg-white px-3.5 py-4"
      >
        {room.messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <p className="rounded-full bg-willow-surface px-4 py-1.5 text-[12px] font-medium text-willow-muted">
              Belum ada pesan. Mulai obrolan sekarang!
            </p>
          </div>
        ) : (
          room.messages.map((m) => {
            const mine = m.by === me
            return (
              <div
                key={m.id}
                className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
              >
                {!mine && (
                  <span className="mb-1 ml-1 text-[11px] font-semibold text-willow-muted">
                    {m.by}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => onOpenMessageMenu(m)}
                  className={`group relative max-w-[78%] cursor-pointer rounded-[18px] px-3.5 py-2.5 text-left transition active:scale-[0.99] ${
                    mine
                      ? 'rounded-tr-[5px] bg-willow-bubble-out text-willow-ink'
                      : 'rounded-tl-[5px] bg-willow-bubble-in text-willow-ink'
                  }`}
                >
                  {m.tag && (
                    <span className="mb-1 inline-block rounded-full bg-willow-primary/15 px-2 py-0.5 text-[10px] font-bold text-willow-dark">
                      {m.tag} {m.stage ? `· ${m.stage}` : ''}
                    </span>
                  )}

                  {m.media?.isImage && m.media.url ? (
                    <div className="mb-1.5 overflow-hidden rounded-xl">
                      <img
                        src={m.media.url}
                        alt={m.media.name}
                        className="max-h-64 w-full rounded-xl object-cover"
                        loading="lazy"
                      />
                    </div>
                  ) : m.media?.url ? (
                    <a
                      href={m.media.url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="mb-1.5 flex items-center gap-2 rounded-xl border border-willow-border bg-white/80 px-3 py-2 text-[13px] font-semibold text-willow-dark hover:bg-white"
                    >
                      <FileText className="h-4 w-4 shrink-0 text-willow-primary" />
                      <span className="truncate">{m.media.name}</span>
                      {m.media.size > 0 && (
                        <span className="shrink-0 text-[11px] font-normal text-willow-muted">
                          {formatBytes(m.media.size)}
                        </span>
                      )}
                    </a>
                  ) : null}

                  {(!m.media?.url || m.text !== m.media.name) && (
                    <p className="whitespace-pre-wrap break-words text-[14.5px] leading-[1.4]">
                      {m.text}
                    </p>
                  )}

                  <div className="mt-1 flex items-center justify-end gap-1 text-[10.5px] text-willow-muted">
                    <span>{formatChatTime(m.time)}</span>
                    {mine && <CheckCheck className="h-3.5 w-3.5 text-willow-primary" />}
                  </div>
                </button>

                {m.reactions && m.reactions.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1 px-1">
                    {Object.entries(
                      m.reactions.reduce<Record<string, number>>((acc, r) => {
                        acc[r.emoji] = (acc[r.emoji] || 0) + 1
                        return acc
                      }, {})
                    ).map(([emoji, count]) => (
                      <span
                        key={emoji}
                        className="rounded-full border border-willow-border bg-white px-2 py-0.5 text-[11px] shadow-xs"
                      >
                        {emoji} {count > 1 ? count : ''}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>

      {/* Bottom Composer matching Brand Board */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-willow-border bg-white px-3 pb-[max(10px,env(safe-area-inset-bottom))] pt-2.5"
      >
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={(e) => void handleFileChange(e)}
        />

        <button
          type="button"
          onClick={() => onExcludeChange(!excludeFromAi)}
          title={excludeFromAi ? 'Pesan privat (tanpa AI)' : 'Mode normal'}
          className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition ${
            excludeFromAi
              ? 'bg-willow-ink text-white'
              : 'bg-willow-surface text-willow-muted hover:text-willow-ink'
          }`}
        >
          <Plus className="h-5 w-5" />
        </button>

        {onSendFile && (
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            title="Lampirkan foto atau file"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-willow-surface text-willow-muted transition hover:text-willow-ink disabled:opacity-45"
          >
            <Paperclip className="h-[18px] w-[18px]" />
          </button>
        )}

        <input
          value={text}
          onChange={(e) => handleInputChange(e.target.value)}
          placeholder={uploading ? 'Mengunggah lampiran…' : 'Message...'}
          className="flex-1 rounded-full bg-willow-surface px-4 py-2.5 text-[14.5px] text-willow-ink outline-none placeholder:text-willow-muted focus:ring-2 focus:ring-willow-primary/25"
        />

        <button
          type="submit"
          disabled={!text.trim() || sending}
          className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-willow-primary text-white shadow-[0_3px_10px_rgba(0,200,83,0.28)] transition hover:brightness-95 disabled:cursor-default disabled:opacity-45"
        >
          <Send className="h-[18px] w-[18px]" />
        </button>
      </form>
    </div>
  )
}
