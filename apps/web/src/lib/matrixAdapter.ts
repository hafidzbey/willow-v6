import {
  MATRIX_EVENTS,
  MATRIX_HOMESERVER_URL,
  WILLOW_MATRIX_EVENTS,
} from './matrixConfig'
import { createUuid, todayWita } from './helpers'
import type {
  AssistantResult,
  ChatMessage,
  ChatRoom,
  DailyPrefs,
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

let syncBatchToken: string | null = null
const roomCache = new Map<string, ChatRoom>()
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
    syncBatchToken = null
    roomCache.clear()
  } else {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    setSavedHomeserver(session.homeserverUrl)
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

async function matrixFetch<T = any>(
  homeserverUrl: string,
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const base = homeserverUrl.replace(/\/+$/, '')
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }
  const res = await fetch(`${base}${path}`, {
    ...options,
    headers,
  })
  const text = await res.text()
  let json: any = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = null
  }
  if (!res.ok) {
    const err = new Error(json?.error || `Matrix HTTP ${res.status}`) as Error & {
      status?: number
      errcode?: string
    }
    err.status = res.status
    err.errcode = json?.errcode
    throw err
  }
  return json as T
}

function buildRoomFromSync(
  roomId: string,
  joined: any,
  myUserId: string
): ChatRoom {
  const existing = roomCache.get(roomId)
  const stateEvents: any[] = joined?.state?.events || []
  const timelineEvents: any[] = joined?.timeline?.events || []
  const allState = [...stateEvents, ...timelineEvents.filter((e) => e.state_key !== undefined)]

  let name = existing?.name || 'Obrolan'
  let kind: RoomKind = existing?.kind || 'Group'
  const usersSet = new Set<string>(existing?.users || [])
  const yesSet = new Set<string>(existing?.yes || [])
  let pinnedIds = new Set<string>()

  // Track tasks stored in id.willow.task state events
  const taskStateMap = new Map<string, any>()

  for (const ev of allState) {
    if (ev.type === MATRIX_EVENTS.ROOM_NAME && ev.content?.name) {
      name = ev.content.name
    } else if (ev.type === WILLOW_MATRIX_EVENTS.ROOM_KIND && ev.content?.kind) {
      kind = ev.content.kind as RoomKind
    } else if (ev.type === MATRIX_EVENTS.ROOM_MEMBER && ev.content?.membership === 'join') {
      if (ev.state_key) usersSet.add(shortUser(ev.state_key))
    } else if (ev.type === MATRIX_EVENTS.ROOM_PINNED && Array.isArray(ev.content?.pinned)) {
      pinnedIds = new Set(ev.content.pinned)
    } else if (ev.type === WILLOW_MATRIX_EVENTS.PRIVACY_MODE) {
      if (ev.content?.mode === 'AI_WORKSPACE') {
        kind = 'Workspace'
        if (Array.isArray(ev.content?.consented)) {
          ev.content.consented.forEach((u: string) => yesSet.add(u))
        }
      }
    } else if (ev.type === WILLOW_MATRIX_EVENTS.TASK && ev.state_key) {
      taskStateMap.set(ev.state_key, ev.content)
    }
  }

  // Fallback room name from other member if DM
  if (name === 'Obrolan' && usersSet.size <= 2) {
    const myShort = shortUser(myUserId)
    const other = [...usersSet].find((u) => u !== myShort)
    if (other) {
      name = `@${other}`
      if (!existing?.kind) kind = 'Personal'
    }
  }

  const msgMap = new Map<string, ChatMessage>()
  for (const m of existing?.messages || []) {
    msgMap.set(m.id, m)
  }

  for (const ev of timelineEvents) {
    if (ev.type === MATRIX_EVENTS.ROOM_MESSAGE && ev.event_id) {
      const text = ev.content?.body || ''
      const taskMeta = taskStateMap.get(ev.event_id)
      msgMap.set(ev.event_id, {
        id: ev.event_id,
        by: shortUser(ev.sender || ''),
        text,
        time: ev.origin_server_ts || Date.now(),
        pinned: pinnedIds.has(ev.event_id),
        eligible: !ev.content?.['id.willow.exclude_ai'],
        reactions: msgMap.get(ev.event_id)?.reactions || [],
        ...(taskMeta || {}),
      })
    } else if (ev.type === MATRIX_EVENTS.REACTION) {
      const rel = ev.content?.['m.relates_to']
      if (rel?.rel_type === 'm.annotation' && rel?.event_id && rel?.key) {
        const target = msgMap.get(rel.event_id)
        if (target) {
          const by = shortUser(ev.sender || '')
          const reactions = [...(target.reactions || [])]
          if (!reactions.some((r) => r.by === by && r.emoji === rel.key)) {
            reactions.push({ by, emoji: rel.key })
          }
          msgMap.set(rel.event_id, { ...target, reactions })
        }
      }
    }
  }

  // Also apply task state updates to existing messages or standalone tasks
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
        by: taskContent.owner || shortUser(myUserId),
        text: taskContent.text,
        time: taskContent.time || Date.now(),
        ...taskContent,
      })
    }
  }

  const messages = [...msgMap.values()].sort((a, b) => a.time - b.time)
  const room: ChatRoom = {
    id: roomId,
    name,
    kind,
    users: [...usersSet],
    yes: [...yesSet],
    seen: existing?.seen || {},
    messages,
    daily: cachedDailyPrefs,
  }
  roomCache.set(roomId, room)
  return room
}

async function performSync(session: MatrixSession): Promise<ChatRoom[]> {
  const qs = new URLSearchParams({
    timeout: '0',
    ...(syncBatchToken ? { since: syncBatchToken } : {}),
  })
  const data = await matrixFetch<any>(
    session.homeserverUrl,
    `/_matrix/client/v3/sync?${qs.toString()}`,
    { method: 'GET' },
    session.accessToken
  )

  if (data.next_batch) {
    syncBatchToken = data.next_batch
  }

  // Auto-join invited rooms so 2-phone chat works seamlessly!
  const invites = data?.rooms?.invite || {}
  for (const invitedRoomId of Object.keys(invites)) {
    await matrixFetch(
      session.homeserverUrl,
      `/_matrix/client/v3/join/${encodeURIComponent(invitedRoomId)}`,
      { method: 'POST', body: JSON.stringify({}) },
      session.accessToken
    ).catch(() => {})
  }

  const joined = data?.rooms?.join || {}
  for (const [roomId, roomData] of Object.entries(joined)) {
    buildRoomFromSync(roomId, roomData, session.userId)
  }

  return [...roomCache.values()]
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
      const who = await matrixFetch<{ user_id: string }>(
        session.homeserverUrl,
        '/_matrix/client/v3/account/whoami',
        { method: 'GET' },
        session.accessToken
      )
      return (who.user_id ? shortUser(who.user_id) : null) as T
    } catch {
      saveSession(null)
      return null as T
    }
  }

  if (op === 'login') {
    const homeserverUrl = String(data.homeserver || getSavedHomeserver())
    const userInput = String(data.name || '').trim()
    const password = String(data.pass || '')
    const res = await matrixFetch<{
      user_id: string
      access_token: string
      device_id?: string
    }>(homeserverUrl, '/_matrix/client/v3/login', {
      method: 'POST',
      body: JSON.stringify({
        type: 'm.login.password',
        identifier: {
          type: 'm.id.user',
          user: userInput,
        },
        password,
        initial_device_display_name: 'Willow v6 Web',
      }),
    })
    saveSession({
      homeserverUrl,
      accessToken: res.access_token,
      userId: res.user_id,
      deviceId: res.device_id,
    })
    return shortUser(res.user_id) as T
  }

  if (op === 'register') {
    const homeserverUrl = String(data.homeserver || getSavedHomeserver())
    const username = String(data.name || '').trim().replace(/^@/, '').split(':')[0]
    const password = String(data.pass || '')
    const body = {
      username,
      password,
      initial_device_display_name: 'Willow v6 Web',
      auth: { type: 'm.login.dummy' },
    }
    try {
      const res = await matrixFetch<{
        user_id: string
        access_token: string
        device_id?: string
      }>(homeserverUrl, '/_matrix/client/v3/register', {
        method: 'POST',
        body: JSON.stringify(body),
      })
      saveSession({
        homeserverUrl,
        accessToken: res.access_token,
        userId: res.user_id,
        deviceId: res.device_id,
      })
      return shortUser(res.user_id) as T
    } catch (err: any) {
      if (err?.status === 401) {
        throw new Error(
          'Homeserver memerlukan verifikasi tambahan (CAPTCHA/Email) untuk registrasi baru. Silakan daftar di homeserver atau gunakan akun yang sudah ada.'
        )
      }
      throw err
    }
  }

  if (op === 'logout') {
    const session = getSession()
    if (session) {
      await matrixFetch(
        session.homeserverUrl,
        '/_matrix/client/v3/logout',
        { method: 'POST', body: JSON.stringify({}) },
        session.accessToken
      ).catch(() => {})
    }
    saveSession(null)
    return true as T
  }

  const session = getSession()
  if (!session) {
    const err = new Error('Sesi berakhir, silakan masuk kembali') as Error & { status?: number }
    err.status = 401
    throw err
  }

  if (op === 'list') {
    const rooms = await performSync(session)
    return rooms as T
  }

  if (op === 'open') {
    const roomId = String(data.id)
    await performSync(session)
    const room = roomCache.get(roomId)
    if (!room) throw new Error('Ruang tidak ditemukan')
    return room as T
  }

  if (op === 'send') {
    const roomId = String(data.id)
    const txnId = String(data.key || createUuid())
    const text = String(data.text || '')
    const isPrivate = Boolean(data.private)
    await matrixFetch(
      session.homeserverUrl,
      `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/${MATRIX_EVENTS.ROOM_MESSAGE}/${encodeURIComponent(txnId)}`,
      {
        method: 'PUT',
        body: JSON.stringify({
          msgtype: 'm.text',
          body: text,
          ...(isPrivate ? { 'id.willow.exclude_ai': true } : {}),
        }),
      },
      session.accessToken
    )
    await performSync(session)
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

    const created = await matrixFetch<{ room_id: string }>(
      session.homeserverUrl,
      '/_matrix/client/v3/createRoom',
      {
        method: 'POST',
        body: JSON.stringify({
          name,
          preset: kind === 'Personal' || kind === 'Private Room' ? 'trusted_private_chat' : 'private_chat',
          is_direct: kind === 'Personal',
          invite: invites,
          initial_state: [
            {
              type: WILLOW_MATRIX_EVENTS.ROOM_KIND,
              state_key: '',
              content: { kind },
            },
          ],
        }),
      },
      session.accessToken
    )
    await performSync(session)
    return created.room_id as T
  }

  if (op === 'react') {
    const roomId = String(data.id)
    const eventId = String(data.mid)
    const emoji = String(data.emoji)
    const txnId = createUuid()
    await matrixFetch(
      session.homeserverUrl,
      `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/${MATRIX_EVENTS.REACTION}/${encodeURIComponent(txnId)}`,
      {
        method: 'PUT',
        body: JSON.stringify({
          'm.relates_to': {
            rel_type: 'm.annotation',
            event_id: eventId,
            key: emoji,
          },
        }),
      },
      session.accessToken
    )
    await performSync(session)
    return true as T
  }

  if (op === 'pin') {
    const roomId = String(data.id)
    const eventId = String(data.mid)
    const pin = Boolean(data.pin)
    const room = roomCache.get(roomId)
    const pinned = new Set(
      (room?.messages || []).filter((m) => m.pinned).map((m) => m.id)
    )
    if (pin) pinned.add(eventId)
    else pinned.delete(eventId)

    await matrixFetch(
      session.homeserverUrl,
      `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/${MATRIX_EVENTS.ROOM_PINNED}`,
      {
        method: 'PUT',
        body: JSON.stringify({ pinned: [...pinned] }),
      },
      session.accessToken
    )
    await performSync(session)
    return true as T
  }

  if (op === 'mark' || op === 'newTask' || op === 'move' || op === 'review' || op === 'step') {
    const roomId = String(data.id)
    const taskId = String(data.mid || data.key || createUuid())
    const room = roomCache.get(roomId)
    const existing = room?.messages.find((m) => m.id === taskId)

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

    await matrixFetch(
      session.homeserverUrl,
      `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/${WILLOW_MATRIX_EVENTS.TASK}/${encodeURIComponent(taskId)}`,
      {
        method: 'PUT',
        body: JSON.stringify(nextTask),
      },
      session.accessToken
    )
    await performSync(session)
    return true as T
  }

  if (op === 'workspace' || op === 'consent') {
    const roomId = String(data.id)
    const room = roomCache.get(roomId)
    const myShort = shortUser(session.userId)
    const yes = new Set(room?.yes || [])
    if (op === 'workspace' || data.allow) yes.add(myShort)
    else yes.delete(myShort)

    await matrixFetch(
      session.homeserverUrl,
      `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/${WILLOW_MATRIX_EVENTS.PRIVACY_MODE}`,
      {
        method: 'PUT',
        body: JSON.stringify({
          mode: 'AI_WORKSPACE',
          consented: [...yes],
        }),
      },
      session.accessToken
    )
    await performSync(session)
    return true as T
  }

  if (op === 'dailyPrefs') {
    cachedDailyPrefs = {
      enabled: Boolean(data.enabled),
      escalate: Boolean(data.escalate),
      start: String(data.start || '21:00'),
      end: String(data.end || '07:00'),
    }
    await matrixFetch(
      session.homeserverUrl,
      `/_matrix/client/v3/user/${encodeURIComponent(session.userId)}/account_data/${WILLOW_MATRIX_EVENTS.DAILY_PREFS}`,
      {
        method: 'PUT',
        body: JSON.stringify(cachedDailyPrefs),
      },
      session.accessToken
    )
    return true as T
  }

  if (op === 'ask') {
    const roomId = String(data.id)
    const q = String(data.q || '').toLowerCase()
    const room = roomCache.get(roomId)
    const items = (room?.messages || []).filter(
      (m) => m.eligible !== false && m.text.toLowerCase().includes(q)
    )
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
    const room = roomCache.get(roomId)
    const proposals: TaskProposal[] = (room?.messages || [])
      .filter((m) => m.eligible !== false && !m.tag && /\b(tolong|cek|buat|kirim|review|siapkan)\b/i.test(m.text))
      .slice(-5)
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
