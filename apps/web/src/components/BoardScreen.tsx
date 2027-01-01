import { ChevronLeft } from 'lucide-react'
import { getNextStage, roomName, STAGES, todayWita } from '../lib/helpers'
import type { ChatMessage, ChatRoom, TaskStage } from '../types'

interface BoardScreenProps {
  me: string
  room: ChatRoom
  todayOnly: boolean
  onToggleToday: (todayOnly: boolean) => void
  onBack: () => void
  onAddTask: () => void
  onMoveTask: (mid: string, stage: TaskStage) => void
  onReviewTask: (mid: string, accept: boolean, reviewToken: string) => void
  onToggleStep: (mid: string, text: string, checked: boolean) => void
}

const LANE_BORDER: Record<TaskStage, string> = {
  Rencana: 'border-t-willow-todo',
  Berjalan: 'border-t-willow-progress',
  Review: 'border-t-willow-review',
  Selesai: 'border-t-willow-done',
}

const LANE_BADGE: Record<TaskStage, string> = {
  Rencana: 'bg-willow-todo-bg text-willow-todo',
  Berjalan: 'bg-willow-progress-bg text-willow-progress',
  Review: 'bg-willow-review-bg text-willow-review',
  Selesai: 'bg-willow-done-bg text-willow-done',
}

export function BoardScreen({
  me,
  room,
  todayOnly,
  onToggleToday,
  onBack,
  onAddTask,
  onMoveTask,
  onReviewTask,
  onToggleStep,
}: BoardScreenProps) {
  const today = todayWita()
  const tasks = room.messages
    .filter((m) => m.tag === 'Tugas')
    .filter(
      (m) => !todayOnly || (m.owner === me && !m.done && (!m.due || m.due <= today))
    )
  const doneCount = tasks.filter((t) => t.done).length
  const pct = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0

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
            Board · {roomName(room, me)}
          </strong>
          <small className="block truncate text-[12px] text-willow-muted">
            {doneCount} dari {tasks.length} tugas selesai
          </small>
        </div>
        <button
          type="button"
          onClick={onAddTask}
          className="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full bg-willow-soft px-3 py-[7px] text-[12px] font-semibold text-willow-soft-text hover:brightness-95"
        >
          + Tugas
        </button>
      </header>

      <div className="flex flex-1 flex-col overflow-y-auto px-3.5 py-3">
        <div className="flex gap-1.5 overflow-x-auto pb-1.5">
          <button
            type="button"
            onClick={() => onToggleToday(false)}
            className={`cursor-pointer whitespace-nowrap rounded-full border px-3 py-[7px] text-[12px] font-semibold ${
              !todayOnly
                ? 'border-[#b7e2c7] bg-willow-soft text-willow-soft-text'
                : 'border-transparent bg-[#f1f4f2] text-willow-ink'
            }`}
          >
            Semua
          </button>
          <button
            type="button"
            onClick={() => onToggleToday(true)}
            className={`cursor-pointer whitespace-nowrap rounded-full border px-3 py-[7px] text-[12px] font-semibold ${
              todayOnly
                ? 'border-[#b7e2c7] bg-willow-soft text-willow-soft-text'
                : 'border-transparent bg-[#f1f4f2] text-willow-ink'
            }`}
          >
            Hari saya
          </button>
        </div>

        <div className="mb-3 mt-1.5 h-1.5 w-full shrink-0 overflow-hidden rounded-full bg-[#dfece4]">
          <div
            className="h-full bg-willow-primary transition-[width] duration-200"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="flex flex-1 snap-x snap-proximity gap-2.5 overflow-x-auto pb-3.5">
          {STAGES.map((stage) => {
            const items = tasks.filter(
              (t) => (t.stage || (t.done ? 'Selesai' : 'Rencana')) === stage
            )
            return (
              <div
                key={stage}
                className={`flex min-w-[248px] flex-1 snap-start flex-col gap-2 rounded-2xl border-t-4 bg-white p-3 shadow-[0_2px_8px_rgba(13,31,21,0.05)] ${LANE_BORDER[stage]}`}
              >
                <div className="flex items-center justify-between text-[13px] font-bold text-willow-ink">
                  <span>{stage}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${LANE_BADGE[stage]}`}>
                    {items.length}
                  </span>
                </div>

                {items.length > 0 ? (
                  items.map((t: ChatMessage) => {
                    const next = getNextStage(t)
                    const canApprove = stage === 'Review' && t.reviewer === me && !!t.reviewToken
                    const canEditSteps =
                      !t.done &&
                      stage !== 'Review' &&
                      (t.owner === me || room.users[0] === me)
                    return (
                      <div
                        key={t.id}
                        className="grid gap-1.5 rounded-xl bg-willow-bg p-2.5"
                      >
                        <small className="text-[11px] text-willow-muted">
                          {t.priority || 'Biasa'} · {t.due || 'Tanpa tenggat'}
                        </small>
                        <strong className="text-[13px] leading-[1.35] text-willow-ink">
                          {t.text}
                        </strong>
                        <small className="text-[11px] text-willow-muted">
                          @{t.owner}
                          {t.reviewer ? ` · Pemeriksa @${t.reviewer}` : ''}
                        </small>

                        {t.steps && t.steps.length > 0 && (
                          <div className="mt-0.5 grid gap-1 border-t border-willow-outline/70 pt-1.5">
                            {t.steps.map((s) => (
                              <label
                                key={s.text}
                                className="flex items-center gap-1.5 text-[11px] text-willow-ink"
                              >
                                <input
                                  type="checkbox"
                                  checked={s.done}
                                  disabled={!canEditSteps}
                                  onChange={(e) =>
                                    onToggleStep(t.id, s.text, e.target.checked)
                                  }
                                  className="accent-willow-primary"
                                />
                                <span className={s.done ? 'line-through opacity-70' : ''}>
                                  {s.text}
                                </span>
                              </label>
                            ))}
                          </div>
                        )}

                        <div className="mt-0.5 flex flex-wrap gap-1.5">
                          {canApprove ? (
                            <>
                              <button
                                type="button"
                                onClick={() => onReviewTask(t.id, true, t.reviewToken!)}
                                className="cursor-pointer rounded-full bg-willow-soft px-2.5 py-1 text-[11px] font-bold text-willow-soft-text hover:brightness-95"
                              >
                                Setujui
                              </button>
                              <button
                                type="button"
                                onClick={() => onReviewTask(t.id, false, t.reviewToken!)}
                                className="cursor-pointer rounded-full bg-willow-soft px-2.5 py-1 text-[11px] font-bold text-willow-soft-text hover:brightness-95"
                              >
                                Kembalikan
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onMoveTask(t.id, next)}
                              className="cursor-pointer rounded-full bg-willow-soft px-2.5 py-1 text-[11px] font-bold text-willow-soft-text hover:brightness-95"
                            >
                              → {next}
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })
                ) : (
                  <small className="text-[12px] text-willow-muted">Kosong</small>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </>
  )
}
