import {
  ClientEvent,
  createClient,
  EventType,
  MsgType,
  Preset,
  RoomEvent,
  RoomMemberEvent,
  SyncState,
  type MatrixClient,
  type MatrixEvent,
  type Room,
  type RoomMember,
} from 'matrix-js-sdk'
import {
  MATRIX_HOMESERVER_URL,
  WILLOW_MATRIX_EVENTS,
} from './matrixConfig'
import { createUuid, todayWita } from './helpers'
import type {
  AssistantResult,
  ChatMessage,
  ChatRoom,
  DailyPrefs,
  MatrixDeviceInfo,
  RoomKind,
  TaskPriority,
  TaskProposal,
  TaskStage,
} from '../types'

interface MatrixSession {
  homeserverUrl: string
  accessToken: string
  userId: string
  deviceId?: string
}

const SESSION_KEY = 'willow_v6_matrix_session'
const HOMESERVER_KEY = 'willow_v6_homeserver'

let matrixClient: MatrixClient | null = null
let activeSession: MatrixSession | null = null
let clientStarted = false
let initialSyncPromise: Promise<void> | null = null
let emitTimer: number | null = null

const listeners = new Set<(rooms: ChatRoom[]) => void>()

let cachedDailyPrefs: DailyPrefs = {
  enabled: true,
  escalate: true,
  start: '21:00',
  end: '07:00',
}

export function getSavedHomeserver(): string {
  return localStorage.getItem(HOMESERVER_KEY) || MATRIX_HOMESERVER_URL
}

export function setSavedHomeserver(url: string) {
  const clean = url.trim().replace(/\/+$/, '')
  if (clean) localStorage.setItem(HOMESERVER_KEY, clean)
}

function getSession(): MatrixSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as MatrixSession
    if (!parsed.accessToken || !parsed.userId || !parsed.homeserverUrl) return null
    return parsed
  } catch {
    return null
  }
}

function saveSession(session: MatrixSession | null) {
  if (!session) {
    localStorage.removeItem(SESSION_KEY)
    activeSession = null
  } else {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    setSavedHomeserver(session.homeserverUrl)
    activeSession = session
  }
}

function normalizeMatrixUsername(input: string, homeserverUrl: string): string {
  const trimmed = input.trim()
  if (trimmed.startsWith('@')) return trimmed
  try {
    const host = new URL(homeserverUrl).hostname
    return `@${trimmed}:${host}`
  } catch {
    return trimmed
  }
}

function shortUser(userId: string): string {
  if (!userId.startsWith('@')) return userId
  return userId.slice(1).split(':')[0] || userId
}

function scheduleEmit() {
  if (emitTimer !== null) return
  emitTimer = window.setTimeout(() => {
    emitTimer = null
    if (!matrixClient) return
    const list = getAllRoomsFromSdk()
    for (const listener of listeners) {
      try {
        listener(list)
      } catch {
        // Ignore listener errors so other subscribers still receive updates
      }
    }
  }, 40)
}

function stopAndClearClient() {
  if (emitTimer !== null) {
    window.clearTimeout(emitTimer)
    emitTimer = null
  }
  if (matrixClient) {
    try {
      matrixClient.removeAllListeners()
      matrixClient.stopClient()
    } catch {
      // Ignore cleanup errors
    }
    matrixClient = null
  }
  clientStarted = false
  initialSyncPromise = null
}

function attachClientListeners(client: MatrixClient) {
  client.on(ClientEvent.Sync, (state: SyncState) => {
    if (
      state === SyncState.Prepared ||
      state === SyncState.Syncing ||
      state === SyncState.Catchup
    ) {
      // Read daily prefs from account data if present
      const prefsEv = client.getAccountData(WILLOW_MATRIX_EVENTS.DAILY_PREFS as any)
      const content = prefsEv?.getContent()
      if (content && typeof content === 'object' && 'enabled' in content) {
        cachedDailyPrefs = {
          enabled: Boolean(content.enabled),
          escalate: Boolean(content.escalate),
          start: String(content.start || '21:00'),
          end: String(content.end || '07:00'),
        }
      }
      scheduleEmit()
    }
  })

  client.on(RoomEvent.Timeline, () => {
    scheduleEmit()
  })

  client.on(RoomEvent.Receipt, () => {
    scheduleEmit()
  })

  client.on(RoomEvent.Name, () => {
    scheduleEmit()
  })

  client.on(RoomMemberEvent.Typing, () => {
    scheduleEmit()
  })

  client.on(
    RoomMemberEvent.Membership,
    (_event: MatrixEvent, member: RoomMember) => {
      const myUserId = client.getUserId()
      if (
        myUserId &&
        member.userId === myUserId &&
        member.membership === 'invite'
      ) {
        void client
          .joinRoom(member.roomId)
          .then(() => scheduleEmit())
          .catch(() => {})
      } else {
        scheduleEmit()
      }
    }
  )
}

function ensureClient(session: MatrixSession): MatrixClient {
  if (
    matrixClient &&
    activeSession &&
    activeSession.accessToken === session.accessToken &&
    activeSession.userId === session.userId &&
    activeSession.homeserverUrl === session.homeserverUrl
  ) {
    return matrixClient
  }

  stopAndClearClient()
  activeSession = session

  const client = createClient({
    baseUrl: session.homeserverUrl,
    accessToken: session.accessToken,
    userId: session.userId,
    deviceId: session.deviceId,
    timelineSupport: true,
  })
  attachClientListeners(client)
  matrixClient = client
  return client
}

async function ensureClientStarted(session: MatrixSession): Promise<MatrixClient> {
  const client = ensureClient(session)
  if (!clientStarted) {
    clientStarted = true
    initialSyncPromise = new Promise<void>((resolve) => {
      let settled = false
      const done = () => {
        if (settled) return
        settled = true
        window.clearTimeout(timer)
        client.off(ClientEvent.Sync, onSync)
        resolve()
      }
      const onSync = (state: SyncState) => {
        if (state === SyncState.Prepared || state === SyncState.Syncing) {
          done()
        }
      }
      const timer = window.setTimeout(done, 12000)
      client.on(ClientEvent.Sync, onSync)
      void client.startClient({ initialSyncLimit: 40 })
    })
  }
  if (initialSyncPromise) {
    await initialSyncPromise
  }
  return client
}

function resolveMediaUrl(client: MatrixClient, mxcUrl?: string): string | undefined {
  if (!mxcUrl || !mxcUrl.startsWith('mxc://')) return undefined
  const httpUrl = client.mxcUrlToHttp(mxcUrl)
  return httpUrl || undefined
}

function buildRoomFromSdk(room: Room, client: MatrixClient): ChatRoom {
  const myUserId = client.getUserId() || activeSession?.userId || ''
  const myShort = shortUser(myUserId)

  const joinedMembers = room.getJoinedMembers()
  const users = joinedMembers.map((m) => shortUser(m.userId))

  const typingUsers = room
    .getMembers()
    .filter((m) => m.typing && m.userId !== myUserId)
    .map((m) => shortUser(m.userId))

  let kind: RoomKind = 'Group'
  const kindEvent = room.currentState.getStateEvents(
    WILLOW_MATRIX_EVENTS.ROOM_KIND as any,
    ''
  )
  const kindVal = kindEvent?.getContent()?.kind
  if (kindVal) {
    kind = kindVal as RoomKind
  } else if (users.length <= 2) {
    kind = 'Personal'
  }

  let name = room.name || 'Obrolan'
  if ((!room.name || room.name === 'Empty room' || room.name === 'Obrolan') && users.length <= 2) {
    const other = users.find((u) => u !== myShort)
    if (other) name = `@${other}`
  }

  const yesSet = new Set<string>()
  const privacyEvent = room.currentState.getStateEvents(
    WILLOW_MATRIX_EVENTS.PRIVACY_MODE as any,
    ''
  )
  const privacyContent = privacyEvent?.getContent()
  const isAiWorkspace = privacyContent?.mode === 'AI_WORKSPACE'
  if (isAiWorkspace) {
    kind = 'Workspace'
    if (Array.isArray(privacyContent.consented)) {
      for (const u of privacyContent.consented) yesSet.add(String(u))
    }
  }

  const pinnedEvent = room.currentState.getStateEvents(
    EventType.RoomPinnedEvents,
    ''
  )
  const pinnedList = pinnedEvent?.getContent()?.pinned
  const pinnedIds = new Set<string>(Array.isArray(pinnedList) ? pinnedList : [])

  const taskStateMap = new Map<string, Record<string, any>>()
  const taskEvents = room.currentState.getStateEvents(
    WILLOW_MATRIX_EVENTS.TASK as any
  )
  if (Array.isArray(taskEvents)) {
    for (const ev of taskEvents) {
      const stateKey = ev.getStateKey()
      if (stateKey) {
        taskStateMap.set(stateKey, ev.getContent() || {})
      }
    }
  }

  const timelineEvents = room.getLiveTimeline().getEvents()
  const msgMap = new Map<string, ChatMessage>()

  for (const ev of timelineEvents) {
    const evType = ev.getType()
    const eventId = ev.getId()
    const content = ev.getContent() || {}

    if (evType === EventType.RoomMessage && eventId) {
      const msgtype = content.msgtype
      const isImage = msgtype === MsgType.Image
      const isFile = msgtype === MsgType.File || msgtype === MsgType.Audio || msgtype === MsgType.Video
      const mxcUrl = typeof content.url === 'string' ? content.url : undefined
      const mediaUrl = resolveMediaUrl(client, mxcUrl)
      const info = content.info || {}
      const body = String(content.body || '')
      const taskMeta = taskStateMap.get(eventId)
      const senderShort = shortUser(ev.getSender() || '')

      msgMap.set(eventId, {
        id: eventId,
        by: senderShort,
        text: body,
        time: ev.getTs() || Date.now(),
        pinned: pinnedIds.has(eventId),
        eligible: Boolean(
          isAiWorkspace &&
            !content['id.willow.exclude_ai'] &&
            (yesSet.size === 0 || yesSet.has(senderShort))
        ),
        reactions: msgMap.get(eventId)?.reactions || [],
        ...((isImage || isFile) && mediaUrl
          ? {
              media: {
                name: body || (isImage ? 'Gambar' : 'Lampiran'),
                size: Number(info.size || 0),
                url: mediaUrl,
                mimeType: typeof info.mimetype === 'string' ? info.mimetype : undefined,
                isImage,
              },
            }
          : {}),
        ...(taskMeta || {}),
      })
    } else if (evType === EventType.Reaction) {
      const rel = content['m.relates_to']
      if (rel?.rel_type === 'm.annotation' && rel?.event_id && rel?.key) {
        const target = msgMap.get(rel.event_id)
        if (target) {
          const by = shortUser(ev.getSender() || '')
          const reactions = [...(target.reactions || [])]
          if (!reactions.some((r) => r.by === by && r.emoji === rel.key)) {
            reactions.push({ by, emoji: rel.key })
          }
          msgMap.set(rel.event_id, { ...target, reactions })
        }
      }
    }
  }

  for (const [taskKey, taskContent] of taskStateMap.entries()) {
    const existingMsg = msgMap.get(taskKey)
    if (existingMsg) {
      msgMap.set(taskKey, {
        ...existingMsg,
        ...taskContent,
        pinned: pinnedIds.has(taskKey) || existingMsg.pinned,
      })
    } else if (taskContent?.text) {
      msgMap.set(taskKey, {
        id: taskKey,
        by: String(taskContent.owner || myShort),
        text: String(taskContent.text),
        time: Number(taskContent.time || Date.now()),
        ...taskContent,
      })
    }
  }

  const messages = [...msgMap.values()].sort((a, b) => a.time - b.time)

  // Compute read/seen count from Matrix read receipts
  let seenCount = messages.length
  const readUpToId = myUserId ? room.getEventReadUpTo(myUserId) : null
  if (readUpToId) {
    const idx = messages.findIndex((m) => m.id === readUpToId)
    if (idx >= 0) {
      seenCount = idx + 1
    }
  } else {
    const unreadNotifs = room.getUnreadNotificationCount() || 0
    if (unreadNotifs > 0) {
      seenCount = Math.max(0, messages.length - unreadNotifs)
    }
  }

  return {
    id: room.roomId,
    name,
    kind,
    users,
    yes: [...yesSet],
    seen: myShort ? { [myShort]: seenCount } : {},
    messages,
    typingUsers,
    daily: cachedDailyPrefs,
  }
}

function getAllRoomsFromSdk(): ChatRoom[] {
  if (!matrixClient) return []
  return matrixClient
    .getRooms()
    .filter((r) => r.getMyMembership() === 'join')
    .map((r) => buildRoomFromSdk(r, matrixClient!))
}

export function subscribeRooms(listener: (rooms: ChatRoom[]) => void): () => void {
  listeners.add(listener)
  if (matrixClient && clientStarted) {
    try {
      listener(getAllRoomsFromSdk())
    } catch {
      // Ignore immediate emit error
    }
  }
  return () => {
    listeners.delete(listener)
  }
}

async function sendReadReceiptForRoom(client: MatrixClient, roomId: string) {
  const room = client.getRoom(roomId)
  if (!room) return
  const events = room.getLiveTimeline().getEvents()
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i]
    if (ev.getId() && ev.getType() === EventType.RoomMessage) {
      await client.sendReadReceipt(ev).catch(() => {})
      break
    }
  }
}

export async function sendMatrixTyping(
  roomId: string,
  typing: boolean
): Promise<void> {
  if (!matrixClient) return
  await matrixClient.sendTyping(roomId, typing, 5000).catch(() => {})
}

export async function uploadAndSendFile(
  roomId: string,
  file: File
): Promise<void> {
  const session = getSession()
  if (!session) throw new Error('Sesi berakhir, silakan masuk kembali')
  const client = await ensureClientStarted(session)
  const uploaded = await client.uploadContent(file, {
    type: file.type || 'application/octet-stream',
    name: file.name,
  })
  const isImage = file.type.startsWith('image/')
  await client.sendEvent(roomId, EventType.RoomMessage, {
    msgtype: isImage ? MsgType.Image : MsgType.File,
    body: file.name,
    url: uploaded.content_uri,
    info: {
      mimetype: file.type || 'application/octet-stream',
      size: file.size,
    },
  } as any)
  scheduleEmit()
}

export interface DirectoryUser {
  userId: string
  displayName?: string
  avatarUrl?: string
}

export async function getMatrixDevices(): Promise<MatrixDeviceInfo[]> {
  const session = getSession()
  if (!session) return []
  const client = await ensureClientStarted(session)
  const res = await client.getDevices()
  return (res.devices || []).map((d) => ({
    deviceId: d.device_id,
    displayName: d.display_name || d.device_id,
    lastSeenIp: d.last_seen_ip,
    lastSeenTs: d.last_seen_ts,
  }))
}

export async function requestMatrixLoginToken(): Promise<{
  loginToken: string
  homeserverUrl: string
  userId: string
  expiresInMs: number
}> {
  const session = getSession()
  if (!session) {
    throw new Error('Sesi berakhir, silakan masuk kembali.')
  }
  const client = await ensureClientStarted(session)
  try {
    const res = await client.requestLoginToken()
    const loginToken = (res as any)?.login_token
    if (!loginToken) {
      throw new Error('Homeserver tidak mengembalikan token login QR.')
    }
    return {
      loginToken: String(loginToken),
      homeserverUrl: session.homeserverUrl,
      userId: session.userId,
      expiresInMs: Number((res as any)?.expires_in_ms || 300_000),
    }
  } catch (err: any) {
    const status = err?.httpStatus || err?.status
    const errcode = err?.errcode || err?.data?.errcode
    if (status === 429 || errcode === 'M_LIMIT_EXCEEDED') {
      throw new Error('Tunggu 1 menit sebelum menautkan perangkat lain.')
    }
    throw new Error(err?.message || 'Homeserver menolak permintaan token login QR.')
  }
}

export async function saveWillowProfileMeta(meta: {
  fullName?: string
  phone?: string
  countryIso?: string
}): Promise<void> {
  const session = getSession()
  if (!session) return
  try {
    const client = await ensureClientStarted(session)
    if (meta.fullName?.trim()) {
      await client.setDisplayName(meta.fullName.trim()).catch(() => {})
    }
    await client
      .setAccountData(
        WILLOW_MATRIX_EVENTS.PROFILE as any,
        {
          fullName: meta.fullName?.trim() || '',
          phone: meta.phone || '',
          countryIso: meta.countryIso || '',
          updatedAt: Date.now(),
        } as any
      )
      .catch(() => {})
  } catch {
    // Ignore metadata persistence failures so registration always completes
  }
}

export async function getPrivacyPrefs(): Promise<{ privateRoomDefault: boolean }> {
  const session = getSession()
  if (!session) return { privateRoomDefault: true }
  const client = await ensureClientStarted(session)
  const ev = client.getAccountData(WILLOW_MATRIX_EVENTS.PRIVACY_PREFS as any)
  const content = ev?.getContent()
  if (content && typeof content === 'object' && 'privateRoomDefault' in content) {
    return { privateRoomDefault: Boolean(content.privateRoomDefault) }
  }
  return { privateRoomDefault: true }
}

export async function savePrivacyPrefs(prefs: {
  privateRoomDefault: boolean
}): Promise<void> {
  const session = getSession()
  if (!session) throw new Error('Sesi berakhir, silakan masuk kembali.')
  const client = await ensureClientStarted(session)
  await client.setAccountData(
    WILLOW_MATRIX_EVENTS.PRIVACY_PREFS as any,
    {
      privateRoomDefault: Boolean(prefs.privateRoomDefault),
      updatedAt: Date.now(),
    } as any
  )
}

export async function searchMatrixUsers(term: string): Promise<DirectoryUser[]> {
  const q = term.trim()
  if (!q) return []
  const session = getSession()
  if (!session) return []
  const client = await ensureClientStarted(session)
  const res = await client.searchUserDirectory({ term: q, limit: 15 })
  return (res.results || []).map((u) => ({
    userId: u.user_id,
    displayName: u.display_name,
    avatarUrl: resolveMediaUrl(client, u.avatar_url),
  }))
}

export async function matrixApiCall<T = unknown>(
  op: string,
  data: Record<string, unknown> = {},
  _actor?: string | null
): Promise<T> {
  if (op === 'me') {
    const session = getSession()
    if (!session) return null as T
    try {
      const client = ensureClient(session)
      const who = await client.whoami()
      if (!who.user_id) {
        stopAndClearClient()
        saveSession(null)
        return null as T
      }
      await ensureClientStarted(session)
      return shortUser(who.user_id) as T
    } catch {
      stopAndClearClient()
      saveSession(null)
      return null as T
    }
  }

  if (op === 'login') {
    const homeserverUrl = String(data.homeserver || getSavedHomeserver()).replace(/\/+$/, '')
    const userInput = String(data.name || '').trim()
    const password = String(data.pass || '')
    const tempClient = createClient({ baseUrl: homeserverUrl })
    const res = await tempClient.loginRequest({
      type: 'm.login.password',
      identifier: {
        type: 'm.id.user',
        user: userInput,
      },
      password,
      initial_device_display_name: 'Willow v6 Web',
    })
    const session: MatrixSession = {
      homeserverUrl,
      accessToken: res.access_token,
      userId: res.user_id,
      deviceId: res.device_id,
    }
    saveSession(session)
    await ensureClientStarted(session)
    return shortUser(res.user_id) as T
  }

  if (op === 'loginWithToken') {
    const homeserverUrl = String(data.homeserver || getSavedHomeserver()).replace(/\/+$/, '')
    const token = String(data.token || '').trim()
    if (!token) throw new Error('Token login QR kosong.')
    const tempClient = createClient({ baseUrl: homeserverUrl })
    const res = await tempClient.loginRequest({
      type: 'm.login.token',
      token,
      initial_device_display_name: 'Willow v6 Web (QR)',
    })
    const session: MatrixSession = {
      homeserverUrl,
      accessToken: res.access_token,
      userId: res.user_id,
      deviceId: res.device_id,
    }
    saveSession(session)
    await ensureClientStarted(session)
    return shortUser(res.user_id) as T
  }

  if (op === 'register') {
    const homeserverUrl = String(data.homeserver || getSavedHomeserver()).replace(/\/+$/, '')
    const username = String(data.name || '').trim().replace(/^@/, '').split(':')[0]
    const password = String(data.pass || '')
    const tempClient = createClient({ baseUrl: homeserverUrl })
    try {
      const res = await tempClient.registerRequest({
        username,
        password,
        initial_device_display_name: 'Willow v6 Web',
        auth: { type: 'm.login.dummy' },
      })
      if (!res.access_token || !res.user_id) {
        throw new Error('Registrasi tidak mengembalikan sesi aktif.')
      }
      const session: MatrixSession = {
        homeserverUrl,
        accessToken: res.access_token,
        userId: res.user_id,
        deviceId: res.device_id,
      }
      saveSession(session)
      await ensureClientStarted(session)
      return shortUser(res.user_id) as T
    } catch (err: any) {
      if (err?.httpStatus === 401 || err?.status === 401) {
        throw new Error(
          'Homeserver memerlukan verifikasi tambahan (CAPTCHA/Email) untuk registrasi baru. Silakan daftar di homeserver atau gunakan akun yang sudah ada.'
        )
      }
      throw err
    }
  }

  if (op === 'logout') {
    if (matrixClient) {
      await matrixClient.logout(true).catch(() => {})
    }
    stopAndClearClient()
    saveSession(null)
    return true as T
  }

  const session = getSession()
  if (!session) {
    const err = new Error('Sesi berakhir, silakan masuk kembali') as Error & { status?: number }
    err.status = 401
    throw err
  }

  const client = await ensureClientStarted(session)

  if (op === 'list') {
    return getAllRoomsFromSdk() as T
  }

  if (op === 'open') {
    const roomId = String(data.id)
    const room = client.getRoom(roomId)
    if (!room) throw new Error('Ruang tidak ditemukan')
    void sendReadReceiptForRoom(client, roomId)
    return buildRoomFromSdk(room, client) as T
  }

  if (op === 'send') {
    const roomId = String(data.id)
    const txnId = String(data.key || createUuid())
    const text = String(data.text || '')
    const isPrivate = Boolean(data.private)
    await client.sendEvent(
      roomId,
      EventType.RoomMessage,
      {
        msgtype: MsgType.Text,
        body: text,
        ...(isPrivate ? { 'id.willow.exclude_ai': true } : {}),
      } as any,
      txnId
    )
    scheduleEmit()
    return true as T
  }

  if (op === 'create') {
    const kind = (data.kind as RoomKind) || 'Group'
    const name = String(data.name || '').trim() || 'Obrolan Baru'
    const membersRaw = String(data.members || '')
    const invites = membersRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((u) => normalizeMatrixUsername(u, session.homeserverUrl))

    const created = await client.createRoom({
      name,
      preset:
        kind === 'Personal' || kind === 'Private Room'
          ? Preset.TrustedPrivateChat
          : Preset.PrivateChat,
      is_direct: kind === 'Personal',
      invite: invites,
      initial_state: [
        {
          type: WILLOW_MATRIX_EVENTS.ROOM_KIND as any,
          state_key: '',
          content: { kind },
        },
      ],
    })
    scheduleEmit()
    return created.room_id as T
  }

  if (op === 'react') {
    const roomId = String(data.id)
    const eventId = String(data.mid)
    const emoji = String(data.emoji)
    await client.sendEvent(roomId, EventType.Reaction, {
      'm.relates_to': {
        rel_type: 'm.annotation',
        event_id: eventId,
        key: emoji,
      },
    } as any)
    scheduleEmit()
    return true as T
  }

  if (op === 'pin') {
    const roomId = String(data.id)
    const eventId = String(data.mid)
    const pin = Boolean(data.pin)
    const room = client.getRoom(roomId)
    const pinnedEv = room?.currentState.getStateEvents(EventType.RoomPinnedEvents, '')
    const current = pinnedEv?.getContent()?.pinned
    const pinned = new Set<string>(Array.isArray(current) ? current : [])
    if (pin) pinned.add(eventId)
    else pinned.delete(eventId)

    await client.sendStateEvent(
      roomId,
      EventType.RoomPinnedEvents,
      { pinned: [...pinned] },
      ''
    )
    scheduleEmit()
    return true as T
  }

  if (op === 'mark' || op === 'newTask' || op === 'move' || op === 'review' || op === 'step') {
    const roomId = String(data.id)
    const taskId = String(data.mid || data.key || createUuid())
    const room = client.getRoom(roomId)
    const built = room ? buildRoomFromSdk(room, client) : null
    const existing = built?.messages.find((m) => m.id === taskId)

    let nextTask: Record<string, any> = {
      ...(existing || {}),
      id: taskId,
      text: existing?.text || String(data.title || 'Tugas Baru'),
      time: existing?.time || Date.now(),
    }

    if (op === 'mark') {
      nextTask = {
        ...nextTask,
        tag: data.tag,
        owner: data.owner || shortUser(session.userId),
        due: data.due ?? todayWita(),
        priority: data.priority || 'Biasa',
        stage: data.tag === 'Tugas' ? 'Rencana' : '',
      }
    } else if (op === 'newTask') {
      nextTask = {
        ...nextTask,
        tag: 'Tugas',
        owner: data.owner || shortUser(session.userId),
        due: data.due || todayWita(),
        priority: (data.priority as TaskPriority) || 'Biasa',
        stage: 'Rencana' as TaskStage,
        steps: [],
      }
    } else if (op === 'move') {
      nextTask = {
        ...nextTask,
        stage: data.stage,
        done: data.stage === 'Selesai',
      }
    } else if (op === 'review') {
      const accept = Boolean(data.accept)
      nextTask = {
        ...nextTask,
        stage: accept ? 'Selesai' : 'Berjalan',
        done: accept,
      }
    } else if (op === 'step') {
      const steps = [...(existing?.steps || [])]
      const idx = steps.findIndex((s) => s.text === data.text)
      if (idx >= 0) {
        steps[idx] = { ...steps[idx], done: Boolean(data.checked) }
      }
      nextTask = { ...nextTask, steps }
    }

    await client.sendStateEvent(
      roomId,
      WILLOW_MATRIX_EVENTS.TASK as any,
      nextTask,
      taskId
    )
    scheduleEmit()
    return true as T
  }

  if (op === 'workspace' || op === 'consent') {
    const roomId = String(data.id)
    const room = client.getRoom(roomId)
    const built = room ? buildRoomFromSdk(room, client) : null
    const myShort = shortUser(session.userId)
    const yes = new Set(built?.yes || [])
    if (op === 'workspace' || data.allow) yes.add(myShort)
    else yes.delete(myShort)

    await client.sendStateEvent(
      roomId,
      WILLOW_MATRIX_EVENTS.PRIVACY_MODE as any,
      {
        mode: 'AI_WORKSPACE',
        consented: [...yes],
      },
      ''
    )
    scheduleEmit()
    return true as T
  }

  if (op === 'dailyPrefs') {
    cachedDailyPrefs = {
      enabled: Boolean(data.enabled),
      escalate: Boolean(data.escalate),
      start: String(data.start || '21:00'),
      end: String(data.end || '07:00'),
    }
    await client.setAccountData(
      WILLOW_MATRIX_EVENTS.DAILY_PREFS as any,
      cachedDailyPrefs as any
    )
    scheduleEmit()
    return true as T
  }

  if (op === 'ask') {
    const roomId = String(data.id)
    const q = String(data.q || '').toLowerCase()
    const room = client.getRoom(roomId)
    const built = room ? buildRoomFromSdk(room, client) : null
    const items = (built?.messages || [])
      .filter((m) => m.eligible === true && m.text.toLowerCase().includes(q))
      .sort((a, b) => b.time - a.time)
    const res: AssistantResult = {
      answer: items.length
        ? `Ditemukan ${items.length} pesan yang cocok di ruang ini.`
        : 'Tidak ditemukan pesan yang cocok.',
      count: items.length,
      items,
    }
    return res as T
  }

  if (op === 'buddyPlan') {
    const roomId = String(data.id)
    const room = client.getRoom(roomId)
    const built = room ? buildRoomFromSdk(room, client) : null
    const proposals: TaskProposal[] = (built?.messages || [])
      .filter((m) => m.eligible === true && !m.tag && /\b(tolong|cek|buat|kirim|review|siapkan)\b/i.test(m.text))
      .sort((a, b) => b.time - a.time)
      .slice(0, 5)
      .map((m) => ({
        id: m.id,
        by: m.by,
        text: m.text,
        time: m.time,
        owner: m.by,
        due: todayWita(),
        tag: 'Tugas',
        stage: 'Rencana',
        done: false,
      }))
    return proposals as T
  }

  if (op === 'buddyApply') {
    const roomId = String(data.id)
    const items = (data.items as Array<{ mid: string; owner: string; due: string }>) || []
    for (const item of items) {
      await matrixApiCall('mark', {
        id: roomId,
        mid: item.mid,
        tag: 'Tugas',
        owner: item.owner,
        due: item.due || todayWita(),
        priority: 'Biasa',
      })
    }
    return true as T
  }

  return true as T
}
