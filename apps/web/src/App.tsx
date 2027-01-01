import { useCallback, useEffect, useRef, useState } from 'react'
import { Briefcase, Compass, MessageCircle, Phone, User } from 'lucide-react'
import { AuthScreen, type ProfileMeta } from './components/AuthScreen'
import { QrApproveModal } from './components/QrApproveModal'
import { ChatsScreen } from './components/ChatsScreen'
import { ChatDetailScreen } from './components/ChatDetailScreen'
import { ExploreScreen } from './components/ExploreScreen'
import { WorkScreen } from './components/WorkScreen'
import { AiWorkbuddyScreen } from './components/AiWorkbuddyScreen'
import { CallsScreen } from './components/CallsScreen'
import { MeScreen } from './components/MeScreen'
import { BottomNav, type MainTab } from './components/BottomNav'
import { BoardScreen } from './components/BoardScreen'
import { AssistantScreen } from './components/AssistantScreen'
import { StreamCallOverlay } from './components/StreamCallOverlay'
import {
  DailySheet,
  MessageSheet,
  NewChatSheet,
  NewTaskSheet,
} from './components/Sheets'
import { apiCall, setUnauthorizedHandler } from './lib/api'
import {
  saveWillowProfileMeta,
  sendMatrixTyping,
  subscribeRooms,
  uploadAndSendFile,
} from './lib/matrixAdapter'
import {
  identifyWillowUser,
  resetWillowAnalytics,
  trackWillowEvent,
} from './lib/posthog'
import { validateQrInput } from './lib/qrValidation'
import { createUuid, roomUnread, todayWita } from './lib/helpers'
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
} from './types'

function sortRooms(list: ChatRoom[]): ChatRoom[] {
  return [...list].sort((a, b) => {
    const tA = a.messages[a.messages.length - 1]?.time || 0
    const tB = b.messages[b.messages.length - 1]?.time || 0
    return tB - tA
  })
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('loading')
  const [sidebarTab, setSidebarTab] = useState<MainTab>('chats')
  const [me, setMe] = useState<string | null>(null)
  const [rooms, setRooms] = useState<ChatRoom[]>([])
  const [roomId, setRoomId] = useState<string | null>(null)
  const [activeRoom, setActiveRoom] = useState<ChatRoom | null>(null)

  const [search, setSearch] = useState('')
  const [boardTodayOnly, setBoardTodayOnly] = useState(false)
  const [excludeFromAi, setExcludeFromAi] = useState(false)
  const [activeCall, setActiveCall] = useState<{ id: string; name: string; kind: 'voice' | 'video' } | null>(null)

  const [askResult, setAskResult] = useState<AssistantResult | null>(null)
  const [proposals, setProposals] = useState<TaskProposal[]>([])
  const [loadingProposals, setLoadingProposals] = useState(false)

  const [modal, setModal] = useState<ModalState | null>(null)
  const [pendingQrCode, setPendingQrCode] = useState<string | null>(() => {
    try {
      const fromUrl = new URLSearchParams(window.location.search).get('qr_login')
      if (fromUrl?.trim()) {
        window.history.replaceState({}, '', window.location.pathname)
        const checked = validateQrInput(fromUrl)
        if (checked.ok) {
          sessionStorage.setItem('willow_pending_qr', checked.codeOrId)
          return checked.codeOrId
        }
        return null
      }
      const saved = sessionStorage.getItem('willow_pending_qr')
      if (saved) {
        const checked = validateQrInput(saved)
        if (checked.ok) return checked.codeOrId
        sessionStorage.removeItem('willow_pending_qr')
      }
      return null
    } catch {
      return null
    }
  })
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
    setActiveCall(null)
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
      setSidebarTab('chats')
      setScreen('chats')
      identifyWillowUser(username)
      await syncRooms(false)
    },
    [syncRooms]
  )

  useEffect(() => {
    let cancelled = false
    apiCall<string | null>('me')
      .then((user) => {
        if (cancelled) return
        if (user) void enterApp(user)
        else setScreen('auth')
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
    const unsubscribe = subscribeRooms((list) => {
      const sorted = sortRooms(list || [])
      setRooms(sorted)
      const currentRoomId = roomIdRef.current
      if (currentRoomId) {
        const found = sorted.find((r) => r.id === currentRoomId)
        if (found) setActiveRoom(found)
      }
    })
    return () => {
      unsubscribe()
    }
  }, [me])

  const openRoom = useCallback(
    async (id: string) => {
      setRoomId(id)
      roomIdRef.current = id
      setActiveCall(null)
      setSidebarTab('chats')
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

  const refreshActiveRoom = useCallback(
    async (id: string) => {
      const opened = await apiCall<ChatRoom>('open', { id }, meRef.current)
      setActiveRoom(opened)
      void syncRooms(true)
    },
    [syncRooms]
  )

  const handleAuthenticate = async (
    op: 'login' | 'register',
    username: string,
    password: string,
    homeserver?: string,
    profileMeta?: ProfileMeta
  ) => {
    const user = await apiCall<string>(op, { name: username, pass: password, homeserver })
    if (op === 'register' && profileMeta) {
      await saveWillowProfileMeta(profileMeta)
    }
    trackWillowEvent(op === 'register' ? 'auth_register' : 'auth_login', {
      method: 'matrix_password',
    })
    await enterApp(user)
  }

  const handleAuthenticateToken = async (token: string, homeserver?: string) => {
    const user = await apiCall<string>('loginWithToken', { token, homeserver })
    trackWillowEvent('auth_qr_login', { method: 'matrix_qr' })
    await enterApp(user)
  }

  const clearPendingQr = useCallback(() => {
    setPendingQrCode(null)
    try {
      sessionStorage.removeItem('willow_pending_qr')
    } catch {
      // Ignore storage error
    }
  }, [])

  const handleLogout = async () => {
    trackWillowEvent('auth_logout')
    resetWillowAnalytics()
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
      trackWillowEvent('chat_room_created', { kind })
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

  const unreadTotal = me
    ? rooms.reduce((sum, r) => sum + roomUnread(r, me), 0)
    : 0

  if (screen === 'loading') {
    return (
      <div className="flex h-dvh w-full flex-col items-center justify-center gap-3 bg-white">
        <img src="/logo.svg" alt="willow" className="h-14 w-14 rounded-2xl" />
        <span className="text-[13px] font-medium text-willow-muted">Memuat willow…</span>
      </div>
    )
  }

  if (screen === 'auth' || !me) {
    return (
      <div className="flex h-dvh w-full justify-center bg-[#F4F7F5]">
        <div className="flex h-dvh w-full max-w-[480px] flex-col overflow-hidden bg-white md:my-auto md:h-[min(90dvh,760px)] md:rounded-3xl md:border md:border-willow-border md:shadow-xl">
          <AuthScreen
            pendingQrCode={pendingQrCode}
            onAuthenticate={handleAuthenticate}
            onAuthenticateToken={handleAuthenticateToken}
          />
        </div>
      </div>
    )
  }

  const navigateTab = (next: MainTab) => {
    setSidebarTab(next)
    setActiveCall(null)
    setScreen(next)
    trackWillowEvent('nav_tab_changed', { tab: next })
    if (next !== 'chats') {
      setActiveRoom(null)
      setRoomId(null)
    }
  }

  const navItems: Array<{
    id: MainTab
    label: string
    icon: typeof MessageCircle
    badge?: number
  }> = [
    { id: 'chats', label: 'Obrolan', icon: MessageCircle, badge: unreadTotal },
    { id: 'explore', label: 'Jelajah', icon: Compass },
    { id: 'calls', label: 'Panggilan', icon: Phone },
    { id: 'work', label: 'Ruang', icon: Briefcase },
    { id: 'me', label: 'Saya', icon: User },
  ]

  const isWideTab = sidebarTab === 'explore' || sidebarTab === 'work' || sidebarTab === 'me'

  const sidebarContent = (
    <>
      {sidebarTab === 'chats' && (
        <ChatsScreen
          me={me}
          rooms={rooms}
          search={search}
          onSearchChange={setSearch}
          onOpenRoom={(id) => void openRoom(id)}
          onSync={() => void syncRooms(false).then(() => toast('Tersinkron'))}
          onNewChat={() => setModal({ type: 'newChat' })}
          onOpenAi={() => setScreen('ai')}
        />
      )}
      {sidebarTab === 'explore' && (
        <ExploreScreen me={me} onToast={toast} />
      )}
      {sidebarTab === 'calls' && (
        <CallsScreen
          me={me}
          rooms={rooms}
          activeCall={null}
          onStartCall={(id, name, kind) => {
            trackWillowEvent('call_started', { kind })
            setActiveCall({ id, name, kind })
            setScreen('calls')
          }}
          onEndCall={() => setActiveCall(null)}
        />
      )}
      {sidebarTab === 'work' && (
        <WorkScreen
          me={me}
          rooms={rooms}
          onOpenRoom={(id) => void openRoom(id)}
          onAddTask={() =>
            setModal({ type: 'newTask', roomId: rooms[0]?.id || 'private' })
          }
          onOpenDaily={() => setModal({ type: 'daily' })}
          onOpenAi={() => setScreen('ai')}
          onOpenBilling={() => navigateTab('me')}
        />
      )}
      {sidebarTab === 'me' && (
        <MeScreen
          me={me}
          onOpenWork={() => navigateTab('work')}
          onOpenAi={() => setScreen('ai')}
          onLogout={() => void handleLogout()}
        />
      )}
    </>
  )

  const showMobileDetail =
    screen === 'chat' ||
    screen === 'board' ||
    screen === 'assistant' ||
    screen === 'ai' ||
    Boolean(activeCall)

  const showSplitPane = !isWideTab || showMobileDetail

  return (
    <div className="relative flex h-dvh w-full overflow-hidden bg-white">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden w-[72px] shrink-0 flex-col items-center justify-between border-r border-willow-border bg-willow-surface py-4 md:flex">
        <div className="flex flex-col items-center gap-5">
          <img
            src="/logo.svg"
            alt="willow"
            className="h-10 w-10 rounded-xl shadow-[0_4px_12px_rgba(0,200,83,0.22)]"
          />
          <div className="flex flex-col gap-1.5">
            {navItems.map((item) => {
              const Icon = item.icon
              const active = sidebarTab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  onClick={() => navigateTab(item.id)}
                  className={`relative flex w-14 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-2xl py-2 transition ${
                    active
                      ? 'bg-willow-primary text-white shadow-[0_4px_12px_rgba(0,200,83,0.28)]'
                      : 'text-willow-muted hover:bg-white hover:text-willow-ink'
                  }`}
                >
                  <Icon className="h-[19px] w-[19px]" />
                  <span className="text-[9.5px] font-semibold leading-none">{item.label}</span>
                  {item.badge && item.badge > 0 ? (
                    <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-willow-dark px-1 text-[9.5px] font-bold text-white">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() => navigateTab('me')}
          title={`@${me}`}
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-willow-light text-[13px] font-bold text-willow-dark"
        >
          {me.slice(0, 2).toUpperCase()}
        </button>
      </aside>

      {/* Left Sidebar Pane (Full width on desktop for Jelajah/Ruang/Saya, 360px split-pane for Obrolan/Panggilan) */}
      <div
        className={`${
          showMobileDetail ? 'hidden md:flex' : 'flex'
        } h-dvh w-full flex-col overflow-hidden bg-white ${
          showSplitPane
            ? 'shrink-0 border-r border-willow-border md:w-[360px]'
            : 'flex-1'
        }`}
      >
        <div
          className={`flex flex-1 flex-col overflow-hidden ${
            !showSplitPane ? 'md:mx-auto md:w-full md:max-w-[920px]' : ''
          }`}
        >
          {sidebarContent}
        </div>

        {/* Mobile Bottom Nav */}
        <div className="md:hidden">
          <BottomNav
            active={sidebarTab}
            unreadTotal={unreadTotal}
            onNavigate={navigateTab}
          />
        </div>
      </div>

      {/* Right Main Stage */}
      {showSplitPane && (
        <main
          className={`${
            showMobileDetail ? 'flex' : 'hidden md:flex'
          } h-dvh flex-1 flex-col overflow-hidden bg-white`}
        >
          {activeCall ? (
            <StreamCallOverlay
              me={me}
              callId={activeCall.id}
              callName={activeCall.name}
              kind={activeCall.kind}
              onEnd={() => setActiveCall(null)}
            />
          ) : screen === 'ai' ? (
            <AiWorkbuddyScreen
              rooms={rooms}
              onOpenRoom={(id) => void openRoom(id)}
            />
          ) : screen === 'board' && activeRoom ? (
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
          ) : screen === 'assistant' && activeRoom ? (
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
          ) : activeRoom ? (
            <ChatDetailScreen
              me={me}
              room={activeRoom}
              excludeFromAi={excludeFromAi}
              onExcludeChange={setExcludeFromAi}
              onBack={() => {
                setActiveRoom(null)
                setRoomId(null)
                setScreen('chats')
              }}
              onOpenBoard={() => setScreen('board')}
              onOpenAssistant={() => void handleOpenAssistant()}
              onActivateWorkspace={() => void handleActivateWorkspace()}
              onToggleConsent={(allow) => void handleToggleConsent(allow)}
              onSendMessage={handleSendMessage}
              onSendFile={async (file) => {
                try {
                  await uploadAndSendFile(activeRoom.id, file)
                  toast('Lampiran terkirim')
                } catch (err: any) {
                  toast(err?.message || 'Gagal mengunggah file')
                  throw err
                }
              }}
              onTyping={(isTyping) => void sendMatrixTyping(activeRoom.id, isTyping)}
              onOpenMessageMenu={(msg) => setModal({ type: 'message', message: msg })}
              onStartCall={(kind) => {
                trackWillowEvent('call_started', { kind })
                setActiveCall({ id: activeRoom.id, name: activeRoom.name, kind })
              }}
            />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center bg-willow-surface/50 px-8 text-center">
              <img
                src="/logo.svg"
                alt="willow"
                className="mb-4 h-16 w-16 rounded-2xl shadow-[0_10px_28px_rgba(0,200,83,0.2)]"
              />
              <h2 className="text-[24px] font-extrabold tracking-[-0.03em] text-willow-ink">
                Willow Web
              </h2>
              <p className="mt-1.5 max-w-sm text-[14px] text-willow-muted">
                Pilih percakapan di sebelah kiri atau mulai obrolan baru. Terhubung real-time ke Matrix v1.20 & Stream Video.
              </p>
              <button
                type="button"
                onClick={() => setModal({ type: 'newChat' })}
                className="mt-5 cursor-pointer rounded-full bg-willow-primary px-6 py-2.5 text-[14px] font-semibold text-white shadow-[0_6px_18px_rgba(0,200,83,0.28)]"
              >
                Mulai Obrolan Baru
              </button>
            </div>
          )}
        </main>
      )}

      {/* Modals */}
      {modal?.type === 'message' && modal.message && activeRoom && (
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

      {pendingQrCode && (
        <QrApproveModal
          codeOrId={pendingQrCode}
          me={me}
          onClose={clearPendingQr}
          onApproved={() => toast('Perangkat baru berhasil ditautkan!')}
        />
      )}

      {snack && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-willow-ink px-5 py-2.5 text-[13px] font-medium text-white shadow-lg">
          {snack}
        </div>
      )}
    </div>
  )
}
