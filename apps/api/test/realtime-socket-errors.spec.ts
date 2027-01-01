import { once } from 'node:events'
import { createServer, createConnection } from 'node:net'
import type { AddressInfo, Socket } from 'node:net'
import { Logger } from '@nestjs/common'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { RealtimeGateway } from '../src/realtime/realtime.gateway'
import type { PrismaService } from '../src/prisma/prisma.service'
import type { TokenService } from '../src/auth/token.service'
import type { AuthzService } from '../src/authz/authz.service'
import type { RealtimeBroker } from '../src/realtime/broker'

/**
 * Issue #19 — one malformed frame from an anonymous client must not take the API down.
 *
 * `ws` emits `error` on the **WebSocket** when its protocol receiver rejects a frame, and Node throws
 * when an `error` event has no listener. `onConnection` listened for `message` and `close` and never
 * `error`, and the receiver is live from the moment the upgrade completes — so the frame did not have
 * to be authentic. About twenty bytes from anyone who could reach the port ended the process: HTTP,
 * `/health`, every other socket, every request in flight.
 *
 * Failing-first: with no listener the error is unhandled and this file dies rather than failing an
 * assertion.
 *
 * The token check never settles, so the socket is still open when the bad frame is processed. With a
 * stub that rejects immediately the socket would already be closing, `ws` would never reach the
 * receiver, and the test would pass without testing anything.
 */

let port: number

beforeAll(async () => {
  port = await freePort()
  // Must be published before the first `env()` call: `packages/config` parses the environment once
  // and caches it.
  process.env.WS_PORT = String(port)
})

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

const started: RealtimeGateway[] = []
const clients: Socket[] = []

function startGateway(): RealtimeGateway {
  const gateway = new RealtimeGateway(
    {} as unknown as PrismaService,
    { verifyAccessToken: () => new Promise(() => {}) } as unknown as TokenService,
    {} as unknown as AuthzService,
    { name: 'in-process' } as unknown as RealtimeBroker,
  )

  started.push(gateway)
  gateway.onModuleInit()
  return gateway
}

/** A plain TCP client that completes the WebSocket handshake, so nothing is client-library-shaped. */
async function handshake(): Promise<Socket> {
  const socket = createConnection({ port })
  clients.push(socket)
  await once(socket, 'connect')

  socket.write(
    'GET /?token=x HTTP/1.1\r\n' +
      `Host: 127.0.0.1:${port}\r\n` +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n' +
      'Sec-WebSocket-Version: 13\r\n\r\n',
  )

  const [first] = (await once(socket, 'data')) as [Buffer]
  expect(first.toString('latin1')).toContain('101')
  return socket
}

/** A text frame, masked as a client frame must be, whose payload is not valid UTF-8. */
const MALFORMED_FRAME = Buffer.from([0x81, 0x82, 0x00, 0x00, 0x00, 0x00, 0xff, 0xfe])

const settle = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms))

function captureWarnings(): string[] {
  const messages: string[] = []
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(((message: unknown) => {
    messages.push(String(message))
  }) as never)
  return messages
}

describe('the realtime gateway when a client sends a frame the protocol rejects', () => {
  afterEach(async () => {
    for (const client of clients.splice(0)) client.destroy()
    for (const gateway of started.splice(0)) await gateway.onModuleDestroy()
    vi.restoreAllMocks()
  })

  it('survives it, logs it, and keeps accepting connections', async () => {
    const warnings = captureWarnings()
    startGateway()

    const attacker = await handshake()
    attacker.write(MALFORMED_FRAME)
    await settle()

    // The process is still here — that is the whole point. With no listener there is no next line.
    expect(warnings.join('\n')).toContain('rejected frame')

    // And the listener is still serving: a second, ordinary client still completes its upgrade.
    const healthy = await handshake()
    expect(healthy.destroyed).toBe(false)
  })
})
