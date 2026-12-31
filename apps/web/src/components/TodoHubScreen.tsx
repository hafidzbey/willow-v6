import { ChevronLeft, Plus } from 'lucide-react'
import type { ChatRoom, TodoFilter } from '../types'

interface TodoHubScreenProps {
  me: string
  rooms: ChatRoom[]
  filter: TodoFilter
  onFilterChange: (filter: TodoFilter) => void
  onBack: () => void
  onOpenDaily: () => void
  onOpenWorkspace: (roomId: string) => void
  onAddPrivateTask: () => void
}

const TABS: { key: TodoFilter; label: string }[] = [
  { key: 'mine', label: 'Tugas saya' },
  { key: 'sent', label: 'Delegasi' },
  { key: 'waiting', label: 'Menunggu' },
  { key: 'approve', label: 'Persetujuan' },
  { key: 'done', label: 'Selesai' },
]

export function TodoHubScreen({
  me,
  rooms,
  filter,
  onFilterChange,
  onBack,
  onOpenDaily,
  onOpenWorkspace,
  onAddPrivateTask,
}: TodoHubScreenProps) {
  const all = rooms
    .filter((r) => r.kind === 'Workspace')
    .flatMap((r) =>
      r.messages.filter((m) => m.tag === 'Tugas').map((m) => ({ r, m }))
    )

  const list = all.filter(({ m }) => {
    if (filter === 'done') {
      return (
        !!m.done &&
        (m.owner === me || m.assignedBy === me || m.reviewer === me)
      )
    }
    if (m.done) return false
    if (filter === 'mine') return m.owner === me
    if (filter === 'sent') return m.assignedBy === me && m.owner !== me
    if (filter === 'waiting') {
      return !!m.waiting && (m.owner === me || m.assignedBy === me)
    }
    return m.reviewer === me && m.stage === 'Review'
  })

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
            To-do Hub
          </strong>
          <small className="block truncate text-[12px] text-willow-muted">
            Lintas ruang kerja
          </small>
        </div>
        <button
          type="button"
          onClick={onOpenDaily}
          className="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full bg-willow-soft px-3 py-[7px] text-[12px] font-semibold text-willow-soft-text hover:brightness-95"
        >
          Rutinitas
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-3.5 py-3">
        <div className="flex gap-1.5 overflow-x-auto pb-1.5">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => onFilterChange(t.key)}
              className={`cursor-pointer whitespace-nowrap rounded-full border px-3 py-[7px] text-[12px] font-semibold ${
                filter === t.key
                  ? 'border-[#b7e2c7] bg-willow-soft text-willow-soft-text'
                  : 'border-transparent bg-[#f1f4f2] text-willow-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="mt-2">
          {list.length > 0 ? (
            list.map(({ r, m }) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onOpenWorkspace(r.id)}
                className="mb-2.5 block w-full cursor-pointer rounded-[14px] bg-white p-[13px] text-left shadow-[0_2px_6px_rgba(17,34,24,0.04)] transition-colors hover:bg-willow-soft/40"
              >
                <strong className="text-[14px] font-semibold text-willow-ink">
                  {m.text}
                </strong>
                <small className="mt-1 block text-[12px] text-willow-muted">
                  {r.name} · @{m.owner} · {m.stage || (m.done ? 'Selesai' : 'Rencana')} ·{' '}
                  {m.due || 'Tanpa tenggat'}
                </small>
              </button>
            ))
          ) : (
            <div className="px-4 py-9 text-center text-[14px] text-willow-muted">
              Belum ada tugas di bagian ini.
            </div>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={onAddPrivateTask}
        title="Tugas pribadi"
        aria-label="Tugas pribadi"
        className="absolute bottom-5 right-[18px] flex h-[54px] w-[54px] cursor-pointer items-center justify-center rounded-[18px] bg-willow-primary text-white shadow-[0_10px_24px_rgba(7,135,68,0.35)] transition-[filter] hover:brightness-105"
      >
        <Plus className="h-6 w-6" />
      </button>
    </>
  )
}
