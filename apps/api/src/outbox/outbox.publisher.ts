import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common'
import type { EventEnvelope, ServerEventName, ServerEvents } from '@willow/types'
import { PrismaService } from '../prisma/prisma.service'
import { channels, type RealtimeBroker } from '../realtime/broker'
import { REALTIME_BROKER } from '../realtime/tokens'

const BATCH_SIZE = 100
const POLL_INTERVAL_MS = 250
const MAX_ATTEMPTS = 8

/**
 * Publishes committed domain events (ADR-0003).
 *
 * This is the only path from a committed write to a realtime event. It polls rather than
 * listens because a poll cannot miss a row: an event written while the publisher was down is
 * picked up on the next tick, whereas a missed notification is gone forever.
 *
 * Delivery is **at-least-once**. A crash between broadcasting and marking published will
 * re-send, which is why every envelope carries an `eventId` for clients to deduplicate.
 * At-most-once would mean losing messages, and losing a message is the failure §1.2 says AI
 * cannot compensate for.
 */
@Injectable()
export class OutboxPublisher implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxPublisher.name)
  private timer: NodeJS.Timeout | undefined
  private running = false
  private stopped = false

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REALTIME_BROKER) private readonly broker: RealtimeBroker,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.tick(), POLL_INTERVAL_MS)
    this.logger.log(`Outbox publisher started on the ${this.broker.name} broker`)
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true
    if (this.timer) clearInterval(this.timer)
  }

  /** Exposed so tests can drive a cycle deterministically instead of waiting on the timer. */
  async tick(): Promise<number> {
    if (this.running || this.stopped) return 0
    this.running = true

    try {
      const pending = await this.prisma.transactionalOutbox.findMany({
        where: { status: 'PENDING', availableAt: { lte: new Date() } },
        orderBy: [{ conversationSeq: 'asc' }, { createdAt: 'asc' }],
        take: BATCH_SIZE,
      })

      let published = 0

      for (const row of pending) {
        try {
          const envelope: EventEnvelope = {
            eventId: row.id,
            type: row.eventType as ServerEventName,
            schemaVersion: row.schemaVersion,
            serverTime: row.createdAt.toISOString(),
            ...(row.conversationId ? { conversationId: row.conversationId } : {}),
            ...(row.conversationSeq === null ? {} : { conversationSeq: row.conversationSeq }),
            payload: row.payload as unknown as ServerEvents[ServerEventName],
          }

          const channel = row.conversationId
            ? channels.conversation(row.conversationId)
            : channels.user(String((row.payload as Record<string, unknown>).userId ?? ''))

          await this.broker.publish(channel, envelope)

          await this.prisma.transactionalOutbox.update({
            where: { id: row.id },
            data: { status: 'PUBLISHED', publishedAt: new Date() },
          })

          published += 1
        } catch (error) {
          await this.recordFailure(row.id, row.attempts, (error as Error).message)
        }
      }

      return published
    } catch (error) {
      // A stalled publisher is a silent outage, so it is logged at error level and is expected
      // to alert in a deployed environment (§10.3 observability).
      this.logger.error(`Outbox tick failed: ${(error as Error).message}`)
      return 0
    } finally {
      this.running = false
    }
  }

  private async recordFailure(id: string, attempts: number, message: string): Promise<void> {
    const next = attempts + 1
    const giveUp = next >= MAX_ATTEMPTS

    // Exponential backoff so a broker outage does not become a tight retry loop.
    const delayMs = Math.min(30_000, 2 ** next * 100)

    await this.prisma.transactionalOutbox.update({
      where: { id },
      data: {
        attempts: next,
        lastError: message.slice(0, 400),
        status: giveUp ? 'FAILED' : 'PENDING',
        availableAt: new Date(Date.now() + delayMs),
      },
    })

    if (giveUp) {
      this.logger.error(`Outbox event ${id} failed permanently after ${next} attempts`)
    }
  }
}
