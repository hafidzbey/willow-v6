import { Injectable, Logger } from '@nestjs/common'
import type { Prisma } from '@willow/database'
import { PrismaService } from '../prisma/prisma.service'

export type InvalidationReason =
  | 'message_edited'
  | 'message_deleted'
  | 'message_excluded'
  | 'membership_revoked'
  | 'source_inaccessible'

/**
 * AI memory consistency (§79, ADR-0006).
 *
 * When a message an artifact drew on changes, two things must happen together:
 *
 *   1. **Every artifact citing it is invalidated.** A summary that quotes a message which has
 *      since been edited, deleted or excluded is confidently wrong, and confidently wrong is
 *      worse than absent.
 *   2. **The processing cursor rewinds** to the start of the earliest affected window, so the
 *      next Catch Up rebuilds that range from what the conversation now actually contains.
 *
 * Without the rewind, exclusion would only affect *future* messages — the excluded message
 * would stay baked into memory that has already moved past it, which is exactly the
 * "cursor causes memory to retain removed data" failure.
 */
@Injectable()
export class MemoryConsistencyService {
  private readonly logger = new Logger(MemoryConsistencyService.name)

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Invalidates memory affected by a change to one message.
   *
   * Runs in the caller's transaction when one is supplied, so the invalidation commits with the
   * change that caused it. An exclusion that commits while its invalidation rolls back would
   * leave memory quoting a message the author had just removed.
   */
  async onMessageChanged(
    messageId: string,
    reason: InvalidationReason,
    tx?: Prisma.TransactionClient,
  ): Promise<{ invalidatedArtifacts: number; cursorRewoundTo: number | null }> {
    const client = tx ?? this.prisma

    const message = await client.message.findUnique({
      where: { id: messageId },
      select: { conversationId: true, seq: true },
    })

    if (!message) return { invalidatedArtifacts: 0, cursorRewoundTo: null }

    const affected = await client.aiArtifact.findMany({
      where: {
        invalidatedAt: null,
        sources: { some: { messageId } },
      },
      select: { id: true, fromSeq: true },
    })

    // A message can also fall inside a window that produced no claim from it. That window is
    // still stale — regenerating it must not silently reuse a context that included the
    // message — so windows spanning the sequence are invalidated too.
    const spanning = await client.aiArtifact.findMany({
      where: {
        conversationId: message.conversationId,
        invalidatedAt: null,
        fromSeq: { lt: message.seq },
        toSeq: { gte: message.seq },
      },
      select: { id: true, fromSeq: true },
    })

    const all = [...affected, ...spanning]
    const unique = new Map(all.map((a) => [a.id, a]))

    if (unique.size === 0) return { invalidatedArtifacts: 0, cursorRewoundTo: null }

    await client.aiArtifact.updateMany({
      where: { id: { in: [...unique.keys()] } },
      data: { invalidatedAt: new Date(), invalidationReason: reason },
    })

    const rewindTo = Math.min(...[...unique.values()].map((a) => a.fromSeq ?? 0))

    // Only ever rewind. Moving the cursor forward here would skip content.
    await client.memoryProcessorCursor.updateMany({
      where: { conversationId: message.conversationId, processedToSeq: { gt: rewindTo } },
      data: { processedToSeq: rewindTo },
    })

    this.logger.log(
      `Memory invalidated: ${unique.size} artifact(s) for ${reason}; cursor rewound to ${rewindTo}`,
    )

    return { invalidatedArtifacts: unique.size, cursorRewoundTo: rewindTo }
  }

  /**
   * The current, non-invalidated artifact for a conversation, with any source whose message is
   * no longer readable stripped out.
   *
   * Filtering at read time as well as invalidating at write time is deliberate: a source chip
   * must never open a message that has since been excluded or deleted, even if some path
   * managed to leave the artifact itself valid.
   */
  async currentArtifact(conversationId: string) {
    const artifact = await this.prisma.aiArtifact.findFirst({
      where: { conversationId, invalidatedAt: null },
      orderBy: { generatedAt: 'desc' },
      select: {
        id: true,
        body: true,
        grounded: true,
        fromSeq: true,
        toSeq: true,
        schemaVersion: true,
        generatedAt: true,
        sources: {
          select: {
            claimPath: true,
            excerpt: true,
            message: {
              select: { id: true, excludedFromAi: true, deletedAt: true },
            },
          },
        },
      },
    })

    if (!artifact) return null

    const citations = artifact.sources
      .filter((s) => !s.message.excludedFromAi && s.message.deletedAt === null)
      .map((s) => ({ claimPath: s.claimPath, messageId: s.message.id, excerpt: s.excerpt }))

    return { ...artifact, citations }
  }
}
