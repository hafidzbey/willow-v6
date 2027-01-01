import { once } from 'node:events'
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { WebSocket } from 'ws'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { EventEnvelope } from '@willow/types'
import { channels, InProcessBroker } from '../src/realtime/broker'
import { RealtimeGateway } from '../src/realtime/realtime.gateway'
import type { PrismaService } from '../src/prisma/prisma.service'
import type { TokenService } from '../src/auth/token.service'
import type { AuthzService } from '../src/authz/authz.service'

/**
 * Issue #41 — a refused `conversation.subscribe` must not impersonate `security.session_revoked`.
 *
 * A client that honours `security.session_revoked` as a sign-out was being logged out whenever it
 * asked to subscribe to a room it could not read, even though both its session and its socket
 * remained live. The gateway must instead emit `conversation.subscription_refused` and keep the
 * socket serving other rooms, reserving `security.session_revoked` + close(4401) for sessions that
 * actually ended.
 */

let port: number

beforeAll(async () => {
  port = await freePort()
  process.env.WS_PORT = String(port)
})

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, () => {
      const { port: chosen } = probe.address() as AddressInfo
      probe.close(() => resolve(chosen))
    })
  })
}

const started: RealtimeGateway[] = []
const clients: WebSocket[] = []

interface Harness {
  gateway: RealtimeGateway
  broker: InProcessBroker
  revokeSession: () => void
}

function startGateway(allowedRooms: Set<string>): Harness {
  let sessionRevokedAt: Date | null = null
  const broker = new InProcessBroker()

  const prisma = {
    session: {
      findUnique: async () => ({
        revokedAt: sessionRevokedAt,
        expiresAt: new Date(Date.now() + 60_000),
        userId: 'user-a',
      }),
    },
  }

  const authz = {
    check: async (_actor: unknown, _action: string, resource: { conversationId?: string }) => ({
      allowed: Boolean(resource.conversationId && allowedRooms.has(resource.conversationId)),
    }),
  }

  const gateway = new RealtimeGateway(
    prisma as unknown as PrismaService,
    {
      verifyAccessToken: async () => ({ sub: 'user-a', sid: 'session-a' }),
    } as unknown as TokenService,
    authz as unknown as AuthzService,
    broker,
  )

  gateway.onModuleInit()
  started.push(gateway)

  return {
    gateway,
    broker,
    revokeSession: () => {
      sessionRevokedAt = new Date()
    },
  }
}

async function connectSocket(): Promise<{
  ws: WebSocket
  frames: EventEnvelope[]
  closed: Promise<{ code: number; reason: string }>
}> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/?token=valid`)
  clients.push(ws)
  const frames: EventEnvelope[] = []
  ws.on('message', (raw) => {
    frames.push(JSON.parse(raw.toString()) as EventEnvelope)
  })
  const closed = new Promise<{ code: number; reason: string }>((resolve) => {
    ws.once('close', (code, reason) => resolve({ code, reason: reason.toString() }))
  })
  await once(ws, 'open')
  return { ws, frames, closed }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

describe('RealtimeGateway subscription refusal (#41)', () => {
  afterEach(async () => {
    for (const ws of clients.splice(0)) ws.close()
    for (const gateway of started.splice(0)) await gateway.onModuleDestroy()
  })

  it('answers a forbidden subscribe with conversation.subscription_refused and keeps the socket alive', async () => {
    const allowedRoom = '11111111-1111-4111-8111-111111111111'
    const forbiddenRoom = '22222222-2222-4222-8222-222222222222'
    const { broker } = startGateway(new Set([allowedRoom]))

    const client = await connectSocket()
    client.ws.send(
      JSON.stringify({ type: 'conversation.subscribe', payload: { conversationId: allowedRoom } }),
    )
    client.ws.send(
      JSON.stringify({ type: 'conversation.subscribe', payload: { conversationId: forbiddenRoom } }),
    )
    await wait(150)

    expect(client.frames).toHaveLength(1)
    expect(client.frames[0]?.type).toBe('conversation.subscription_refused')
    expect(client.frames[0]?.conversationId).toBe(forbiddenRoom)
    expect(client.frames[0]?.payload).toEqual({
      conversationId: forbiddenRoom,
      reason: 'not permitted',
    })
    expect(client.frames.some((f) => f.type === 'security.session_revoked')).toBe(false)
    expect(client.ws.readyState).toBe(WebSocket.OPEN)

    // The socket still delivers events for rooms the caller is permitted to read.
    await broker.publish(channels.conversation(allowedRoom), {
      eventId: 'evt-1',
      type: 'message.created',
      schemaVersion: 1,
      serverTime: new Date().toISOString(),
      conversationId: allowedRoom,
      conversationSeq: 1,
      payload: {
        conversationId: allowedRoom,
        messageId: '33333333-3333-4333-8333-333333333333',
        senderId: 'user-b',
      },
    })
    await wait(100)

    expect(client.frames.some((f) => f.type === 'message.created' && f.conversationId === allowedRoom)).toBe(true)
  })

  it('still emits security.session_revoked and closes with 4401 when the session itself is revoked', async () => {
    const allowedRoom = '11111111-1111-4111-8111-111111111111'
    const { revokeSession } = startGateway(new Set([allowedRoom]))

    const client = await connectSocket()
    await wait(80)
    revokeSession()

    client.ws.send(
      JSON.stringify({ type: 'conversation.subscribe', payload: { conversationId: allowedRoom } }),
    )

    const { code } = await client.closed
    expect(code).toBe(4401)
    expect(client.frames.some((f) => f.type === 'security.session_revoked')).toBe(true)
    expect(client.frames.some((f) => f.type === 'conversation.subscription_refused')).toBe(false)
  })
})
