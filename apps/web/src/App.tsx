import { useCallback, useEffect, useRef, useState } from 'react'
import { AuthScreen } from './components/AuthScreen'
import { ChatsScreen } from './components/ChatsScreen'
import { ChatDetailScreen } from './components/ChatDetailScreen'
import { BoardScreen } from './components/BoardScreen'
import { TodoHubScreen } from './components/TodoHubScreen'
import { AssistantScreen } from './components/AssistantScreen'
import {
  DailySheet,
  MessageSheet,
  NewChatSheet,
  NewTaskSheet,
} from './components/Sheets'
import { apiCall, setUnauthorizedHandler } from './lib/api'
import { createUuid, todayWita } from './lib/helpers'
import type {
  AssistantResult,
  ChatRoom,
  DailyPrefs,
  ModalState,
  RoomKind,
  Screen,
  TaskPriority,
  TaskProposal,
  TaskStage,
  TodoFilter,
} from './types'

function sortRooms(list: ChatRoom[]): ChatRoom[] {
  return [...list].sort((a, b) => {
    const tA = a.messages[a.messages.length - 1]?.time || 0
    const tB = b.messages[b.messages.length - 1]?.time || 0
    return tB - tA
  })
}

export default function App() {
  const [expanded, setExpanded] = useState(false)
  const [screen, setScreen] = useState<Screen>('loading')
  const [me, setMe] = useState<string | null>(null)
  const [rooms, setRooms] = useState<ChatRoom[]>([])
  const [roomId, setRoomId] = useState<string | null>(null)
  const [activeRoom, setActiveRoom] = useState<ChatRoom | null>(null)

  const [search, setSearch] = useState('')
  const [todoFilter, setTodoFilter] = useState<TodoFilter>('mine')
  const [boardTodayOnly, setBoardTodayOnly] = useState(false)
  const [excludeFromAi, setExcludeFromAi] = useState(false)

  const [askResult, setAskResult] = useState<AssistantResult | null>(null)
  const [proposals, setProposals] = useState<TaskProposal[]>([])
  const [loadingProposals, setLoadingProposals] = useState(false)

  const [modal, setModal] = useState<ModalState | null>(null)
  const [snack, setSnack] = useState('')
  const snackTimerRef = useRef<number | null>(null)

  const meRef = useRef<string | null>(null)
  const roomIdRef = useRef<string | null>(null)
  const screenRef = useRef<Screen>('loading')

  meRef.current = me
  roomIdRef.current = roomId
  screenRef.current = screen

  const toast = useCallback((msg: string) => {
    setSnack(msg)
    if (snackTimerRef.current !== null) window.clearTimeout(snackTimerRef.current)
    snackTimerRef.current = window.setTimeout(() => setSnack(''), 3200)
  }, [])

  const resetToAuth = useCallback(() => {
    setMe(null)
    setRoomId(null)
    setActiveRoom(null)
    setModal(null)
    setScreen('auth')
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(resetToAuth)
    return () => setUnauthorizedHandler(null)
  }, [resetToAuth])

  const syncRooms = useCallback(
    async (silent = false) => {
      const actor = meRef.current
      if (!actor) return
      try {
        const list = await apiCall<ChatRoom[]>('list', {}, actor)
        const sorted = sortRooms(list || [])
        setRooms(sorted)
        const currentRoomId = roomIdRef.current
        if (currentRoomId) {
          const found = sorted.find((r) => r.id === currentRoomId)
          if (found) setActiveRoom(found)
        }
      } catch (err: any) {
        if (!silent) toast(err?.message || 'Gagal menyinkronkan')
      }
    },
    [toast]
  )

  const enterApp = useCallback(
    async (username: string) => {
      meRef.current = username
      setMe(username)
      setScreen('chats')
      await syncRooms(false)
    },
    [syncRooms]
  )

  useEffect(() => {
    let cancelled = false
    apiCall<string | null>('me')
      .then((user) => {
        if (cancelled) return
        if (user) {
          void enterApp(user)
        } else {
          setScreen('auth')
        }
      })
      .catch(() => {
        if (!cancelled) setScreen('auth')
      })
    return () => {
      cancelled = true
    }
  }, [enterApp])

  useEffect(() => {
    if (!me) return
    const id = window.setInterval(() => {
      if (!meRef.current || document.hidden) return
      const active = document.activeElement
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) return
      if (screenRef.current === 'assistant') return
      void syncRooms(true)
    }, 3000)
    return () => window.clearInterval(id)
  }, [me, syncRooms])

  const openRoom = useCallback(
    async (id: string) => {
      setRoomId(id)
      roomIdRef.current = id
      setScreen('chat')
      try {
        const opened = await apiCall<ChatRoom>('open', { id }, meRef.current)
        setActiveRoom(opened)
        void syncRooms(true)
      } catch (err: any) {
        toast(err?.message || 'Gagal membuka ruang')
      }
    },
    [syncRooms, toast]
  )

  const refreshActiveRoom = useCallback(async (id: string) => {
    const opened = await apiCall<ChatRoom>('open', { id }, meRef.current)
    setActiveRoom(opened)
    void syncRooms(true)
  }, [syncRooms])

  const handleAuthenticate = async (
    op: 'login' | 'register',
    username: string,
    password: string,
    homeserver?: string
  ) => {
    const user = await apiCall<string>(op, { name: username, pass: password, homeserver })
    await enterApp(user)
  }

  const handleLogout = async () => {
    await apiCall('logout', {}, me).catch(() => {})
    resetToAuth()
  }

  const handleOpenAssistant = async () => {
    if (!roomId) return
    setScreen('assistant')
    setAskResult(null)
    setProposals([])
    setLoadingProposals(true)
    try {
      const list = await apiCall<TaskProposal[]>(
        'buddyPlan',
        { id: roomId, offset: new Date().getTimezoneOffset() },
        me
      )
      setProposals(list || [])
    } catch (err: any) {
      toast(err?.message || 'Asisten belum tersedia')
    } finally {
      setLoadingProposals(false)
    }
  }

  const handleAsk = async (q: string) => {
    if (!roomId) return
    try {
      const res = await apiCall<AssistantResult>(
        'ask',
        { id: roomId, q, offset: new Date().getTimezoneOffset() },
        me
      )
      setAskResult(res)
    } catch (err: any) {
      toast(err?.message || 'Gagal bertanya')
    }
  }

  const handleConfirmProposal = async (p: TaskProposal) => {
    if (!roomId || !me) return
    try {
      await apiCall(
        'buddyApply',
        {
          id: roomId,
          items: [{ mid: p.id, owner: p.owner || me, due: p.due || '' }],
        },
        me
      )
      await refreshActiveRoom(roomId)
      toast('Ditambahkan ke Board')
      const next = await apiCall<TaskProposal[]>(
        'buddyPlan',
        { id: roomId, offset: new Date().getTimezoneOffset() },
        me
      )
      setProposals(next || [])
    } catch (err: any) {
      toast(err?.message || 'Gagal menambahkan tugas')
    }
  }

  const handleSendMessage = async (text: string) => {
    if (!activeRoom || !me) return
    try {
      await apiCall(
        'send',
        {
          id: activeRoom.id,
          key: createUuid(),
          text,
          private: excludeFromAi,
          sender: me,
        },
        me
      )
      await refreshActiveRoom(activeRoom.id)
    } catch (err: any) {
      toast(err?.message || 'Gagal mengirim pesan')
      throw err
    }
  }

  const handleActivateWorkspace = async () => {
    if (!activeRoom) return
    try {
      await apiCall('workspace', { id: activeRoom.id }, me)
      await openRoom(activeRoom.id)
      toast('Workspace aktif')
    } catch (err: any) {
      toast(err?.message || 'Gagal mengaktifkan Workspace')
    }
  }

  const handleToggleConsent = async (allow: boolean) => {
    if (!activeRoom) return
    try {
      await apiCall('consent', { id: activeRoom.id, allow }, me)
      await openRoom(activeRoom.id)
    } catch (err: any) {
      toast(err?.message || 'Gagal mengubah izin')
    }
  }

  const handleMoveTask = async (mid: string, stage: TaskStage) => {
    if (!activeRoom) return
    try {
      await apiCall('move', { id: activeRoom.id, mid, stage }, me)
      await refreshActiveRoom(activeRoom.id)
    } catch (err: any) {
      toast(err?.message || 'Gagal memindahkan tugas')
    }
  }

  const handleReviewTask = async (
    mid: string,
    accept: boolean,
    reviewToken: string
  ) => {
    if (!activeRoom) return
    try {
      await apiCall('review', { id: activeRoom.id, mid, accept, reviewToken }, me)
      await refreshActiveRoom(activeRoom.id)
      toast(accept ? 'Tugas disetujui' : 'Dikembalikan ke PIC')
    } catch (err: any) {
      toast(err?.message || 'Gagal memproses persetujuan')
    }
  }

  const handleToggleStep = async (mid: string, text: string, checked: boolean) => {
    if (!activeRoom) return
    try {
      await apiCall('step', { id: activeRoom.id, mid, text, checked }, me)
      await refreshActiveRoom(activeRoom.id)
    } catch (err: any) {
      toast(err?.message || 'Gagal memperbarui langkah')
    }
  }

  const handleCreateChat = async (kind: RoomKind, name: string, members: string) => {
    try {
      const id = await apiCall<string>('create', { kind, name, members }, me)
      setModal(null)
      await openRoom(id)
    } catch (err: any) {
      toast(err?.message || 'Gagal membuat percakapan')
    }
  }

  const handleCreateTask = async (
    targetRoomId: string,
    title: string,
    due: string,
    priority: TaskPriority
  ) => {
    if (!me) return
    try {
      await apiCall(
        'newTask',
        {
          id: targetRoomId,
          key: createUuid(),
          title,
          owner: me,
          due,
          clock: '17:00',
          lead: 60,
          priority,
          steps: [],
        },
        me
      )
      setModal(null)
      if (targetRoomId !== 'private') {
        await refreshActiveRoom(targetRoomId)
      } else {
        await syncRooms(false)
      }
      toast('Tugas disimpan')
    } catch (err: any) {
      toast(err?.message || 'Gagal menyimpan tugas')
    }
  }

  const handleSaveDaily = async (prefs: DailyPrefs) => {
    try {
      await apiCall('dailyPrefs', { ...prefs }, me)
      setModal(null)
      await syncRooms(false)
      toast('Pengaturan harian disimpan')
    } catch (err: any) {
      toast(err?.message || 'Gagal menyimpan pengaturan')
    }
  }

  const defaultDailyPrefs: DailyPrefs = rooms.find((r) => r.kind === 'Willow')?.daily || {
    enabled: true,
    escalate: true,
    start: '21:00',
    end: '07:00',
  }

  return (
    <div className="flex h-dvh w-full items-center justify-center overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="fixed right-4 top-3.5 z-40 hidden cursor-pointer rounded-full border border-[#172b22]/12 bg-white/92 px-3 py-2 text-[12px] font-semibold leading-none text-willow-ink min-[520px]:inline-block"
      >
        {expanded ? 'Bingkai HP' : 'Perluas layar'}
      </button>

      <div
        className={`relative flex h-dvh w-full max-w-[430px] max-h-[900px] flex-col overflow-hidden bg-willow-bg shadow-[0_28px_80px_rgba(23,43,34,0.16),0_0_0_1px_rgba(23,43,34,0.06)] ${
          expanded
            ? 'min-[520px]:h-[94dvh] min-[520px]:max-w-[980px] min-[520px]:rounded-[22px] min-[520px]:border min-[520px]:border-willow-outline'
            : 'min-[520px]:h-[min(92dvh,860px)] min-[520px]:rounded-[34px] min-[520px]:border-[8px] min-[520px]:border-[#16241d]'
        }`}
      >
        {screen === 'loading' && (
          <div className="flex flex-1 items-center justify-center px-4 py-9 text-center text-[14px] text-willow-muted">
            Memuat Willow…
          </div>
        )}

        {screen === 'auth' && <AuthScreen onAuthenticate={handleAuthenticate} />}

        {screen === 'chats' && me && (
          <ChatsScreen
            me={me}
            rooms={rooms}
            search={search}
            onSearchChange={setSearch}
            onOpenRoom={(id) => void openRoom(id)}
            onOpenTodo={() => setScreen('todo')}
            onSync={() => void syncRooms(false).then(() => toast('Tersinkron'))}
            onLogout={() => void handleLogout()}
            onNewChat={() => setModal({ type: 'newChat' })}
          />
        )}

        {screen === 'chat' && me && activeRoom && (
          <ChatDetailScreen
            me={me}
            room={activeRoom}
            excludeFromAi={excludeFromAi}
            onExcludeChange={setExcludeFromAi}
            onBack={() => setScreen('chats')}
            onOpenBoard={() => setScreen('board')}
            onOpenAssistant={() => void handleOpenAssistant()}
            onActivateWorkspace={() => void handleActivateWorkspace()}
            onToggleConsent={(allow) => void handleToggleConsent(allow)}
            onSendMessage={handleSendMessage}
            onOpenMessageMenu={(msg) => setModal({ type: 'message', message: msg })}
            onJumpRoom={(id) => void openRoom(id)}
          />
        )}

        {screen === 'board' && me && activeRoom && (
          <BoardScreen
            me={me}
            room={activeRoom}
            todayOnly={boardTodayOnly}
            onToggleToday={setBoardTodayOnly}
            onBack={() => setScreen('chat')}
            onAddTask={() => setModal({ type: 'newTask', roomId: activeRoom.id })}
            onMoveTask={(mid, stage) => void handleMoveTask(mid, stage)}
            onReviewTask={(mid, accept, tok) => void handleReviewTask(mid, accept, tok)}
            onToggleStep={(mid, text, checked) => void handleToggleStep(mid, text, checked)}
          />
        )}

        {screen === 'todo' && me && (
          <TodoHubScreen
            me={me}
            rooms={rooms}
            filter={todoFilter}
            onFilterChange={setTodoFilter}
            onBack={() => setScreen('chats')}
            onOpenDaily={() => setModal({ type: 'daily' })}
            onOpenWorkspace={(id) => void openRoom(id)}
            onAddPrivateTask={() => setModal({ type: 'newTask', roomId: 'private' })}
          />
        )}

        {screen === 'assistant' && me && activeRoom && (
          <AssistantScreen
            me={me}
            room={activeRoom}
            askResult={askResult}
            proposals={proposals}
            loadingProposals={loadingProposals}
            onBack={() => setScreen('chat')}
            onAsk={handleAsk}
            onConfirmProposal={handleConfirmProposal}
          />
        )}

        {modal?.type === 'message' && modal.message && activeRoom && me && (
          <MessageSheet
            me={me}
            message={modal.message}
            isWorkspace={activeRoom.kind === 'Workspace'}
            onClose={() => setModal(null)}
            onReact={(emoji, add) => {
              const msg = modal.message!
              setModal(null)
              void apiCall(
                'react',
                { id: activeRoom.id, mid: msg.id, emoji, add },
                me
              )
                .then(() => refreshActiveRoom(activeRoom.id))
                .catch((e) => toast(e?.message || 'Gagal bereaksi'))
            }}
            onPin={(pin) => {
              const msg = modal.message!
              setModal(null)
              void apiCall('pin', { id: activeRoom.id, mid: msg.id, pin }, me)
                .then(() => refreshActiveRoom(activeRoom.id))
                .catch((e) => toast(e?.message || 'Gagal menyematkan'))
            }}
            onMarkTask={() => {
              const msg = modal.message!
              setModal(null)
              void apiCall(
                'mark',
                {
                  id: activeRoom.id,
                  mid: msg.id,
                  tag: 'Tugas',
                  owner: me,
                  due: todayWita(),
                  priority: 'Biasa',
                },
                me
              )
                .then(async () => {
                  toast('Dijadikan tugas')
                  await refreshActiveRoom(activeRoom.id)
                })
                .catch((e) => toast(e?.message || 'Gagal menjadikan tugas'))
            }}
            onMarkDecision={() => {
              const msg = modal.message!
              setModal(null)
              void apiCall(
                'mark',
                {
                  id: activeRoom.id,
                  mid: msg.id,
                  tag: 'Keputusan',
                  owner: me,
                  due: '',
                },
                me
              )
                .then(async () => {
                  toast('Keputusan dicatat')
                  await refreshActiveRoom(activeRoom.id)
                })
                .catch((e) => toast(e?.message || 'Gagal mencatat keputusan'))
            }}
            onExclude={() => {
              const msg = modal.message!
              setModal(null)
              void apiCall('exclude', { id: activeRoom.id, mid: msg.id }, me)
                .then(() => refreshActiveRoom(activeRoom.id))
                .catch((e) => toast(e?.message || 'Gagal mengecualikan pesan'))
            }}
          />
        )}

        {modal?.type === 'newChat' && (
          <NewChatSheet onClose={() => setModal(null)} onSubmit={handleCreateChat} />
        )}

        {modal?.type === 'newTask' && modal.roomId && (
          <NewTaskSheet
            isPrivate={modal.roomId === 'private'}
            onClose={() => setModal(null)}
            onSubmit={(title, due, priority) =>
              handleCreateTask(modal.roomId!, title, due, priority)
            }
          />
        )}

        {modal?.type === 'daily' && (
          <DailySheet
            initialPrefs={defaultDailyPrefs}
            onClose={() => setModal(null)}
            onSave={handleSaveDaily}
          />
        )}

        {snack && (
          <div className="absolute bottom-[78px] left-4 right-4 z-50 rounded-xl bg-willow-ink px-3.5 py-2.5 text-center text-[13px] text-white shadow-[0_8px_20px_rgba(0,0,0,0.22)]">
            {snack}
          </div>
        )}
      </div>
    </div>
  )
}
