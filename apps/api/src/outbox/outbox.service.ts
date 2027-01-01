import { Injectable } from '@nestjs/common'
import type { Prisma } from '@willow/database'
import type { ServerEventName, ServerEvents } from '@willow/types'

/**
 * Transactional outbox writer (ADR-0003).
 *
 * The only correct way to use this is inside the same `prisma.$transaction` as the domain
 * change it describes. That is why every method takes a transaction client rather than reaching
 * for the service's own — passing the ambient client would commit the event separately from the
 * change, which is precisely the failure the outbox exists to prevent.
 */
@Injectable()
export class OutboxService {
  /**
   * Records a domain event for publication.
   *
   * Payloads carry identifiers, never Restricted content (§13.3). The publisher fans this out;
   * a client that needs the body fetches it through an authorized endpoint.
   */
  async record<K extends ServerEventName>(
    tx: Prisma.TransactionClient,
    event: {
      type: K
      payload: ServerEvents[K]
      conversationId?: string
      conversationSeq?: number
      organizationId?: string | null
    },
  ): Promise<void> {
    await tx.transactionalOutbox.create({
      data: {
        eventType: event.type,
        schemaVersion: 1,
        conversationId: event.conversationId ?? null,
        conversationSeq: event.conversationSeq ?? null,
        organizationId: event.organizationId ?? null,
        payload: event.payload as Prisma.InputJsonValue,
      },
    })
  }
}
