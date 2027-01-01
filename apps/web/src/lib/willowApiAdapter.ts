import { createUuid, todayWita } from './helpers'
import type {
  ActiveSessionInfo,
  AssistantResult,
  ChatMessage,
  ChatRoom,
  DailyPrefs,
  RoomKind,
  TaskPriority,
  TaskProposal,
  TaskStage,
} from '../types'

const SESSION_KEY = 'willow_v6_nestjs_session'
const INSTALL_ID_KEY = 'willow_v6_installation_id'
const PRIVACY_LOCAL_KEY = 'willow_v6_private_room_default'
const API_BASE = '/v1'

export interface WillowSession {
  accessToken: string
  refreshToken: string
  accessTokenExpiresAt?: string
  refreshTokenExpiresAt?: string
  userId: string
  displayName: string
  username?: string | null
  phoneE164?: string
}

export interface DirectoryUser {
  userId: string
  displayName: string
  username?: string | null
  avatarUrl?: string | null
}

export interface PrivacyPrefs {
  privateRoomDefault: boolean
  lastSeenVisibility?: string
  photoVisibility?: string
  readReceiptsEnabled?: boolean
  discoverableByContacts?: boolean
}

export interface OtpRequestDto {
  otpToken: string
  expiresAt: string
  devCode?: string | null
}

export interface QrChallengeDto {
  challengeId: string
  pairCode: string
  secret: string
  qrPayload: string
  createdAt?: number
  expiresAt: number
}

export interface QrInspectDto {
  challengeId: string
  pairCode: string
  deviceLabel: string
  userAgent?: string
  ip?: string
  createdAt?: number
  expiresAt: number
}

interface RawAuthResult {
  accessToken: string
  refreshToken: string
  accessTokenExpiresAt?: string
  refreshTokenExpiresAt?: string
  isNewUser?: boolean
  user: {
    id: string
    displayName: string
    username?: string | null
    phoneE164?: string
  }
}

interface RawConversationSummary {
  id: string
  type: 'DIRECT' | 'GROUP'
  scope: 'PERSONAL' | 'ORGANIZATION'
  privacyMode: 'PRIVATE_ROOM' | 'AI_WORKSPACE'
  title?: string | null
  lastSeq: number
  lastReadSeq: number
  unread: number
  lastMessageAt?: string | null
  members: Array<{ userId: string; displayName: string; photoUrl?: string | null }>
  lastMessage?: {
    id: string
    senderId?: string | null
    body: string
    seq: number
    createdAt: string
    deletedAt?: string | null
  } | null
}

interface RawRemoteMessage {
  id: string
  conversationId: string
  seq: number
  clientMessageId?: string
  senderId?: string | null
  type: string
  body?: string | null
  replyToId?: string | null
  editedAt?: string | null
  deletedAt?: string | null
  createdAt: string
}

interface RawTaskDto {
  id: string
  title: string
  description?: string | null
  status: string
  priority?: string
  dueAt?: string | null
  sourceConversationId?: string | null
  sourceMessageId?: string | null
  createdById?: string | null
  createdAt: string
  assignees?: Array<{ userId: string; user?: { displayName?: string } }>
}

export class WillowApiError extends Error {
  status: number
  code?: string
  constructor(status: number, message: string, code?: string) {
    super(message)
    this.name = 'WillowApiError'
    this.status = status
    this.code = code
  }
}

let activeSession: WillowSession | null = null
let refreshPromise: Promise<string> | null = null
let ws: WebSocket | null = null
let wsReconnectTimer: number | null = null
let wsBackoffMs = 1500
let wsClosing = false
let subscribedConvIds = new Set<string>()
let emitTimer: number | null = null
let cachedRooms: ChatRoom[] = []
let cachedDailyPrefs: DailyPrefs = {
  enabled: true,
  escalate: true,
  start: '21:00',
  end: '07:00',
}

const listeners = new Set<(rooms: ChatRoom[]) => void>()
const messageCache = new Map<string, ChatMessage[]>()
const userNameCache = new Map<string, string>()

export function getApiHostLabel(): string {
  return typeof window !== 'undefined' ? window.location.host : 'web.willowchat.biz.id'
}

export function getInstallationId(): string {
  try {
    const existing = localStorage.getItem(INSTALL_ID_KEY)
    if (existing) return existing
    const generated = createUuid()
    localStorage.setItem(INSTALL_ID_KEY, generated)
    return generated
  } catch {
    return createUuid()
  }
}

export function getSession(): WillowSession | null {
  if (activeSession) return activeSession
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as WillowSession
    if (!parsed.accessToken || !parsed.refreshToken || !parsed.userId) return null
    activeSession = parsed
    return parsed
  } catch {
    return null
  }
}

function saveSession(session: WillowSession | null) {
  activeSession = session
  try {
    if (!session) {
      localStorage.removeItem(SESSION_KEY)
    } else {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    }
  } catch {
    // ignore storage errors
  }
}

export function getCurrentActorLabel(): string {
  const s = getSession()
  if (!s) return ''
  return s.username || s.displayName || s.userId.slice(0, 8)
}

function sanitizeHttpErrorMessage(status: number, statusText: string, rawText: string): { message: string; code?: string } {
  let code: string | undefined
  try {
    const parsed = JSON.parse(rawText) as { error?: unknown; message?: unknown; code?: unknown }
    if (parsed && typeof parsed === 'object') {
      const errObj =
        parsed.error && typeof parsed.error === 'object'
          ? (parsed.error as { code?: unknown; message?: unknown })
          : parsed
      if (typeof errObj.code === 'string') code = errObj.code
      if (typeof errObj.message === 'string' && errObj.message.trim()) {
        return { message: errObj.message.trim(), code }
      }
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        return { message: parsed.error.trim(), code }
      }
    }
  } catch {
    // non-JSON response
  }
  const trimmed = rawText.trim()
  if (!trimmed || trimmed.startsWith('<') || trimmed.length > 240) {
    return { message: `HTTP ${status} ${statusText}`.trim(), code }
  }
  return { message: trimmed, code }
}

async function performSingleFlightRefresh(failedAccessToken: string): Promise<string> {
  if (refreshPromise) return refreshPromise

  refreshPromise = (async () => {
    const current = getSession()
    if (!current) {
      throw new WillowApiError(401, 'Sesi berakhir, silakan masuk kembali.', 'SESSION_EXPIRED')
    }
    if (current.accessToken && current.accessToken !== failedAccessToken) {
      return current.accessToken
    }
    const resp = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Correlation-Id': createUuid(),
      },
      body: JSON.stringify({ refreshToken: current.refreshToken }),
    })
    const raw = await resp.text().catch(() => '')
    if (!resp.ok) {
      const { message, code } = sanitizeHttpErrorMessage(resp.status, resp.statusText, raw)
      // Only clear session on explicit auth rejection; never log out on 5xx/429 outages.
      if (resp.status === 401 || resp.status === 403) {
        disconnectRealtime()
        saveSession(null)
      }
      throw new WillowApiError(resp.status, message, code)
    }
    const tokens = JSON.parse(raw) as {
      accessToken: string
      refreshToken: string
      accessTokenExpiresAt?: string
      refreshTokenExpiresAt?: string
    }
    saveSession({
      ...current,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      accessTokenExpiresAt: tokens.accessTokenExpiresAt,
      refreshTokenExpiresAt: tokens.refreshTokenExpiresAt,
    })
    return tokens.accessToken
  })().finally(() => {
    refreshPromise = null
  })

  return refreshPromise
}

export async function nestFetch<T>(
  path: string,
  options: {
    method?: string
    body?: Record<string, unknown>
    authenticated?: boolean
    allowRefreshRetry?: boolean
  } = {}
): Promise<T> {
  const { method = 'GET', body, authenticated = true, allowRefreshRetry = true } = options
  const session = authenticated ? getSession() : null
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Correlation-Id': createUuid(),
  }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (authenticated && session?.accessToken) {
    headers.Authorization = `Bearer ${session.accessToken}`
  }

  const doFetch = (tokenOverride?: string) => {
    if (tokenOverride) headers.Authorization = `Bearer ${tokenOverride}`
    return fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  }

  let res = await doFetch()
  if (res.status === 401 && authenticated && allowRefreshRetry && session?.accessToken) {
    const newAccessToken = await performSingleFlightRefresh(session.accessToken)
    res = await doFetch(newAccessToken)
  }

  if (res.status === 204) return undefined as T

  const text = await res.text().catch(() => '')
  if (!res.ok) {
    const { message, code } = sanitizeHttpErrorMessage(res.status, res.statusText, text)
    throw new WillowApiError(res.status, message, code)
  }
  if (!text.trim()) return undefined as T
  return JSON.parse(text) as T
}

function storeAuthResult(result: RawAuthResult): WillowSession {
  const session: WillowSession = {
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    accessTokenExpiresAt: result.accessTokenExpiresAt,
    refreshTokenExpiresAt: result.refreshTokenExpiresAt,
    userId: result.user.id,
    displayName: result.user.displayName,
    username: result.user.username,
    phoneE164: result.user.phoneE164,
  }
  saveSession(session)
  userNameCache.set(session.userId, session.username || session.displayName)
  connectRealtime()
  return session
}

// --- Public Auth / OTP / QR Helpers ---

export async function requestOtp(phone: string, countryIso?: string): Promise<OtpRequestDto> {
  return nestFetch<OtpRequestDto>('/auth/otp/request', {
    method: 'POST',
    body: {
      phone,
      ...(countryIso ? { country: countryIso.toUpperCase() } : {}),
    },
    authenticated: false,
  })
}

export async function verifyOtp(otpToken: string, code: string): Promise<{ session: WillowSession; isNewUser: boolean }> {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'Willow Web'
  const result = await nestFetch<RawAuthResult>('/auth/otp/verify', {
    method: 'POST',
    body: {
      otpToken,
      code,
      device: {
        installationId: getInstallationId(),
        platform: 'web',
        model: ua.slice(0, 64),
        appVersion: '6.0.0',
      },
    },
    authenticated: false,
  })
  const session = storeAuthResult(result)
  return { session, isNewUser: Boolean(result.isNewUser) }
}

export async function updateMyProfile(input: { displayName?: string; username?: string }): Promise<void> {
  const payload: Record<string, unknown> = {}
  if (input.displayName?.trim()) payload.displayName = input.displayName.trim()
  if (input.username?.trim()) payload.username = input.username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '')
  if (Object.keys(payload).length === 0) return

  const updated = await nestFetch<{ id: string; displayName: string; username?: string | null }>('/users/me', {
    method: 'PATCH',
    body: payload,
  })
  const cur = getSession()
  if (cur) {
    saveSession({
      ...cur,
      displayName: updated.displayName,
      username: updated.username,
    })
    userNameCache.set(updated.id, updated.username || updated.displayName)
  }
}

export async function createQrChallenge(deviceLabel: string): Promise<QrChallengeDto> {
  return nestFetch<QrChallengeDto>('/auth/qr/create', {
    method: 'POST',
    body: { deviceLabel },
    authenticated: false,
  })
}

export async function pollQrStatus(challengeId: string, secret: string): Promise<{
  status: 'pending' | 'approved' | 'rejected'
  auth?: RawAuthResult
}> {
  return nestFetch(`/auth/qr/status?id=${encodeURIComponent(challengeId)}&secret=${encodeURIComponent(secret)}`, {
    method: 'GET',
    authenticated: false,
  })
}

export function completeQrLogin(auth: RawAuthResult): WillowSession {
  return storeAuthResult(auth)
}

export async function inspectQrChallenge(codeOrId: string): Promise<QrInspectDto> {
  return nestFetch<QrInspectDto>(`/auth/qr/inspect?codeOrId=${encodeURIComponent(codeOrId)}`)
}

export async function approveQrChallenge(codeOrId: string): Promise<void> {
  await nestFetch('/auth/qr/approve', {
    method: 'POST',
    body: { codeOrId },
  })
}

export async function rejectQrChallenge(codeOrId: string): Promise<void> {
  await nestFetch('/auth/qr/reject', {
    method: 'POST',
    body: { codeOrId },
  })
}

// --- Sessions / Privacy / User Directory ---

export async function getActiveSessions(): Promise<ActiveSessionInfo[]> {
  const list = await nestFetch<ActiveSessionInfo[]>('/auth/sessions')
  return Array.isArray(list) ? list : []
}

export async function revokeSession(sessionId: string): Promise<void> {
  await nestFetch(`/auth/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  })
}

export async function getPrivacyPrefs(): Promise<PrivacyPrefs> {
  let localDefault = true
  try {
    const raw = localStorage.getItem(PRIVACY_LOCAL_KEY)
    if (raw !== null) localDefault = raw === 'true'
  } catch {
    // default true
  }
  const session = getSession()
  if (!session) return { privateRoomDefault: localDefault }

  const server = await nestFetch<Omit<PrivacyPrefs, 'privateRoomDefault'>>('/users/me/privacy')
  return {
    privateRoomDefault: localDefault,
    ...server,
  }
}

export async function savePrivacyPrefs(prefs: Partial<PrivacyPrefs>): Promise<void> {
  if (typeof prefs.privateRoomDefault === 'boolean') {
    try {
      localStorage.setItem(PRIVACY_LOCAL_KEY, String(prefs.privateRoomDefault))
    } catch {
      // ignore
    }
  }
  const serverPatch: Record<string, unknown> = {}
  if (prefs.lastSeenVisibility) serverPatch.lastSeenVisibility = prefs.lastSeenVisibility
  if (prefs.photoVisibility) serverPatch.photoVisibility = prefs.photoVisibility
  if (typeof prefs.readReceiptsEnabled === 'boolean') serverPatch.readReceiptsEnabled = prefs.readReceiptsEnabled
  if (typeof prefs.discoverableByContacts === 'boolean') serverPatch.discoverableByContacts = prefs.discoverableByContacts
  if (Object.keys(serverPatch).length > 0) {
    await nestFetch('/users/me/privacy', {
      method: 'PATCH',
      body: serverPatch,
    })
  }
}

export async function searchUsers(term: string): Promise<DirectoryUser[]> {
  const q = term.trim()
  if (!q) return []
  const users = await nestFetch<Array<{ id: string; displayName: string; username?: string | null; photoUrl?: string | null }>>(
    `/users/search?q=${encodeURIComponent(q)}`
  )
  return users.map((u) => {
    userNameCache.set(u.id, u.username || u.displayName)
    return {
      userId: u.id,
      displayName: u.displayName,
      username: u.username,
      avatarUrl: u.photoUrl,
    }
  })
}

// --- WebSocket Realtime ---

function getWsUrl(token: string): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}`
}

function sendSubscribeFrame(conversationId: string) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return
  ws.send(JSON.stringify({ type: 'conversation.subscribe', payload: { conversationId } }))
}

function syncSubscriptions(roomIds: string[]) {
  const next = new Set(roomIds)
  for (const id of next) {
    if (!subscribedConvIds.has(id)) {
      subscribedConvIds.add(id)
      sendSubscribeFrame(id)
    }
  }
}

function connectRealtime() {
  const session = getSession()
  if (!session?.accessToken) return
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return
  wsClosing = false

  try {
    const socket = new WebSocket(getWsUrl(session.accessToken))
    ws = socket

    socket.onopen = () => {
      wsBackoffMs = 1500
      for (const id of subscribedConvIds) {
        sendSubscribeFrame(id)
      }
    }

    socket.onmessage = (event) => {
      try {
        const frame = JSON.parse(String(event.data)) as {
          type?: string
          conversationId?: string
        }
        if (frame.type === 'security.session_revoked') {
          disconnectRealtime()
          saveSession(null)
          return
        }
        if (
          frame.type === 'message.created' ||
          frame.type === 'message.updated' ||
          frame.type === 'message.deleted' ||
          frame.type === 'conversation.created' ||
          frame.type === 'receipt.updated'
        ) {
          scheduleRefreshEmit(frame.conversationId)
        }
      } catch {
        // ignore malformed frames
      }
    }

    socket.onclose = (ev) => {
      if (ws === socket) ws = null
      if (wsClosing || ev.code === 4401) return
      const delay = wsBackoffMs
      wsBackoffMs = Math.min(wsBackoffMs * 2, 15000)
      if (wsReconnectTimer !== null) window.clearTimeout(wsReconnectTimer)
      wsReconnectTimer = window.setTimeout(() => {
        wsReconnectTimer = null
        connectRealtime()
      }, delay)
    }
  } catch {
    // WebSocket optional on degraded network
  }
}

export function disconnectRealtime() {
  wsClosing = true
  if (wsReconnectTimer !== null) {
    window.clearTimeout(wsReconnectTimer)
    wsReconnectTimer = null
  }
  if (emitTimer !== null) {
    window.clearTimeout(emitTimer)
    emitTimer = null
  }
  if (ws) {
    ws.close(1000, 'logout')
    ws = null
  }
  subscribedConvIds = new Set()
  messageCache.clear()
  cachedRooms = []
}

function scheduleRefreshEmit(conversationId?: string) {
  if (emitTimer !== null) return
  emitTimer = window.setTimeout(() => {
    emitTimer = null
    void refreshAndNotify(conversationId)
  }, 150)
}

async function refreshAndNotify(priorityRoomId?: string) {
  if (!getSession() || listeners.size === 0) return
  try {
    if (priorityRoomId) {
      await fetchRoomMessages(priorityRoomId)
    }
    const rooms = await loadAllRooms()
    cachedRooms = rooms
    for (const listener of listeners) {
      try {
        listener(rooms)
      } catch {
        // keep other listeners alive
      }
    }
  } catch {
    // transient network hiccup
  }
}

export function subscribeRooms(listener: (rooms: ChatRoom[]) => void): () => void {
  listeners.add(listener)
  connectRealtime()
  if (cachedRooms.length > 0) {
    listener(cachedRooms)
  }
  return () => {
    listeners.delete(listener)
  }
}

// --- Mapping Helpers ---

function resolveSenderLabel(senderId?: string | null, fallbackName?: string): string {
  const session = getSession()
  if (!senderId) return 'Sistem'
  if (session && senderId === session.userId) return getCurrentActorLabel()
  return userNameCache.get(senderId) || fallbackName || senderId.slice(0, 8)
}

function mapRoomKind(conv: RawConversationSummary): RoomKind {
  if (conv.privacyMode === 'AI_WORKSPACE') return 'Workspace'
  if (conv.type === 'GROUP') return 'Group'
  return 'Personal'
}

function mapTaskStage(status: string): TaskStage {
  const s = status.toUpperCase()
  if (s === 'DONE' || s === 'COMPLETED') return 'Selesai'
  if (s === 'IN_REVIEW' || s === 'REVIEW') return 'Review'
  if (s === 'IN_PROGRESS' || s === 'DOING') return 'Berjalan'
  return 'Rencana'
}

function mapTaskPriority(priority?: string): TaskPriority {
  const p = (priority || '').toUpperCase()
  if (p === 'HIGH' || p === 'URGENT') return 'Tinggi'
  if (p === 'LOW') return 'Rendah'
  return 'Biasa'
}

function mapRemoteMessage(m: RawRemoteMessage, isWorkspace: boolean): ChatMessage {
  const isDeleted = Boolean(m.deletedAt)
  return {
    id: m.id,
    by: resolveSenderLabel(m.senderId),
    text: isDeleted ? '(Pesan dihapus)' : m.body || '',
    time: Date.parse(m.createdAt) || Date.now(),
    reply: m.replyToId || undefined,
    eligible: isWorkspace && !isDeleted,
  }
}

function mapTaskToMessage(t: RawTaskDto): ChatMessage {
  const stage = mapTaskStage(t.status)
  return {
    id: t.id,
    by: resolveSenderLabel(t.createdById),
    text: t.title,
    time: Date.parse(t.createdAt) || Date.now(),
    tag: 'Tugas',
    stage,
    done: stage === 'Selesai',
    due: t.dueAt ? t.dueAt.slice(0, 10) : todayWita(),
    priority: mapTaskPriority(t.priority),
    owner: t.assignees?.[0]?.user?.displayName || getCurrentActorLabel(),
    eligible: false,
  }
}

async function fetchRoomMessages(conversationId: string, isWorkspace = false): Promise<ChatMessage[]> {
  try {
    const page = await nestFetch<{ items?: RawRemoteMessage[]; messages?: RawRemoteMessage[] }>(
      `/conversations/${encodeURIComponent(conversationId)}/messages?limit=50`
    )
    const items = page?.items || page?.messages || []
    const mapped = items
      .map((m) => mapRemoteMessage(m, isWorkspace))
      .sort((a, b) => a.time - b.time)
    messageCache.set(conversationId, mapped)
    return mapped
  } catch {
    return messageCache.get(conversationId) || []
  }
}

async function loadAllRooms(): Promise<ChatRoom[]> {
  const session = getSession()
  if (!session) return []

  const [convs, tasksResp] = await Promise.all([
    nestFetch<RawConversationSummary[]>('/conversations'),
    nestFetch<RawTaskDto[] | { tasks?: RawTaskDto[]; items?: RawTaskDto[] }>('/tasks').catch(() => []),
  ])

  const taskList = Array.isArray(tasksResp)
    ? tasksResp
    : tasksResp?.tasks || tasksResp?.items || []

  const tasksByConv = new Map<string, ChatMessage[]>()
  for (const t of taskList) {
    if (!t.sourceConversationId) continue
    const arr = tasksByConv.get(t.sourceConversationId) || []
    arr.push(mapTaskToMessage(t))
    tasksByConv.set(t.sourceConversationId, arr)
  }

  const rooms: ChatRoom[] = []
  for (const c of convs) {
    for (const m of c.members || []) {
      userNameCache.set(m.userId, m.displayName)
    }
    const kind = mapRoomKind(c)
    const isWorkspace = kind === 'Workspace'
    const cachedMsgs = messageCache.get(c.id) || []
    let msgs = cachedMsgs
    if (msgs.length === 0 && c.lastMessage) {
      msgs = [
        {
          id: c.lastMessage.id,
          by: resolveSenderLabel(c.lastMessage.senderId),
          text: c.lastMessage.deletedAt ? '(Pesan dihapus)' : c.lastMessage.body || '',
          time: Date.parse(c.lastMessage.createdAt) || Date.now(),
          eligible: isWorkspace && !c.lastMessage.deletedAt,
        },
      ]
    }
    const roomTasks = tasksByConv.get(c.id) || []
    const existingIds = new Set(msgs.map((x) => x.id))
    const merged = [...msgs, ...roomTasks.filter((t) => !existingIds.has(t.id))].sort(
      (a, b) => a.time - b.time
    )

    const otherNames = (c.members || [])
      .filter((m) => m.userId !== session.userId)
      .map((m) => m.displayName)

    rooms.push({
      id: c.id,
      name: c.title || otherNames.join(', ') || 'Percakapan',
      kind,
      users: (c.members || []).map((m) => m.displayName),
      yes: isWorkspace ? (c.members || []).map((m) => m.displayName) : [],
      seen: { [getCurrentActorLabel()]: c.lastReadSeq },
      messages: merged,
      daily: cachedDailyPrefs,
    })
  }

  syncSubscriptions(rooms.map((r) => r.id))
  cachedRooms = rooms
  return rooms
}

export async function sendTyping(_roomId: string, _isTyping: boolean): Promise<void> {
  // Typing events are not yet served by NestJS /ws gateway
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const s = String(reader.result || '')
      const idx = s.indexOf(',')
      resolve(idx >= 0 ? s.slice(idx + 1) : s)
    }
    reader.onerror = () => reject(new Error('Gagal membaca file.'))
    reader.readAsDataURL(file)
  })
}

export async function uploadAndSendFile(roomId: string, file: File): Promise<void> {
  const base64Data = await fileToBase64(file)
  const uploaded = await nestFetch<{ id: string; url: string; filename: string; mimeType: string; sizeBytes: number }>(
    '/media/upload',
    {
      method: 'POST',
      body: {
        filename: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64Data,
        sizeBytes: file.size,
        conversationId: roomId,
      },
    }
  )
  await willowApiCall('send', {
    roomId,
    text: `📎 ${uploaded.filename} (${uploaded.url})`,
  })
}

async function resolveMemberIds(rawList: string[]): Promise<string[]> {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  const ids = new Set<string>()
  for (const raw of rawList) {
    const token = raw.trim().replace(/^@/, '')
    if (!token) continue
    if (uuidRegex.test(token)) {
      ids.add(token)
      continue
    }
    const found = await searchUsers(token)
    const exact =
      found.find((u) => u.username?.toLowerCase() === token.toLowerCase()) ||
      found.find((u) => u.displayName.toLowerCase() === token.toLowerCase()) ||
      found[0]
    if (!exact) {
      throw new Error(`Pengguna "${raw}" tidak ditemukan di server Willow.`)
    }
    ids.add(exact.userId)
  }
  return Array.from(ids)
}

export async function willowApiCall<T = unknown>(
  op: string,
  data: Record<string, unknown> = {}
): Promise<T> {
  if (op === 'me') {
    const session = getSession()
    if (!session) return null as T
    try {
      const me = await nestFetch<{ id: string; displayName: string; username?: string | null; phoneE164?: string }>(
        '/users/me'
      )
      saveSession({
        ...session,
        userId: me.id,
        displayName: me.displayName,
        username: me.username,
        phoneE164: me.phoneE164,
      })
      userNameCache.set(me.id, me.username || me.displayName)
      connectRealtime()
      return (me.username || me.displayName) as T
    } catch (err: unknown) {
      if (err instanceof WillowApiError && (err.status === 401 || err.status === 403)) {
        disconnectRealtime()
        saveSession(null)
        return null as T
      }
      throw err
    }
  }

  if (op === 'logout') {
    const session = getSession()
    try {
      if (session?.refreshToken) {
        await nestFetch('/auth/logout', {
          method: 'POST',
          body: { refreshToken: session.refreshToken },
          allowRefreshRetry: false,
        }).catch(() => undefined)
      }
    } finally {
      disconnectRealtime()
      saveSession(null)
    }
    return { ok: true } as T
  }

  if (op === 'list') {
    const rooms = await loadAllRooms()
    return rooms as T
  }

  if (op === 'open') {
    const roomId = String(data.id || data.roomId || '')
    const roomInfo = cachedRooms.find((r) => r.id === roomId)
    const isWorkspace = roomInfo?.kind === 'Workspace'
    await fetchRoomMessages(roomId, isWorkspace)
    const rooms = await loadAllRooms()
    const room = rooms.find((r) => r.id === roomId) || null
    const latestSeq = room?.messages.length || 0
    if (room && latestSeq > 0) {
      void nestFetch(`/conversations/${encodeURIComponent(roomId)}/receipts`, {
        method: 'POST',
        body: { upToSeq: latestSeq, status: 'READ' },
      }).catch(() => undefined)
    }
    if (!room) throw new Error('Percakapan tidak ditemukan.')
    return room as T
  }

  if (op === 'send') {
    const roomId = String(data.id || data.roomId || '')
    const text = String(data.text || '').trim()
    if (!roomId || !text) return { ok: false } as T
    const replyToId = data.reply ? String(data.reply) : undefined
    await nestFetch(`/conversations/${encodeURIComponent(roomId)}/messages`, {
      method: 'POST',
      body: {
        clientMessageId: createUuid(),
        body: text,
        ...(replyToId ? { replyToId } : {}),
      },
    })
    await fetchRoomMessages(roomId)
    scheduleRefreshEmit(roomId)
    return { ok: true } as T
  }

  if (op === 'create') {
    const kind = (data.kind as RoomKind) || 'Group'
    const name = String(data.name || '').trim()
    const rawMembers = String(data.members || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const memberIds = await resolveMemberIds(rawMembers)
    if (memberIds.length === 0) {
      throw new Error('Pilih minimal satu anggota.')
    }

    if (kind === 'Group') {
      const created = await nestFetch<{ conversationId: string }>('/groups', {
        method: 'POST',
        body: { name: name || 'Grup Baru', memberIds },
      })
      await loadAllRooms()
      return created.conversationId as T
    }

    const created = await nestFetch<{ id: string }>('/conversations', {
      method: 'POST',
      body: {
        scope: 'PERSONAL',
        privacyMode: 'PRIVATE_ROOM',
        memberIds,
        ...(name ? { title: name } : {}),
      },
    })
    await loadAllRooms()
    return created.id as T
  }

  if (op === 'react') {
    const roomId = String(data.id || data.roomId || '')
    const messageId = String(data.mid || data.messageId || '')
    const emoji = String(data.emoji || '👍')
    const add = data.add !== false
    if (add) {
      await nestFetch(
        `/conversations/${encodeURIComponent(roomId)}/messages/${encodeURIComponent(messageId)}/reactions`,
        {
          method: 'POST',
          body: { emoji },
        }
      )
    } else {
      await nestFetch(
        `/conversations/${encodeURIComponent(roomId)}/messages/${encodeURIComponent(messageId)}/reactions/${encodeURIComponent(emoji)}`,
        { method: 'DELETE' }
      )
    }
    scheduleRefreshEmit(roomId)
    return { ok: true } as T
  }

  if (op === 'newTask') {
    const roomId = String(data.id || data.roomId || '')
    const title = String(data.text || '').trim()
    await nestFetch('/tasks', {
      method: 'POST',
      body: {
        title,
        ...(roomId ? { sourceConversationId: roomId } : {}),
        ...(data.due ? { dueAt: `${String(data.due)}T09:00:00.000Z` } : {}),
      },
    })
    scheduleRefreshEmit(roomId)
    return { ok: true } as T
  }

  if (op === 'mark') {
    const messageId = String(data.mid || data.messageId || '')
    const done = Boolean(data.done)
    await nestFetch(`/tasks/${encodeURIComponent(messageId)}`, {
      method: 'PATCH',
      body: { status: done ? 'DONE' : 'TODO' },
    }).catch(() => undefined)
    scheduleRefreshEmit()
    return { ok: true } as T
  }

  if (op === 'move') {
    const messageId = String(data.mid || data.messageId || '')
    const stage = String(data.stage || 'Rencana')
    const statusMap: Record<string, string> = {
      Rencana: 'TODO',
      Berjalan: 'IN_PROGRESS',
      Review: 'IN_REVIEW',
      Selesai: 'DONE',
    }
    await nestFetch(`/tasks/${encodeURIComponent(messageId)}`, {
      method: 'PATCH',
      body: { status: statusMap[stage] || 'TODO' },
    }).catch(() => undefined)
    scheduleRefreshEmit()
    return { ok: true } as T
  }

  if (op === 'review') {
    const messageId = String(data.mid || data.messageId || '')
    await nestFetch(`/tasks/${encodeURIComponent(messageId)}/accept`, {
      method: 'POST',
    }).catch(() => undefined)
    scheduleRefreshEmit()
    return { ok: true } as T
  }

  if (op === 'dailyPrefs') {
    cachedDailyPrefs = {
      enabled: Boolean(data.enabled),
      escalate: Boolean(data.escalate),
      start: String(data.start || '21:00'),
      end: String(data.end || '07:00'),
    }
    return { ok: true, daily: cachedDailyPrefs } as T
  }

  if (op === 'ask') {
    const q = String(data.q || data.question || '').trim().toLowerCase()
    const rooms = cachedRooms.length > 0 ? cachedRooms : await loadAllRooms()
    const items = rooms
      .filter((r) => r.kind === 'Workspace')
      .flatMap((r) => r.messages.filter((m) => m.eligible === true && m.text.toLowerCase().includes(q)))
      .slice(0, 12)
    return {
      answer: `Ditemukan ${items.length} pesan yang cocok di ruang Workspace.`,
      count: items.length,
      items,
    } satisfies AssistantResult as T
  }

  if (op === 'buddyPlan') {
    return [] as T
  }

  return { ok: true } as T
}
