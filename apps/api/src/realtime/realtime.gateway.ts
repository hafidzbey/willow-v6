import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common'
import { WebSocketServer, type WebSocket } from 'ws'
import type { ClientEventName, EventEnvelope } from '@willow/types'
import { env } from '@willow/config'
import { PrismaService } from '../prisma/prisma.service'
import { TokenService } from '../auth/token.service'
import { AuthzService } from '../authz/authz.service'
import { channels, type RealtimeBroker } from './broker'
import { REALTIME_BROKER } from './tokens'

/**
 * The client messages this gateway answers.
 *
 * Exported so a test can hold it against `CLIENT_EVENT_NAMES` in `@willow/types`. The contract
 * declared three more — `typing.set`, `receipt.advance`, `sync.request` — and `onMessage`'s
 * `default: return` discarded them without a reply. A client could not tell that from a slow
 * network, and nothing in the repository could tell either: the gateway and the contract were
 * both hand-written lists that nobody compared.
 */
export const SERVED_CLIENT_MESSAGES = [
  'conversation.subscribe',
  'conversation.unsubscribe',
] as const

/**
 * Declared in the shared contract, deliberately not served over the socket, with the reason.
 *
 * Silently accepting a frame is worse than refusing it, so every remaining name is accounted for
 * here rather than left to the `default` branch.
 */
export const UNSERVED_CLIENT_MESSAGES: Record<
  Exclude<ClientEventName, (typeof SERVED_CLIENT_MESSAGES)[number]>,
  string
> = {
  'receipt.advance':
    'Served over HTTP: POST /conversations/{id}/receipts. Monotonic and authorized on every call.',
  'sync.request':
    'Served over HTTP: GET /conversations/{id}/events?sinceSeq=. Replay does not depend on a socket being open.',
  'typing.set': 'Not implemented. Typing and presence are M2/M3 work (docs/FEATURES.md).',
}

interface Connection {
  socket: WebSocket
  userId: string
  sessionId: string
  /** Channel → unsubscribe function, so a removal can tear down exactly one subscription. */
  subscriptions: Map<string, () => void>
  /** Conversations already revoked on this socket, so it is told once rather than per event. */
  revoked: Set<string>
  /** Set once the session behind this socket is found dead, so it is cut off once, not per event. */
  sessionRevoked: boolean
}

/**
 * WebSocket gateway (§12.3, ADR-0003).
 *
 * Three authorization moments, not one:
 *
 *   1. **On connect** — the access token is verified and the session confirmed live.
 *   2. **On every subscribe, and again when membership changes** — a socket that was authorized
 *      an hour ago is not evidence of anything now. §13.2 lists "WebSocket session not revoked
 *      after membership removal" as a threat to test explicitly, and this is where it is closed.
 *   3. **On every delivery, for the session as well as the membership** — because the two are
 *      revoked independently. Signing a phone out remotely ends the *session* and leaves the
 *      membership untouched, so a gateway that only re-checked membership kept sending to that
 *      phone while the HTTP API was answering 401 for the very same token.
 *
 * Payloads carry identifiers only. A client that needs message content fetches it through the
 * HTTP API, where the tenant filter runs again.
 */
@Injectable()
export class RealtimeGateway implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RealtimeGateway.name)
  private server: WebSocketServer | undefined
  private readonly connections = new Set<Connection>()

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly authz: AuthzService,
    @Inject(REALTIME_BROKER) private readonly broker: RealtimeBroker,
  ) {}

  onModuleInit(): void {
    const port = env().WS_PORT

    this.server = new WebSocketServer({ port })

    // `ws` reports a failure to bind as an `error` *event*, not as a throw, and Node throws when an
    // `error` event has no listener. A taken port therefore ended the process with an unhandled
    // exception and a raw stack — after Nest had already logged that the application had started,
    // so the last line an operator read said success. The message named no port and no cause, which
    // makes a port conflict look like a defect in this gateway.
    //
    // The process still refuses to start: realtime delivery is not optional, so half a server is
    // worse than none. What changes is that it says so.
    this.server.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') {
        this.logger.error(
          `Cannot start the realtime gateway: port ${port} is already in use by another process ` +
            `(EADDRINUSE). Realtime delivery is not optional, so the API will not start without ` +
            `it and this process is now exiting. Find the other process with ` +
            `\`lsof -i tcp:${port}\` and stop it, or start this one on free ports.`,
        )
        process.exit(1)
      }

      this.logger.error(
        `The realtime gateway failed to bind port ${port}: ${error.message}. ` +
          `Realtime delivery is not optional, so this process is exiting rather than starting ` +
          `without it.`,
      )
      process.exit(1)
    })

    this.server.on('connection', (socket, request) => {
      this.detach('socket setup', () =>
        this.onConnection(socket, request.url ?? '', request.headers.authorization),
      )
    })

    // Announced when the bind has actually succeeded, not when it has been attempted. The line used
    // to be written unconditionally, immediately after the constructor, which is why the last thing
    // in the log on a taken port said the gateway was listening.
    this.server.on('listening', () => {
      this.logger.log(`Realtime gateway listening on port ${port} (${this.broker.name} broker)`)
    })
  }

  async onModuleDestroy(): Promise<void> {
    for (const connection of this.connections) {
      for (const unsubscribe of connection.subscriptions.values()) unsubscribe()
      connection.socket.close(1001, 'server shutting down')
    }
    this.connections.clear()
    this.server?.close()
  }

  /**
   * Starts a socket path without awaiting it, and owns the rejection.
   *
   * Every socket path is fire-and-forget: `ws` emits events, its listeners cannot be async, and
   * nothing wants to wait for a frame. That leaves the returned promise with no owner, so an
   * exception anywhere inside it — `sessionIsLive`, `authz.check`, `broker.subscribe` — reaches the
   * top of the microtask queue with no handler, and Node ends the process for that. One transient
   * database error on one already-authenticated socket would take the HTTP API, every other socket,
   * and every request in flight with it (issue #29).
   *
   * Losing the work is not the same as losing the socket: the session and the membership are
   * re-checked on the next frame, so a client that loses one never receives anything it should not
   * have and can retry.
   *
   * Called synchronously on purpose. `onConnection` attaches its `message` handler before its first
   * `await`, and deferring the start by even a microtask would reopen the window where a frame sent
   * immediately after `open` is dropped.
   */
  private detach(label: string, work: () => Promise<void>): void {
    work().catch((error: unknown) => {
      this.logger.error(`${label} failed: ${error instanceof Error ? error.message : String(error)}`)
    })
  }

  private async onConnection(
    socket: WebSocket,
    url: string,
    authorizationHeader?: string,
  ): Promise<void> {
    // Attached first — before the token check, before any await, before anything else.
    //
    // `ws` emits `error` on the WebSocket when the protocol receiver rejects a frame: invalid UTF-8
    // in a text frame, an unknown opcode, a bad length. Node throws when an `error` event has no
    // listener, so one malformed frame ended the entire process — HTTP, `/health`, every other
    // socket, and every request in flight with it.
    //
    // Nothing about that frame has to be authentic. It costs the sender about twenty bytes and no
    // credentials, and anyone who can reach the port can send it, so a single client could take the
    // API down. A bad frame is that client's problem: it is logged, and the server carries on.
    // `ws` is already closing that socket by the time this runs, and the `close` handler below
    // removes it from `connections`.
    socket.on('error', (error: Error) => {
      this.logger.warn(`Realtime socket closed after a rejected frame: ${error.message}`)
    })

    const bearerMatch = authorizationHeader?.match(/^Bearer\s+(.+)$/i)
    const token =
      bearerMatch?.[1]?.trim() || new URLSearchParams(url.split('?')[1] ?? '').get('token')

    if (!token) {
      socket.close(4401, 'token required')
      return
    }

    // The message handler is attached synchronously, before any await.
    //
    // A client that sends `conversation.subscribe` immediately after `open` — which is the
    // normal thing to do — would otherwise have that frame dropped, because authentication
    // takes a token verification and a database read, and `ws` does not buffer for a listener
    // that does not exist yet. The subscription silently never happens and the socket receives
    // nothing, intermittently, depending on latency.
    const pending: string[] = []
    let ready: Connection | null = null

    socket.on('message', (raw) => {
      const text = raw.toString()
      if (ready) {
        // Captured because `ready` is assigned once authentication completes, so the narrowing
        // above does not survive into the callback.
        const authenticated = ready
        this.detach('client frame', () => this.onMessage(authenticated, text))
      } else {
        pending.push(text)
      }
    })

    let connection: Connection

    try {
      const claims = await this.tokens.verifyAccessToken(token)

      // A valid signature is not enough — the session must still be live, or a revoked device
      // keeps its socket until the access token expires.
      const session = await this.prisma.session.findUnique({
        where: { id: claims.sid },
        select: { revokedAt: true, expiresAt: true, userId: true },
      })

      if (
        !session ||
        session.userId !== claims.sub ||
        session.revokedAt !== null ||
        session.expiresAt.getTime() <= Date.now()
      ) {
        socket.close(4401, 'session is not active')
        return
      }

      connection = {
        socket,
        userId: claims.sub,
        sessionId: claims.sid,
        subscriptions: new Map(),
        revoked: new Set(),
        sessionRevoked: false,
      }
      this.connections.add(connection)
    } catch {
      socket.close(4401, 'invalid token')
      return
    }

    socket.on('close', () => {
      for (const unsubscribe of connection.subscriptions.values()) unsubscribe()
      this.connections.delete(connection)
    })

    // Everything below runs unowned, so a failure here would otherwise leave a socket that is
    // authenticated, held in `connections`, and subscribed to nothing: a client that looks
    // connected and will never be sent an event. Closing it makes the client reconnect and try
    // again.
    try {
      // Own channel: session revocation and anything addressed to the person rather than a room.
      // Checked for a live session too, since this path has no membership check to lean on.
      const stop = await this.broker.subscribe(channels.user(connection.userId), (envelope) => {
        this.detach('user delivery', () => this.deliverToUser(connection, envelope))
      })
      connection.subscriptions.set(channels.user(connection.userId), stop)

      // Authentication is complete; drain anything that arrived while it was in flight.
      ready = connection
      for (const text of pending.splice(0)) {
        await this.onMessage(connection, text)
      }
    } catch (error) {
      this.logger.error(
        `Socket setup failed, closing the connection: ${error instanceof Error ? error.message : String(error)}`,
      )
      this.connections.delete(connection)
      socket.close(1011, 'server error')
    }
  }

  private async onMessage(connection: Connection, raw: string): Promise<void> {
    let parsed: { type?: string; payload?: Record<string, unknown> }

    try {
      parsed = JSON.parse(raw) as typeof parsed
    } catch {
      return
    }

    const conversationId = String(parsed.payload?.conversationId ?? '')

    switch (parsed.type) {
      case 'conversation.subscribe': {
        if (!conversationId) return

        // A socket that outlived its session cannot be allowed to grow new subscriptions.
        if (!(await this.sessionIsLive(connection))) {
          this.cutOff(connection, 'session revoked')
          return
        }

        // Authorized here, every time. A client asking to subscribe proves nothing.
        const decision = await this.authz.check(
          { userId: connection.userId, sessionId: connection.sessionId },
          'conversation.read',
          { kind: 'conversation', conversationId },
        )

        if (!decision.allowed) {
          this.send(connection, {
            eventId: 'local',
            type: 'conversation.subscription_refused',
            schemaVersion: 1,
            serverTime: new Date().toISOString(),
            conversationId,
            payload: { conversationId, reason: 'not permitted' },
          })
          return
        }

        const channel = channels.conversation(conversationId)
        if (connection.subscriptions.has(channel)) return

        const stop = await this.broker.subscribe(channel, (envelope) => {
          this.detach('conversation delivery', () =>
            this.deliverToConversation(connection, conversationId, envelope),
          )
        })
        connection.subscriptions.set(channel, stop)
        return
      }

      case 'conversation.unsubscribe': {
        const channel = channels.conversation(conversationId)
        connection.subscriptions.get(channel)?.()
        connection.subscriptions.delete(channel)
        return
      }

      default:
        // An unrecognised frame is either a client bug or a protocol version from the future, and
        // neither is worth a reply. Everything the shared contract declares is either handled
        // above or named in `UNSERVED_CLIENT_MESSAGES` with a reason — a test holds the three
        // lists together, so nothing can be declared and then quietly ignored.
        return
    }
  }

  /**
   * Re-checks membership at delivery time.
   *
   * The subscription was authorized when it was created; this closes the window between a
   * removal and the socket being torn down. A removed member's very next event is a revocation,
   * not the content they were about to receive.
   */
  private async deliverToConversation(
    connection: Connection,
    conversationId: string,
    envelope: EventEnvelope,
  ): Promise<void> {
    // Session before membership, because a revoked session is the stronger fact: nobody holding
    // that session may be sent anything, whether or not they are still in the room.
    if (!(await this.sessionIsLive(connection))) {
      this.cutOff(connection, 'session revoked')
      return
    }

    const decision = await this.authz.check(
      { userId: connection.userId, sessionId: connection.sessionId },
      'conversation.read',
      { kind: 'conversation', conversationId },
    )

    if (!decision.allowed) {
      const channel = channels.conversation(conversationId)
      connection.subscriptions.get(channel)?.()
      connection.subscriptions.delete(channel)

      // Several events can be in flight when membership ends. Tell the client once; repeating
      // it adds noise without adding information.
      if (connection.revoked.has(conversationId)) return
      connection.revoked.add(conversationId)

      this.send(connection, {
        eventId: 'local',
        type: 'security.session_revoked',
        schemaVersion: 1,
        serverTime: new Date().toISOString(),
        payload: { userId: connection.userId, sessionId: connection.sessionId, reason: 'membership ended' },
      })
      return
    }

    this.deliver(connection, envelope)
  }

  /** The personal channel carries no membership question, so only the session is re-checked. */
  private async deliverToUser(connection: Connection, envelope: EventEnvelope): Promise<void> {
    if (!(await this.sessionIsLive(connection))) {
      this.cutOff(connection, 'session revoked')
      return
    }

    this.deliver(connection, envelope)
  }

  /**
   * Whether the session behind this socket is still one the server would hand a token to.
   *
   * One primary-key read, on a path that already performs a multi-table membership check. The
   * session was verified at connect and then never again, which is why a remote sign-out left the
   * socket running: revoking a session changes no membership, so every check that ran afterwards
   * kept passing.
   */
  private async sessionIsLive(connection: Connection): Promise<boolean> {
    const session = await this.prisma.session.findUnique({
      where: { id: connection.sessionId },
      select: { revokedAt: true, expiresAt: true, userId: true },
    })

    return (
      session !== null &&
      session.userId === connection.userId &&
      session.revokedAt === null &&
      session.expiresAt.getTime() > Date.now()
    )
  }

  /**
   * Tells the client why it is being disconnected, then disconnects it.
   *
   * The order matters: close first and a client can only guess, which for a revoke looks the same
   * as a flaky network and gets retried. Said once per socket rather than once per event — the
   * events already in flight when the session died would otherwise produce a burst of identical
   * notices.
   */
  private cutOff(connection: Connection, reason: string): void {
    if (connection.sessionRevoked) return
    connection.sessionRevoked = true

    this.send(connection, {
      eventId: 'local',
      type: 'security.session_revoked',
      schemaVersion: 1,
      serverTime: new Date().toISOString(),
      payload: {
        userId: connection.userId,
        sessionId: connection.sessionId,
        reason,
      },
    })

    for (const unsubscribe of connection.subscriptions.values()) unsubscribe()
    connection.subscriptions.clear()
    this.connections.delete(connection)
    connection.socket.close(4401, 'session is not active')
  }

  private deliver(connection: Connection, envelope: EventEnvelope): void {
    this.send(connection, envelope)
  }

  private send(connection: Connection, envelope: EventEnvelope): void {
    if (connection.socket.readyState !== connection.socket.OPEN) return
    connection.socket.send(JSON.stringify(envelope))
  }

  /** Test and operational visibility. */
  get connectionCount(): number {
    return this.connections.size
  }
}
