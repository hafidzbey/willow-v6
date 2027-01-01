import { once } from 'node:events'
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { WebSocket } from 'ws'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { RealtimeGateway } from '../src/realtime/realtime.gateway'
import type { PrismaService } from '../src/prisma/prisma.service'
import type { TokenService } from '../src/auth/token.service'
import type { AuthzService } from '../src/authz/authz.service'
import type { RealtimeBroker } from '../src/realtime/broker'

/**
 * Issue #29 — a failed read while handling a socket frame must not end the process.
 *
 * The socket paths are invoked without `await`:
 *
 *     socket.on('message', () => { void this.onMessage(ready, text) })
 *     this.server.on('connection', (socket, request) => { void this.onConnection(socket, url) })
 *
 * That is the right shape — nothing wants to wait for a frame — but it means the returned promise
 * has no owner. `onConnection` guards only its token check, and `onMessage` guards only its
 * `JSON.parse`. Everything after that runs bare: three `await`s in `onMessage`, one in
 * `deliverToUser`, one in `deliverToConversation`, and the broker subscribe at the end of
 * `onConnection`.
 *
 * Node 20 rejects the process when a rejection reaches the top of the microtask queue unhandled
 * (`--unhandled-rejections=throw` is the default), which is the same outcome as issue #19 — the
 * whole API, not just the socket — reached by a plainer route. #19 needed a deliberately malformed
 * frame; here a single transient database error, on a socket that is already connected and
 * authenticated, is enough.
 *
 * The failing-first signal is the assertion, not a dead test file: this spec listens for
 * `unhandledRejection` itself so the rejection is *observed* rather than fatal. The listener is a
 * measuring instrument, and the invariant it measures — no socket path may leak a rejection — is
 * the one that holds in production, where there is no listener and the process exits.
 */

let port: number

const rejections: unknown[] = []

function observeRejections(reason: unknown): void {
  rejections.push(reason)
}

beforeAll(async () => {
  port = await freePort()
  // Must be set before the first `env()` call: `packages/config` parses the environment once and
  // caches the result.
  process.env.WS_PORT = String(port)
  process.on('unhandledRejection', observeRejections)
})

afterAll(() => {
  process.off('unhandledRejection', observeRejections)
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

/** A session row `sessionIsLive` and the connect check both accept. */
function liveSession(): { revokedAt: null; expiresAt: Date; userId: string } {
  return { revokedAt: null, expiresAt: new Date(Date.now() + 60_000), userId: 'user-1' }
}

const started: RealtimeGateway[] = []
const clients: WebSocket[] = []

interface GatewayOptions {
  /** Called for every session read. Throwing here models a read that fails mid-connection. */
  readSession?: (call: number) => unknown
  /** Called for every broker subscribe. Throwing here models a broker that cannot subscribe. */
  subscribe?: (call: number, channel: string) => Promise<() => void>
}

function startGateway(options: GatewayOptions = {}): RealtimeGateway {
  let reads = 0
  let subscribes = 0

  const prisma = {
    session: {
      findUnique: async () => {
        reads += 1
        return options.readSession ? options.readSession(reads) : liveSession()
      },
    },
  }

  const broker: RealtimeBroker = {
    name: 'stub',
    publish: async () => {},
    subscribe: async (channel: string) => {
      subscribes += 1
      return options.subscribe ? options.subscribe(subscribes, channel) : () => {}
    },
    close: async () => {},
  }

  const gateway = new RealtimeGateway(
    prisma as unknown as PrismaService,
    {
      verifyAccessToken: async () => ({ sub: 'user-1', sid: 'session-1' }),
    } as unknown as TokenService,
    { check: async () => ({ allowed: true }) } as unknown as AuthzService,
    broker,
  )

  gateway.onModuleInit()
  started.push(gateway)
  return gateway
}

async function connectAndSubscribe(): Promise<void> {
  const client = new WebSocket(`ws://127.0.0.1:${port}/?token=test-token`)
  clients.push(client)

  await once(client, 'open')
  client.send(
    JSON.stringify({ type: 'conversation.subscribe', payload: { conversationId: 'conversation-1' } }),
  )

  // Long enough for authentication, the frame, and every handler it reaches to settle.
  await settle()
}

/** Lets the event loop drain rather than racing the handler. */
async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 250))
}

afterEach(() => {
  for (const client of clients.splice(0)) client.terminate()
  for (const gateway of started.splice(0)) void gateway.onModuleDestroy()
  rejections.length = 0
})

describe('unhandled rejections on the socket path', () => {
  it('a session read that fails while handling a frame is not an unhandled rejection', async () => {
    // First read authenticates the connection; the second is `sessionIsLive` from `onMessage`.
    startGateway({
      readSession: (call) => {
        if (call === 1) return liveSession()
        throw new Error('database is down')
      },
    })

    await connectAndSubscribe()

    expect(rejections).toEqual([])
  })

  it('a broker that cannot subscribe on connect is not an unhandled rejection', async () => {
    // The first subscribe is the per-user channel at the tail of `onConnection`.
    startGateway({
      subscribe: async () => {
        throw new Error('broker unavailable')
      },
    })

    await connectAndSubscribe()

    expect(rejections).toEqual([])
  })

  it('a broker that cannot subscribe to a conversation is not an unhandled rejection', async () => {
    // The first subscribe is the per-user channel; the second is the conversation, from `onMessage`.
    startGateway({
      subscribe: async (call) => {
        if (call === 1) return () => {}
        throw new Error('broker unavailable')
      },
    })

    await connectAndSubscribe()

    expect(rejections).toEqual([])
  })

  it('a frame that fails does not stop the gateway serving other sockets', async () => {
    // Fails on the second read only: the first authenticates a socket, the second belongs to the
    // frame that must fail, and the third belongs to the client that connects afterwards.
    startGateway({
      readSession: (call) => {
        if (call === 2) throw new Error('database is down')
        return liveSession()
      },
    })

    await connectAndSubscribe()
    expect(rejections).toEqual([])

    const next = new WebSocket(`ws://127.0.0.1:${port}/?token=test-token`)
    clients.push(next)
    await once(next, 'open')

    expect(next.readyState).toBe(WebSocket.OPEN)
  })
})
