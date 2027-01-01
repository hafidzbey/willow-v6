import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Globe2, Search } from 'lucide-react'
import { EMOJI_CHOICES, todayWita } from '../lib/helpers'
import { searchUsers, type DirectoryUser } from '../lib/willowApiAdapter'
import type { ChatMessage, DailyPrefs, RoomKind, TaskPriority } from '../types'

interface SheetBackdropProps {
  onClose: () => void
  children: ReactNode
}

function SheetBackdrop({ onClose, children }: SheetBackdropProps) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-[#111B15]/45 backdrop-blur-[2px] md:items-center md:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="grid max-h-[85dvh] w-full max-w-md gap-2.5 overflow-y-auto rounded-t-[24px] bg-white px-5 pb-6 pt-5 shadow-2xl md:rounded-3xl">
        <div className="mx-auto mb-1 h-1 w-[38px] rounded-full bg-[#d5dbe0] md:hidden" />
        {children}
      </div>
    </div>
  )
}

interface MessageSheetProps {
  me: string
  message: ChatMessage
  isWorkspace: boolean
  onClose: () => void
  onReact: (emoji: string, add: boolean) => void
  onPin: (pin: boolean) => void
  onMarkTask: () => void
  onMarkDecision: () => void
  onExclude: () => void
}

export function MessageSheet({
  me,
  message,
  isWorkspace,
  onClose,
  onReact,
  onPin,
  onMarkTask,
  onMarkDecision,
  onExclude,
}: MessageSheetProps) {
  return (
    <SheetBackdrop onClose={onClose}>
      <h3 className="m-0 text-[17px] font-bold text-willow-ink">Aksi pesan</h3>
      <small className="text-[12px] text-willow-muted">{message.text.slice(0, 140)}</small>
      <div className="flex gap-2">
        {EMOJI_CHOICES.map((emoji) => {
          const hasReacted = !!message.reactions?.some(
            (x) => x.by === me && x.emoji === emoji
          )
          return (
            <button
              key={emoji}
              type="button"
              onClick={() => onReact(emoji, !hasReacted)}
              className={`flex-1 cursor-pointer rounded-xl p-2.5 text-[18px] transition-colors ${
                hasReacted ? 'bg-willow-soft' : 'bg-[#f3f7f4] hover:bg-willow-soft/70'
              }`}
            >
              {emoji}
            </button>
          )
        })}
      </div>
      <button
        type="button"
        onClick={() => onPin(!message.pinned)}
        className="w-full cursor-pointer rounded-xl bg-[#f5f8f6] px-3.5 py-3 text-left text-[14px] font-semibold text-willow-ink hover:bg-willow-soft hover:text-willow-soft-text"
      >
        {message.pinned ? 'Lepas sematan' : 'Sematkan'}
      </button>
      {isWorkspace && (
        <>
          <button
            type="button"
            onClick={onMarkTask}
            className="w-full cursor-pointer rounded-xl bg-[#f5f8f6] px-3.5 py-3 text-left text-[14px] font-semibold text-willow-ink hover:bg-willow-soft hover:text-willow-soft-text"
          >
            Jadikan tugas (@{me})
          </button>
          <button
            type="button"
            onClick={onMarkDecision}
            className="w-full cursor-pointer rounded-xl bg-[#f5f8f6] px-3.5 py-3 text-left text-[14px] font-semibold text-willow-ink hover:bg-willow-soft hover:text-willow-soft-text"
          >
            Catat keputusan
          </button>
        </>
      )}
      {message.eligible && (
        <button
          type="button"
          onClick={onExclude}
          className="w-full cursor-pointer rounded-xl bg-[#f5f8f6] px-3.5 py-3 text-left text-[14px] font-semibold text-willow-ink hover:bg-willow-soft hover:text-willow-soft-text"
        >
          Keluarkan permanen dari Catch Up
        </button>
      )}
    </SheetBackdrop>
  )
}

interface NewChatSheetProps {
  onClose: () => void
  onSubmit: (kind: RoomKind, name: string, members: string) => Promise<void>
}

export function NewChatSheet({ onClose, onSubmit }: NewChatSheetProps) {
  const [kind, setKind] = useState<RoomKind>('Group')
  const [name, setName] = useState('')
  const [members, setMembers] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [directoryUsers, setDirectoryUsers] = useState<DirectoryUser[]>([])
  const [searching, setSearching] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    const q = searchTerm.trim()
    if (!q) {
      setDirectoryUsers([])
      setSearching(false)
      return
    }
    let active = true
    setSearching(true)
    const timer = window.setTimeout(() => {
      searchUsers(q)
        .then((users) => {
          if (active) setDirectoryUsers(users)
        })
        .catch(() => {
          if (active) setDirectoryUsers([])
        })
        .finally(() => {
          if (active) setSearching(false)
        })
    }, 300)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [searchTerm])

  const appendMember = (userId: string) => {
    const current = members
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (!current.includes(userId)) {
      setMembers([...current, userId].join(','))
    }
    setSearchTerm('')
    setDirectoryUsers([])
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!members.trim() || submitting) return
    setSubmitting(true)
    try {
      await onSubmit(kind, name, members)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <SheetBackdrop onClose={onClose}>
      <h3 className="m-0 text-[17px] font-bold text-willow-ink">Percakapan baru</h3>
      <form onSubmit={handleSubmit} className="grid gap-2.5">
        <select
          className="w-full rounded-[14px] border border-[#d5e2da] bg-white px-3.5 py-3 text-[15px] text-willow-ink outline-none focus:border-willow-primary"
          value={kind}
          onChange={(e) => setKind(e.target.value as RoomKind)}
        >
          <option value="Group">Group</option>
          <option value="Personal">Personal</option>
          <option value="Private Room">Private Room</option>
        </select>

        <div className="rounded-[14px] border border-[#d5e2da] bg-willow-surface/60 p-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-willow-muted" />
            <input
              className="w-full rounded-full border border-willow-border bg-white py-2 pl-9 pr-3 text-[13.5px] text-willow-ink outline-none focus:border-willow-primary"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari nama atau @username pengguna Willow"
            />
          </div>
          {searching && (
            <p className="px-2 pt-2 text-[11.5px] text-willow-muted">Mencari direktori pengguna…</p>
          )}
          {!searching && directoryUsers.length > 0 && (
            <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
              {directoryUsers.map((u) => (
                <button
                  key={u.userId}
                  type="button"
                  onClick={() => appendMember(u.username || u.userId)}
                  className="flex w-full cursor-pointer items-center justify-between rounded-xl bg-white px-3 py-2 text-left text-[12.5px] hover:bg-willow-light"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-willow-ink">
                      {u.displayName || u.username || u.userId}
                    </p>
                    <p className="truncate font-mono text-[11px] text-willow-muted">
                      {u.username ? `@${u.username}` : u.userId.slice(0, 8)}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-willow-light px-2 py-0.5 text-[10.5px] font-bold text-willow-dark">
                    Tambah
                  </span>
                </button>
              ))}
            </div>
          )}
          <p className="mt-1.5 flex items-center gap-1 px-1 text-[11px] text-willow-muted">
            <Globe2 className="h-3 w-3 text-willow-primary" />
            <span>Cari pengguna Willow berdasarkan nama atau username</span>
          </p>
        </div>

        <input
          className="w-full rounded-[14px] border border-[#d5e2da] bg-white px-3.5 py-3 text-[15px] text-willow-ink outline-none focus:border-willow-primary"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nama grup atau ruang (opsional utk Personal)"
        />
        <input
          className="w-full rounded-[14px] border border-[#d5e2da] bg-white px-3.5 py-3 text-[15px] text-willow-ink outline-none focus:border-willow-primary"
          value={members}
          onChange={(e) => setMembers(e.target.value)}
          placeholder="Username atau ID pengguna (mis: rio, anna)"
          required
        />
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex w-full cursor-pointer items-center justify-center rounded-full bg-willow-primary px-4 py-[11px] text-[14px] font-semibold text-white hover:brightness-95 disabled:opacity-55"
        >
          Buat chat
        </button>
      </form>
    </SheetBackdrop>
  )
}

interface NewTaskSheetProps {
  isPrivate: boolean
  onClose: () => void
  onSubmit: (title: string, due: string, priority: TaskPriority) => Promise<void>
}

export function NewTaskSheet({ isPrivate, onClose, onSubmit }: NewTaskSheetProps) {
  const [title, setTitle] = useState('')
  const [due, setDue] = useState(todayWita())
  const [priority, setPriority] = useState<TaskPriority>('Biasa')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim() || submitting) return
    setSubmitting(true)
    try {
      await onSubmit(title.trim(), due, priority)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <SheetBackdrop onClose={onClose}>
      <h3 className="m-0 text-[17px] font-bold text-willow-ink">
        {isPrivate ? 'Tugas pribadi baru' : 'Buat tugas baru'}
      </h3>
      <form onSubmit={handleSubmit} className="grid gap-2.5">
        <input
          className="w-full rounded-[14px] border border-[#d5e2da] bg-white px-3.5 py-3 text-[15px] text-willow-ink outline-none focus:border-willow-primary"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Judul tugas"
          required
          maxLength={500}
        />
        <input
          type="date"
          className="w-full rounded-[14px] border border-[#d5e2da] bg-white px-3.5 py-3 text-[15px] text-willow-ink outline-none focus:border-willow-primary"
          value={due}
          onChange={(e) => setDue(e.target.value)}
        />
        <select
          className="w-full rounded-[14px] border border-[#d5e2da] bg-white px-3.5 py-3 text-[15px] text-willow-ink outline-none focus:border-willow-primary"
          value={priority}
          onChange={(e) => setPriority(e.target.value as TaskPriority)}
        >
          <option value="Biasa">Biasa</option>
          <option value="Tinggi">Tinggi</option>
          <option value="Rendah">Rendah</option>
        </select>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex w-full cursor-pointer items-center justify-center rounded-full bg-willow-primary px-4 py-[11px] text-[14px] font-semibold text-white hover:brightness-95 disabled:opacity-55"
        >
          Simpan tugas
        </button>
      </form>
    </SheetBackdrop>
  )
}

interface DailySheetProps {
  initialPrefs: DailyPrefs
  onClose: () => void
  onSave: (prefs: DailyPrefs) => Promise<void>
}

export function DailySheet({ initialPrefs, onClose, onSave }: DailySheetProps) {
  const [enabled, setEnabled] = useState(initialPrefs.enabled)
  const [escalate, setEscalate] = useState(initialPrefs.escalate)
  const [start, setStart] = useState(initialPrefs.start || '21:00')
  const [end, setEnd] = useState(initialPrefs.end || '07:00')
  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    setSaving(true)
    try {
      await onSave({ enabled, escalate, start, end })
    } finally {
      setSaving(false)
    }
  }

  return (
    <SheetBackdrop onClose={onClose}>
      <h3 className="m-0 text-[17px] font-bold text-willow-ink">Rutinitas harian · WITA</h3>
      <label className="flex items-center gap-2 text-[14px] text-willow-ink">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          className="accent-willow-primary"
        />
        Prioritas pagi (08.00) &amp; laporan (17.00)
      </label>
      <label className="flex items-center gap-2 text-[14px] text-willow-ink">
        <input
          type="checkbox"
          checked={escalate}
          onChange={(e) => setEscalate(e.target.checked)}
          className="accent-willow-primary"
        />
        Eskalasi jika belum diterima / terlambat
      </label>
      <div className="flex gap-2">
        <input
          type="time"
          className="w-full rounded-[14px] border border-[#d5e2da] bg-white px-3.5 py-3 text-[15px] text-willow-ink outline-none focus:border-willow-primary"
          value={start}
          onChange={(e) => setStart(e.target.value)}
        />
        <input
          type="time"
          className="w-full rounded-[14px] border border-[#d5e2da] bg-white px-3.5 py-3 text-[15px] text-willow-ink outline-none focus:border-willow-primary"
          value={end}
          onChange={(e) => setEnd(e.target.value)}
        />
      </div>
      <button
        type="button"
        disabled={saving}
        onClick={() => void handleSave()}
        className="inline-flex w-full cursor-pointer items-center justify-center rounded-full bg-willow-primary px-4 py-[11px] text-[14px] font-semibold text-white hover:brightness-95 disabled:opacity-55"
      >
        Simpan pengaturan
      </button>
    </SheetBackdrop>
  )
}
