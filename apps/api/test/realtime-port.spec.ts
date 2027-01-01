import { once } from 'node:events'
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { Logger } from '@nestjs/common'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { WebSocketServer } from 'ws'
import { RealtimeGateway } from '../src/realtime/realtime.gateway'
import type { PrismaService } from '../src/prisma/prisma.service'
import type { TokenService } from '../src/auth/token.service'
import type { AuthzService } from '../src/authz/authz.service'
import type { RealtimeBroker } from '../src/realtime/broker'

/**
 * Issue #12 — a taken websocket port must not kill the process with an unhandled error.
 *
 * `ws` reports a failure to bind as an `error` *event*, and Node throws when an `error` event has no
 * listener. The gateway listened for `connection` and nothing else, so a second instance on an
 * occupied `WS_PORT` ended with `throw er; // Unhandled 'error' event` and a raw stack — after Nest
 * had already logged that the application had started.
 *
 * Failing-first in the most literal sense: with no handler the error is unhandled and this file dies
 * rather than failing an assertion. `process.exit` is stubbed because exiting is the production
 * behaviour; what is under test is that it says why first.
 *
 * One port for the whole file, chosen and published before the first `env()` call, because
 * `packages/config` parses the environment once and caches it — a per-test port would silently keep
 * using the first one.
 */

let port: number

beforeAll(async () => {
  port = await freePort()
  process.env.WS_PORT = String(port)
})

/** Binds port 0 to let the kernel choose, then releases it. */
async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, () => {
      const { port: chosen } = probe.address() as AddressInfo
      probe.close(() => resolve(chosen))
    })
  })
}

/** Every gateway a test started, so its server is closed before the next one. */
const started: RealtimeGateway[] = []

function startGateway(): RealtimeGateway {
  const gateway = new RealtimeGateway(
    {} as unknown as PrismaService,
    {} as unknown as TokenService,
    {} as unknown as AuthzService,
    { name: 'in-process' } as unknown as RealtimeBroker,
  )

  started.push(gateway)
  gateway.onModuleInit()
  return gateway
}

function capture(level: 'log' | 'error'): string[] {
  const messages: string[] = []
  vi.spyOn(Logger.prototype, level).mockImplementation(((message: unknown) => {
    messages.push(String(message))
  }) as never)
  return messages
}

/** Holds the port so the next bind on it fails, exactly as a second API instance would. */
async function occupy(): Promise<WebSocketServer> {
  const occupant = new WebSocketServer({ port })
  await once(occupant, 'listening')
  return occupant
}

const close = (server: WebSocketServer) =>
  new Promise<void>((resolve) => server.close(() => resolve()))

const settle = () => new Promise((resolve) => setTimeout(resolve, 300))

describe('the realtime gateway when its port is already taken', () => {
  afterEach(async () => {
    for (const gateway of started.splice(0)) await gateway.onModuleDestroy()
    vi.restoreAllMocks()
  })

  it('names the port, says what to do, and exits — rather than crashing unhandled', async () => {
    const occupant = await occupy()

    const errors = capture('error')
    const exitCodes: number[] = []
    vi.spyOn(process, 'exit').mockImplementation(((code?: number | string | null) => {
      exitCodes.push(Number(code ?? 0))
      return undefined as never
    }) as typeof process.exit)

    startGateway()

    // The bind fails asynchronously, so the handler runs after `onModuleInit` returns.
    await vi.waitFor(() => expect(exitCodes.length).toBeGreaterThan(0), { timeout: 5_000 })

    const reported = errors.join('\n')
    expect(reported).toContain(String(port))
    expect(reported).toContain('already in use')
    expect(reported).toContain('lsof')
    expect(exitCodes[0]).toBe(1)

    await close(occupant)
  })

  it('does not claim to be listening while it is not', async () => {
    // The line was written unconditionally, immediately after the constructor, which is why the
    // last thing in the log on a taken port said the gateway was listening.
    const occupant = await occupy()

    const announcements = capture('log')
    capture('error')
    vi.spyOn(process, 'exit').mockImplementation((() => undefined as never) as typeof process.exit)

    startGateway()
    await settle()

    expect(announcements.join('\n')).not.toContain('listening on port')

    await close(occupant)
  })

  it('still announces the port once the bind succeeds', async () => {
    const announcements = capture('log')

    startGateway()

    await vi.waitFor(() => expect(announcements.length).toBeGreaterThan(0), { timeout: 5_000 })
    expect(announcements.join('\n')).toContain(`listening on port ${port}`)
  })
})
