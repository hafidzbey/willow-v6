import type { EventEnvelope } from '@willow/types'

/**
 * Fan-out transport for realtime events.
 *
 * Abstracted for the same reason every other provider is (§42): the gateway should not know
 * whether it is talking to one process or twenty.
 *
 * `InProcessBroker` is correct for a single node and is what local development uses.
 * `RedisBroker` is required the moment there is more than one API instance, because a socket
 * connected to node A must receive an event produced on node B.
 */
export interface RealtimeBroker {
  readonly name: string
  publish(channel: string, envelope: EventEnvelope): Promise<void>
  subscribe(channel: string, handler: (envelope: EventEnvelope) => void): Promise<() => void>
  close(): Promise<void>
  /** Optional — returns the number of active connections tracked by the broker. */
  connectionCount?(): number | Promise<number>
}

/**
 * Single-process broker.
 *
 * Deliberately not a stub: it is the correct implementation for one node, and it makes the
 * gateway testable without infrastructure. It is *not* correct for a horizontally scaled
 * deployment, and `main.ts` refuses to use it when more than one instance is configured.
 */
export class InProcessBroker implements RealtimeBroker {
  readonly name = 'in-process'
  private readonly handlers = new Map<string, Set<(envelope: EventEnvelope) => void>>()

  async publish(channel: string, envelope: EventEnvelope): Promise<void> {
    for (const handler of this.handlers.get(channel) ?? []) {
      // Isolated so one bad subscriber cannot stop delivery to the others.
      try {
        handler(envelope)
      } catch {
        /* a failing subscriber is not the publisher's problem */
      }
    }
  }

  async subscribe(
    channel: string,
    handler: (envelope: EventEnvelope) => void,
  ): Promise<() => void> {
    const set = this.handlers.get(channel) ?? new Set()
    set.add(handler)
    this.handlers.set(channel, set)

    return () => {
      set.delete(handler)
      if (set.size === 0) this.handlers.delete(channel)
    }
  }

  async close(): Promise<void> {
    this.handlers.clear()
  }
}

/** Channel naming. Subscribers are addressed by conversation, which is the fan-out unit. */
export const channels = {
  conversation: (id: string) => `conv:${id}`,
  user: (id: string) => `user:${id}`,
}
