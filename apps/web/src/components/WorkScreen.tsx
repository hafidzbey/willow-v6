import { useState } from 'react'
import {
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Eye,
  FolderOpen,
  Mic,
  Plus,
  Search,
  Sparkles,
  Users,
} from 'lucide-react'
import type { ChatRoom, TaskStage } from '../types'
import { WorkspaceSubScreens, type WorkspaceSubView } from './WorkspaceSubScreens'

interface WorkScreenProps {
  me: string
  rooms: ChatRoom[]
  onOpenRoom: (roomId: string) => void
  onAddTask: () => void
  onOpenDaily: () => void
  onOpenAi: () => void
  onOpenBilling: () => void
}

const STAGES: Array<{
  key: TaskStage
  label: string
  icon: typeof Circle
  badge: string
}> = [
  { key: 'Rencana', label: 'To Do', icon: Circle, badge: 'bg-[#F2F4F3] text-willow-ink' },
  { key: 'Berjalan', label: 'In Progress', icon: Clock, badge: 'bg-[#E8FBEF] text-willow-dark' },
  { key: 'Review', label: 'Review', icon: Eye, badge: 'bg-[#FFF8E1] text-[#B26A00]' },
  { key: 'Selesai', label: 'Done', icon: CheckCircle2, badge: 'bg-[#E0F2F1] text-[#00695C]' },
]

export function WorkScreen({
  me,
  rooms,
  onOpenRoom,
  onAddTask,
  onOpenDaily,
  onOpenAi,
  onOpenBilling,
}: WorkScreenProps) {
  const [subView, setSubView] = useState<WorkspaceSubView>(null)
  const [tab, setTab] = useState<'My Work' | 'Team' | 'Projects'>('My Work')
  const [query, setQuery] = useState('')
  const [showSearch, setShowSearch] = useState(false)

  if (subView) {
    return (
      <WorkspaceSubScreens
        view={subView}
        onBack={() => setSubView(null)}
        onNavigate={(next) => setSubView(next)}
        onOpenBilling={onOpenBilling}
      />
    )
  }

  const allTasks = rooms.flatMap((room) =>
    room.messages
      .filter((m) => m.tag === 'Tugas')
      .map((m) => ({ room, msg: m }))
  )

  const filtered = allTasks.filter(({ msg }) => {
    if (tab === 'My Work' && msg.owner && msg.owner !== me) return false
    if (!query.trim()) return true
    return msg.text.toLowerCase().includes(query.trim().toLowerCase())
  })

  const modules = [
    { icon: Mic, label: 'Rekam Notulen', onClick: () => setSubView('record') },
    { icon: Calendar, label: 'Kalender', onClick: () => setSubView('calendar') },
    { icon: FolderOpen, label: 'Drive & Office', onClick: () => setSubView('drive') },
    { icon: Users, label: 'Team (5/5)', onClick: () => setSubView('team') },
    { icon: Sparkles, label: 'Pencarian Pesan', onClick: onOpenAi },
  ]

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white">
      <header className="flex items-center justify-between px-4 pb-2 pt-3">
        <h1 className="text-[24px] font-extrabold tracking-[-0.03em] text-willow-ink">
          Workspace
        </h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSearch((v) => !v)}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-willow-ink hover:bg-willow-surface"
          >
            <Search className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onAddTask}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-willow-primary text-white shadow-[0_4px_12px_rgba(0,200,83,0.3)]"
          >
            <Plus className="h-5 w-5" strokeWidth={2.5} />
          </button>
        </div>
      </header>

      {showSearch && (
        <div className="px-4 pb-2">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari tugas..."
            className="w-full rounded-full bg-willow-surface px-4 py-2 text-[14px] text-willow-ink outline-none focus:ring-2 focus:ring-willow-primary/30"
          />
        </div>
      )}

      {/* Quick Workspace Modules */}
      <div className="flex gap-2 overflow-x-auto px-4 py-1.5">
        {modules.map((m) => {
          const Icon = m.icon
          return (
            <button
              key={m.label}
              type="button"
              onClick={m.onClick}
              className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-2xl border border-willow-border bg-willow-surface px-3 py-2 text-[12px] font-semibold text-willow-ink hover:border-willow-primary/40 hover:bg-willow-light/50"
            >
              <Icon className="h-3.5 w-3.5 text-willow-primary" />
              <span>{m.label}</span>
            </button>
          )
        })}
      </div>

      <div className="flex items-center justify-between px-4 py-2">
        <div className="flex gap-2">
          {(['My Work', 'Team', 'Projects'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition ${
                tab === t
                  ? 'bg-willow-primary text-white'
                  : 'bg-willow-surface text-willow-muted hover:text-willow-ink'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onOpenDaily}
          className="cursor-pointer text-[12px] font-semibold text-willow-dark hover:underline"
        >
          Rutinitas
        </button>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto px-4 pb-4 pt-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-[13px] font-bold text-willow-ink">Product Sprint</span>
          <span className="text-[12px] font-medium text-willow-muted">
            {filtered.length} tugas
          </span>
        </div>

        {STAGES.map((st) => {
          const Icon = st.icon
          const items = filtered.filter(
            ({ msg }) => (msg.stage || 'Rencana') === st.key
          )
          return (
            <div
              key={st.key}
              className="rounded-2xl border border-willow-border bg-white p-3.5 shadow-[0_2px_10px_rgba(17,27,21,0.03)]"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-lg ${st.badge}`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="text-[14px] font-bold text-willow-ink">{st.label}</span>
                </div>
                <span className="text-[13px] font-bold text-willow-muted">
                  {items.length}
                </span>
              </div>

              {items.length > 0 && (
                <div className="mt-2.5 space-y-1.5 border-t border-willow-border pt-2.5">
                  {items.map(({ room, msg }) => (
                    <button
                      key={msg.id}
                      type="button"
                      onClick={() => onOpenRoom(room.id)}
                      className="flex w-full cursor-pointer items-center justify-between rounded-xl bg-willow-surface px-3 py-2 text-left hover:bg-willow-light/60"
                    >
                      <div className="min-w-0 pr-2">
                        <p className="truncate text-[13.5px] font-semibold text-willow-ink">
                          {msg.text}
                        </p>
                        <p className="text-[11px] text-willow-muted">
                          {room.name} · @{msg.owner || me}
                        </p>
                      </div>
                      {msg.due && (
                        <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-willow-muted">
                          {msg.due}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
