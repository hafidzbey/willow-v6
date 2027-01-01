import { Injectable, Logger } from '@nestjs/common'
import { env } from '@willow/config'
import type { Message, Page } from '@willow/types'
import { Prisma } from '@willow/database'
import { PrismaService } from '../prisma/prisma.service'
import { OutboxService } from '../outbox/outbox.service'
import { AuthzService, type Actor } from '../authz/authz.service'
import { Errors } from '../common/errors'
import { MemoryConsistencyService } from '../ai/memory-consistency.service'
import { RateLimitService } from '../auth/rate-limit.service'

interface SendInput {
  conversationId: string
  clientMessageId: string
  body: string
  replyToId?: string
}

export interface SendResult {
  message: Message
  /** True when this exact client message already existed and was returned unchanged. */
  deduplicated: boolean
}

/**
 * Message send and read (ADR-0003).
 *
 * Three properties are load-bearing here, and each is enforced by the database rather than by
 * application discipline:
 *
 *   1. **Ordering** — `seq` is allocated by incrementing the conversation row inside the same
 *      transaction as the insert. The row lock serialises concurrent sends to one conversation,
 *      so no two messages can take the same sequence.
 *   2. **Idempotency** — `UNIQUE (conversation_id, client_message_id)`. A retried send loses the
 *      race and returns the original message instead of creating a second one.
 *   3. **Atomic publication** — the outbox row is written in the same transaction, so an event
 *      cannot be lost between commit and broadcast.
 *
 * Sending is also metered per account (`RATE_LIMIT_MESSAGES_PER_MINUTE`, §49). The meter is
 * consumed only by a send that will actually write a new message, so a client retrying a send it
 * never got an answer for cannot lock itself out.
 */
@Injectable()
export class MessagesService {
  private readonly logger = new Logger(MessagesService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly authz: AuthzService,
    private readonly memory: MemoryConsistencyService,
    private readonly rateLimit: RateLimitService,
  ) {}

  async send(actor: Actor, input: SendInput): Promise<SendResult> {
    await this.authz.require(actor, 'conversation.post', {
      kind: 'conversation',
      conversationId: input.conversationId,
    })

    if (input.body.trim().length === 0) throw Errors.emptyMessage()

    // Cheap pre-check before touching the sequence counter.
    //
    // Without it, a retry increments `last_seq`, then loses to the unique constraint — leaving a
    // sequence number that no message will ever occupy. A gap is harmless for ordering, but it
    // makes `lastSeq` overstate what exists, and a client comparing its cursor against that
    // value concludes it is permanently behind and re-syncs forever.
    //
    // The unique constraint is still the real guarantee; this only keeps the common retry path
    // from burning a sequence.
    const alreadySent = await this.prisma.message.findUnique({
      where: {
        conversationId_clientMessageId: {
          conversationId: input.conversationId,
          clientMessageId: input.clientMessageId,
        },
      },
    })

    if (alreadySent) {
      return { message: toMessage(alreadySent), deduplicated: true }
    }

    // After the retry check: a message that committed before the block was sent, and a retry of it
    // is told so rather than refused.
    await this.assertNotBlockedInDirect(actor.userId, input.conversationId)

    // After the retry check, before the write. A retry is the same message and must not spend the
    // budget; a flood of distinct messages must.
    const limit = await this.rateLimit.consume(
      `messages:${actor.userId}`,
      env().RATE_LIMIT_MESSAGES_PER_MINUTE,
      60,
    )

    if (!limit.allowed) {
      throw Errors.rateLimited(limit.retryAfterSeconds)
    }

    try {
      const message = await this.prisma.$transaction(async (tx) => {
        // Allocating the sequence with an UPDATE ... RETURNING takes a row lock on the
        // conversation for the rest of the transaction. That lock is what makes `seq` strictly
        // monotonic under concurrency; without it two senders can read the same value.
        const [conversation] = await tx.$queryRaw<{ last_seq: number }[]>`
          UPDATE conversations
             SET last_seq = last_seq + 1,
                 last_message_at = now()
           WHERE id = ${input.conversationId}::uuid
       RETURNING last_seq
        `

        if (!conversation) throw Errors.notFound('That conversation')

        const created = await tx.message.create({
          data: {
            conversationId: input.conversationId,
            seq: conversation.last_seq,
            clientMessageId: input.clientMessageId,
            senderId: actor.userId,
            type: 'TEXT',
            body: input.body,
            replyToId: input.replyToId ?? null,
          },
        })

        // Same transaction. If the process dies after this commit the event is still published
        // on recovery; if the transaction rolls back, no event was ever recorded.
        await this.outbox.record(tx, {
          type: 'message.created',
          payload: {
            conversationId: input.conversationId,
            messageId: created.id,
            senderId: actor.userId,
          },
          conversationId: input.conversationId,
          conversationSeq: created.seq,
        })

        return created
      })

      return { message: toMessage(message), deduplicated: false }
    } catch (error) {
      // P2002 on (conversation_id, client_message_id) means this is a retry of a send that
      // already succeeded. Returning the original is the whole point of the constraint.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const existing = await this.prisma.message.findUnique({
          where: {
            conversationId_clientMessageId: {
              conversationId: input.conversationId,
              clientMessageId: input.clientMessageId,
            },
          },
        })

        if (existing) {
          this.logger.debug(`Deduplicated retry of client message ${input.clientMessageId}`)
          return { message: toMessage(existing), deduplicated: true }
        }
      }

      throw error
    }
  }

  /**
   * Edits a message.
   *
   * The prior body is retained in `message_edits` so history stays auditable, and any AI memory
   * that drew on the old text is invalidated in the same transaction — a summary quoting words
   * that were rewritten is worse than no summary (§79).
   */
  /**
   * Refuses a write into a direct chat whose other member has blocked the writer (#37).
   *
   * `BlockedUser` already stopped a blocked person opening a chat, adding the blocker to a group and
   * reading their profile, and not the send path, which is the one that carries messages. The
   * refusal is the same 404 the other three paths give, so a blocked person learns nothing they could
   * not learn from an account that was deleted.
   *
   * One-directional: only a block *by someone else in the room* refuses. Direct chats only; whether a
   * block reaches into a group both people are in is #38 and has not been decided.
   */
  private async assertNotBlockedInDirect(writerId: string, conversationId: string): Promise<void> {
    const blocked = await this.prisma.blockedUser.findFirst({
      where: {
        blockedId: writerId,
        blocker: {
          memberships: {
            some: {
              conversationId,
              leftAt: null,
              conversation: { scope: 'PERSONAL', type: 'DIRECT', deletedAt: null },
            },
          },
        },
      },
      select: { id: true },
    })

    if (blocked) throw Errors.notFound('That person')
  }

  async edit(actor: Actor, messageId: string, body: string): Promise<Message> {
    if (body.trim().length === 0) throw Errors.emptyMessage()

    const existing = await this.prisma.message.findUnique({
      where: { id: messageId },
      select: { conversationId: true, senderId: true, body: true, deletedAt: true },
    })

    if (!existing || existing.deletedAt !== null) throw Errors.notFound('That message')

    // Editing is writing: a blocked person could otherwise rewrite what the blocker already sees.
    await this.assertNotBlockedInDirect(actor.userId, existing.conversationId)

    await this.authz.require(actor, 'conversation.post', {
      kind: 'conversation',
      conversationId: existing.conversationId,
    })

    // Editing someone else's words would let one member rewrite another's contribution.
    if (existing.senderId !== actor.userId) throw Errors.forbidden()

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.messageEdit.create({
        data: { messageId, previousBody: existing.body ?? '' },
      })

      const next = await tx.message.update({
        where: { id: messageId },
        data: { body, editedAt: new Date() },
      })

      await this.memory.onMessageChanged(messageId, 'message_edited', tx)

      await this.outbox.record(tx, {
        type: 'message.updated',
        payload: { conversationId: existing.conversationId, messageId },
        conversationId: existing.conversationId,
        conversationSeq: next.seq,
      })

      return next
    })

    return toMessage(updated)
  }

  /**
   * Deletes a message for everyone within the policy window.
   *
   * Soft-deleted with a tombstone, so the audit metadata §6.2 requires survives without
   * retaining the prohibited content. AI memory that cited it is invalidated.
   */
  async deleteForEveryone(actor: Actor, messageId: string): Promise<void> {
    const existing = await this.prisma.message.findUnique({
      where: { id: messageId },
      select: { conversationId: true, senderId: true, seq: true, deletedAt: true },
    })

    if (!existing || existing.deletedAt !== null) throw Errors.notFound('That message')

    await this.authz.require(actor, 'conversation.post', {
      kind: 'conversation',
      conversationId: existing.conversationId,
    })

    const isAuthor = existing.senderId === actor.userId
    const admin = await this.authz.check(actor, 'conversation.member.remove', {
      kind: 'conversation',
      conversationId: existing.conversationId,
    })

    if (!isAuthor && !admin.allowed) throw Errors.forbidden()

    await this.prisma.$transaction(async (tx) => {
      await tx.message.update({
        where: { id: messageId },
        data: { body: null, deletedAt: new Date() },
      })

      await tx.messageTombstone.create({
        data: { messageId, deletedById: actor.userId },
      })

      await this.memory.onMessageChanged(messageId, 'message_deleted', tx)

      await this.outbox.record(tx, {
        type: 'message.deleted',
        payload: { conversationId: existing.conversationId, messageId },
        conversationId: existing.conversationId,
        conversationSeq: existing.seq,
      })
    })
  }

  /** Newest-first page. Cursor is a sequence, never an offset (§12.1). */
  async list(
    actor: Actor,
    conversationId: string,
    options: { beforeSeq?: number; limit: number },
  ): Promise<Page<Message>> {
    await this.authz.require(actor, 'conversation.read', { kind: 'conversation', conversationId })

    const messages = await this.prisma.message.findMany({
      where: {
        conversationId,
        deletedAt: null,
        ...(options.beforeSeq === undefined ? {} : { seq: { lt: options.beforeSeq } }),
      },
      orderBy: { seq: 'desc' },
      take: options.limit,
    })

    const last = messages[messages.length - 1]

    return {
      items: messages.map(toMessage),
      nextCursor: messages.length === options.limit && last ? last.seq : null,
    }
  }

  /** Adds or toggles an emoji reaction on a message. */
  async addReaction(
    actor: Actor,
    conversationId: string,
    messageId: string,
    emoji: string,
  ): Promise<{ added: boolean }> {
    await this.authz.require(actor, 'conversation.read', { kind: 'conversation', conversationId })

    const existing = await this.prisma.messageReaction.findUnique({
      where: {
        messageId_userId_emoji: {
          messageId,
          userId: actor.userId,
          emoji,
        },
      },
    })

    if (existing) {
      await this.prisma.messageReaction.delete({
        where: { id: existing.id },
      })
      return { added: false }
    }

    await this.prisma.messageReaction.create({
      data: {
        messageId,
        userId: actor.userId,
        emoji,
      },
    })
    return { added: true }
  }

  /** Removes an emoji reaction from a message. */
  async removeReaction(
    actor: Actor,
    conversationId: string,
    messageId: string,
    emoji: string,
  ): Promise<void> {
    await this.authz.require(actor, 'conversation.read', { kind: 'conversation', conversationId })

    await this.prisma.messageReaction.deleteMany({
      where: {
        messageId,
        userId: actor.userId,
        emoji,
      },
    })
  }
}

type MessageRow = {
  id: string
  conversationId: string
  seq: number
  clientMessageId: string
  senderId: string | null
  type: string
  body: string | null
  replyToId: string | null
  editedAt: Date | null
  deletedAt: Date | null
  createdAt: Date
}

export function toMessage(row: MessageRow): Message {
  return {
    id: row.id,
    conversationId: row.conversationId,
    seq: row.seq,
    clientMessageId: row.clientMessageId,
    senderId: row.senderId,
    type: row.type as Message['type'],
    body: row.body,
    replyToId: row.replyToId,
    editedAt: row.editedAt?.toISOString() ?? null,
    deletedAt: row.deletedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }
}
