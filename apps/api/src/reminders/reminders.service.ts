import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { AuthzService, type Actor } from '../authz/authz.service'
import { Errors } from '../common/errors'
import type { CreateReminderInput, UpdateReminderInput, ListRemindersQuery } from './dto'

/**
 * Reminder management (§17).
 *
 * Reminders are time-based notifications that can be created for oneself or for another user.
 * Creating a reminder for someone else requires shared membership in a conversation. The target
 * can always see who set the reminder — reminders are never anonymous.
 *
 * Permission model (§17.1):
 * - Creating for yourself is always permitted.
 * - Creating for another user requires shared conversation membership.
 * - Updating or reading requires being the creator or the target.
 *
 * The workspace-administrator override that §17.1 also describes is not implemented: role is
 * never consulted when creating, updating or reading a reminder, and calling one an administrator
 * is no substitute for being a party to it. Adding it is S6 work, not a claim this file should
 * carry before it exists.
 *
 * `AuthzService` is here for one thing — a reminder may point at a conversation and a message, and
 * both are caller-supplied. Pointing at a room is a claim to have read it, so the claim is checked.
 */
@Injectable()
export class RemindersService {
  private readonly logger = new Logger(RemindersService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
  ) {}

  /**
   * Creates a reminder.
   *
   * If the reminder is for someone else, both users must share a conversation. The idempotency
   * key prevents duplicate creation on retry.
   */
  async create(actor: Actor, input: CreateReminderInput) {
    // Creating for someone else requires shared membership
    if (input.targetUserId !== actor.userId) {
      const shared = await this.prisma.conversationMember.findFirst({
        where: {
          userId: actor.userId,
          leftAt: null,
          conversation: {
            members: { some: { userId: input.targetUserId, leftAt: null } },
          },
        },
        select: { id: true },
      })

      if (!shared) {
        throw Errors.actionNotAvailable('reminder.create.other')
      }
    }

    // Sharing *a* conversation with the target is not the same as being entitled to the room this
    // reminder is attached to. Both references are caller-supplied, so both are checked here
    // rather than trusted and resolved later.
    if (input.conversationId) {
      await this.authz.require(actor, 'conversation.read', {
        kind: 'conversation',
        conversationId: input.conversationId,
      })
    }

    if (input.sourceMessageId) {
      const message = await this.prisma.message.findFirst({
        where: {
          id: input.sourceMessageId,
          // When a conversation was named, the message has to be in it. Otherwise a reminder in
          // one room could cite a message in another and look properly sourced.
          ...(input.conversationId ? { conversationId: input.conversationId } : {}),
        },
        select: { conversationId: true },
      })

      if (!message) throw Errors.notFound('That message')

      await this.authz.require(actor, 'conversation.read', {
        kind: 'conversation',
        conversationId: message.conversationId,
      })
    }

    // Check idempotency, scoped to this creator.
    //
    // The key used to be looked up on its own. Because it was also globally unique, a key that
    // another user had already used resolved to *their* reminder, and this method returned it —
    // body, schedule and author — to someone who was not a party to it. Scoping both the lookup
    // and the constraint to the creator makes a collision a new reminder instead.
    const existing = await this.prisma.reminder.findUnique({
      where: {
        createdById_idempotencyKey: {
          createdById: actor.userId,
          idempotencyKey: input.idempotencyKey,
        },
      },
      select: {
        id: true,
        body: true,
        remindAt: true,
        status: true,
        createdAt: true,
        createdBy: { select: { id: true, displayName: true } },
      },
    })

    if (existing) {
      return {
        ...existing,
        remindAt: existing.remindAt.toISOString(),
        createdAt: existing.createdAt.toISOString(),
        idempotencyKey: input.idempotencyKey,
      }
    }

    const reminder = await this.prisma.reminder.create({
      data: {
        createdById: actor.userId,
        targetUserId: input.targetUserId,
        conversationId: input.conversationId ?? null,
        sourceMessageId: input.sourceMessageId ?? null,
        body: input.body,
        remindAt: input.remindAt,
        idempotencyKey: input.idempotencyKey,
      },
      select: {
        id: true,
        body: true,
        remindAt: true,
        status: true,
        createdAt: true,
        createdBy: { select: { id: true, displayName: true } },
        targetUser: { select: { id: true, displayName: true, username: true } },
      },
    })

    await this.prisma.auditLog.create({
      data: {
        actorId: actor.userId,
        action: 'reminder.created',
        subjectType: 'reminder',
        subjectId: reminder.id,
        metadata: {
          targetUserId: input.targetUserId,
          remindAt: input.remindAt.toISOString(),
        },
      },
    })

    this.logger.log(
      `Reminder ${reminder.id} created by ${actor.userId} for ${input.targetUserId}`,
    )

    return {
      ...reminder,
      remindAt: reminder.remindAt.toISOString(),
      createdAt: reminder.createdAt.toISOString(),
    }
  }

  /**
   * Lists reminders for the current user.
   *
   * Only the target user sees their reminders. The creator sees reminders they created for
   * others through a separate path (not yet implemented — Phase 8).
   */
  async list(actor: Actor, query: ListRemindersQuery) {
    const where: Record<string, unknown> = {
      targetUserId: actor.userId,
    }

    if (query.status) {
      where.status = query.status
    }

    const [reminders, total] = await Promise.all([
      this.prisma.reminder.findMany({
        where,
        select: {
          id: true,
          body: true,
          remindAt: true,
          status: true,
          sentAt: true,
          createdAt: true,
          createdBy: { select: { id: true, displayName: true, username: true } },
          conversationId: true,
          sourceMessageId: true,
        },
        orderBy: { remindAt: 'asc' },
        skip: query.offset,
        take: query.limit,
      }),
      this.prisma.reminder.count({ where }),
    ])

    return {
      data: reminders.map((r) => ({
        ...r,
        remindAt: r.remindAt.toISOString(),
        sentAt: r.sentAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      offset: query.offset,
      limit: query.limit,
    }
  }

  /**
   * Updates a reminder.
   *
   * Only the creator or the target may update. Status transitions to CANCELLED are allowed;
   * transitioning to SENT is reserved for the scheduler and not exposed here.
   */
  async update(actor: Actor, reminderId: string, input: UpdateReminderInput) {
    const existing = await this.prisma.reminder.findUnique({
      where: { id: reminderId },
      select: { createdById: true, targetUserId: true },
    })

    if (!existing) throw Errors.notFound('That reminder')

    // Only creator or target may update
    if (existing.createdById !== actor.userId && existing.targetUserId !== actor.userId) {
      throw Errors.notFound('That reminder')
    }

    const data: Record<string, unknown> = {}

    if (input.body !== undefined) data.body = input.body
    if (input.remindAt !== undefined) data.remindAt = input.remindAt
    if (input.status !== undefined) {
      // Cannot revive a cancelled or sent reminder through this endpoint
      if (input.status === 'CANCELLED') {
        data.status = 'CANCELLED'
      }
    }

    // If no effective changes, return the existing reminder
    if (Object.keys(data).length === 0) {
      const unchanged = await this.prisma.reminder.findUnique({
        where: { id: reminderId },
        select: {
          id: true,
          body: true,
          remindAt: true,
          status: true,
          createdAt: true,
        },
      })
      if (!unchanged) throw Errors.notFound('That reminder')
      return {
        ...unchanged,
        remindAt: unchanged.remindAt.toISOString(),
        createdAt: unchanged.createdAt.toISOString(),
      }
    }

    const reminder = await this.prisma.reminder.update({
      where: { id: reminderId },
      data,
      select: {
        id: true,
        body: true,
        remindAt: true,
        status: true,
        createdAt: true,
        updatedAt: true,
      },
    })

    if (input.status === 'CANCELLED') {
      await this.prisma.auditLog.create({
        data: {
          actorId: actor.userId,
          action: 'reminder.cancelled',
          subjectType: 'reminder',
          subjectId: reminderId,
        },
      })
    }

    return {
      ...reminder,
      remindAt: reminder.remindAt.toISOString(),
      createdAt: reminder.createdAt.toISOString(),
      updatedAt: reminder.updatedAt.toISOString(),
    }
  }

  /**
   * Gets a single reminder by id.
   *
   * Only the creator or target may view it.
   */
  async get(actor: Actor, reminderId: string) {
    const reminder = await this.prisma.reminder.findUnique({
      where: { id: reminderId },
      select: {
        id: true,
        body: true,
        remindAt: true,
        status: true,
        sentAt: true,
        failureReason: true,
        conversationId: true,
        sourceMessageId: true,
        createdAt: true,
        createdBy: {
          select: { id: true, displayName: true, username: true, photoUrl: true },
        },
        targetUser: {
          select: { id: true, displayName: true, username: true, photoUrl: true },
        },
      },
    })

    if (!reminder) throw Errors.notFound('That reminder')

    // Only creator or target may view
    if (reminder.createdBy.id !== actor.userId && reminder.targetUser.id !== actor.userId) {
      throw Errors.notFound('That reminder')
    }

    return {
      ...reminder,
      remindAt: reminder.remindAt.toISOString(),
      sentAt: reminder.sentAt?.toISOString() ?? null,
      createdAt: reminder.createdAt.toISOString(),
    }
  }
}