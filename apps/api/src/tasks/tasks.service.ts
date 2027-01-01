import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { AuthzService, type Actor } from '../authz/authz.service'
import { Errors } from '../common/errors'
import type { CreateTaskInput, UpdateTaskInput, ListTasksQuery } from './dto'

/**
 * Task management (§14, §15).
 *
 * Tasks live in conversations and track work items. They can be AI-suggested (§15) or created
 * manually, assigned to one or more people, commented on, and transitioned through statuses.
 *
 * Permission model (§14.3):
 * - Creating a task in a conversation requires `task.create` at the conversation scope.
 * - Assigning requires `task.assign` at the workspace scope.
 * - Status transitions require `task.transition` (creator, assignee, or admin).
 */
@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
  ) {}

  /**
   * Every assignee must be an active member of the conversation.
   *
   * Assignment used to accept any uuid at all. Because the recipient's membership was never
   * consulted, a task could be handed to someone in another tenant — and then appear in their own
   * listing, which is the other half of F01.
   *
   * The failure names nobody. Checking one id at a time and reporting which one failed would make
   * this endpoint a way to ask whether a given user exists.
   */
  private async assertAssignableToConversation(
    conversationId: string,
    userIds: string[],
  ): Promise<void> {
    const unique = [...new Set(userIds)]

    if (unique.length === 0) return

    const members = await this.prisma.conversationMember.findMany({
      where: { conversationId, userId: { in: unique }, leftAt: null },
      select: { userId: true },
    })

    if (members.length !== unique.length) {
      throw Errors.actionNotAvailable('task.assign')
    }
  }

  /**
   * A task's source message has to be a message in the task's own conversation.
   *
   * Unchecked, `sourceMessageId` was a way to point a task at a message in a room the creator
   * cannot read, and to make the task's provenance claim something false.
   */
  private async assertSourceInConversation(
    conversationId: string,
    sourceMessageId: string,
  ): Promise<void> {
    const message = await this.prisma.message.findFirst({
      where: { id: sourceMessageId, conversationId },
      select: { id: true },
    })

    if (!message) throw Errors.notFound('That message')
  }

  /**
   * Creates a task in a conversation.
   *
   * Optionally assigns up to 20 people in the same transaction. AI-suggested tasks (§15) enter
   * with `aiSuggested: true` and must be explicitly accepted.
   */
  async create(actor: Actor, input: CreateTaskInput) {
    await this.authz.require(actor, 'task.create', {
      kind: 'conversation',
      conversationId: input.conversationId,
    })

    await this.assertAssignableToConversation(input.conversationId, input.assigneeIds ?? [])

    if (input.sourceMessageId) {
      await this.assertSourceInConversation(input.conversationId, input.sourceMessageId)
    }

    return this.prisma.$transaction(async (tx) => {
      const task = await tx.task.create({
        data: {
          conversationId: input.conversationId,
          sourceMessageId: input.sourceMessageId ?? null,
          createdById: actor.userId,
          title: input.title,
          notes: input.notes ?? null,
          priority: input.priority,
          dueAt: input.dueAt ?? null,
          assignees:
            input.assigneeIds && input.assigneeIds.length > 0
              ? {
                  create: input.assigneeIds.map((userId) => ({
                    userId,
                    assignedAt: new Date(),
                  })),
                }
              : undefined,
        },
        select: {
          id: true,
          conversationId: true,
          title: true,
          notes: true,
          status: true,
          priority: true,
          dueAt: true,
          aiSuggested: true,
          createdAt: true,
          assignees: {
            select: {
              userId: true,
              assignedAt: true,
              user: { select: { id: true, displayName: true, username: true } },
            },
          },
        },
      })

      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          action: 'task.created',
          subjectType: 'task',
          subjectId: task.id,
          metadata: {
            conversationId: input.conversationId,
            priority: input.priority,
            assigneeCount: input.assigneeIds?.length ?? 0,
          },
        },
      })

      return {
        ...task,
        dueAt: task.dueAt?.toISOString() ?? null,
        createdAt: task.createdAt.toISOString(),
      }
    })
  }

  /**
   * Lists tasks visible to the actor.
   *
   * When `conversationId` is provided, the actor must be a member of that conversation.
   * Without a conversation filter, returns tasks assigned to the actor across all conversations.
   */
  async list(actor: Actor, query: ListTasksQuery) {
    if (query.conversationId) {
      await this.authz.require(actor, 'conversation.read', {
        kind: 'conversation',
        conversationId: query.conversationId,
      })
    }

    const where: Record<string, unknown> = {
      deletedAt: null,
      // Access belongs in the query, not in an argument after it.
      //
      // `authz.require` above is only reached when the caller supplied a conversationId. The two
      // paths that take their filter from the caller — `assignedTo`, and the default listing —
      // therefore returned rows from rooms the actor had never been in, and from rooms they had
      // left, because the only condition was on the assignee row.
      //
      // Stating it as a filter is exact rather than approximate: `conversation.read` is granted to
      // every active conversation member, guests included (`authz/actions.ts`), and
      // `AuthzService.checkConversation` requires active membership before it considers anything
      // else. Active membership is the whole condition, so the query can carry it.
      conversation: {
        deletedAt: null,
        members: { some: { userId: actor.userId, leftAt: null } },
      },
    }

    if (query.conversationId) {
      where.conversationId = query.conversationId
    }

    if (query.status) {
      where.status = query.status
    }

    if (query.assignedTo) {
      where.assignees = { some: { userId: query.assignedTo } }
    } else if (!query.conversationId) {
      // Default: tasks assigned to me in any conversation
      where.assignees = { some: { userId: actor.userId } }
    }

    const [tasks, total] = await Promise.all([
      this.prisma.task.findMany({
        where,
        select: {
          id: true,
          conversationId: true,
          title: true,
          notes: true,
          status: true,
          priority: true,
          dueAt: true,
          aiSuggested: true,
          createdAt: true,
          updatedAt: true,
          createdBy: { select: { id: true, displayName: true, username: true } },
          assignees: {
            select: {
              userId: true,
              assignedAt: true,
              user: { select: { id: true, displayName: true, username: true } },
            },
          },
          _count: { select: { comments: true } },
        },
        orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }],
        skip: query.offset,
        take: query.limit,
      }),
      this.prisma.task.count({ where }),
    ])

    return {
      data: tasks.map((t) => ({
        id: t.id,
        conversationId: t.conversationId,
        title: t.title,
        notes: t.notes,
        status: t.status,
        priority: t.priority,
        dueAt: t.dueAt?.toISOString() ?? null,
        aiSuggested: t.aiSuggested,
        createdBy: t.createdBy,
        assignees: t.assignees,
        commentCount: t._count.comments,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
      })),
      total,
      offset: query.offset,
      limit: query.limit,
    }
  }

  /**
   * Gets a single task by id.
   *
   * Membership in the task's conversation is required.
   */
  async get(actor: Actor, taskId: string) {
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      select: { conversationId: true },
    })

    if (!task) throw Errors.notFound('That task')

    await this.authz.require(actor, 'conversation.read', {
      kind: 'conversation',
      conversationId: task.conversationId,
    })

    return this.prisma.task.findUnique({
      where: { id: taskId },
      select: {
        id: true,
        conversationId: true,
        sourceMessageId: true,
        title: true,
        notes: true,
        status: true,
        priority: true,
        dueAt: true,
        aiSuggested: true,
        acceptedAt: true,
        completedAt: true,
        createdAt: true,
        updatedAt: true,
        createdBy: {
          select: { id: true, displayName: true, username: true, photoUrl: true },
        },
        assignees: {
          select: {
            userId: true,
            assignedAt: true,
            user: { select: { id: true, displayName: true, username: true, photoUrl: true } },
          },
        },
        comments: {
          select: {
            id: true,
            body: true,
            createdAt: true,
            author: { select: { id: true, displayName: true, username: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    })
  }

  /**
   * Updates a task: title, notes, priority, due date, or status.
   *
   * Status transitions require `task.transition`. Other field updates require membership in the
   * conversation. A task moved to DONE records `completedAt`.
   */
  async update(actor: Actor, taskId: string, input: UpdateTaskInput) {
    const existing = await this.prisma.task.findUnique({
      where: { id: taskId },
      select: { conversationId: true, status: true, createdById: true },
    })

    if (!existing) throw Errors.notFound('That task')

    // Status transitions always require task.transition; other field changes need conversation
    // membership but may be done by the creator.
    if (input.status && input.status !== existing.status) {
      await this.authz.require(actor, 'task.transition', {
        kind: 'conversation',
        conversationId: existing.conversationId,
      })
    } else {
      await this.authz.require(actor, 'conversation.read', {
        kind: 'conversation',
        conversationId: existing.conversationId,
      })
    }

    const data: Record<string, unknown> = {}

    if (input.title !== undefined) data.title = input.title
    if (input.notes !== undefined) data.notes = input.notes
    if (input.priority !== undefined) data.priority = input.priority
    if (input.dueAt !== undefined) data.dueAt = input.dueAt
    if (input.status !== undefined) {
      data.status = input.status
      if (input.status === 'DONE') {
        data.completedAt = new Date()
      } else if (input.status === 'OPEN' && existing.status === 'DONE') {
        data.completedAt = null
      }
    }

    const task = await this.prisma.task.update({
      where: { id: taskId },
      data,
      select: {
        id: true,
        conversationId: true,
        title: true,
        notes: true,
        status: true,
        priority: true,
        dueAt: true,
        aiSuggested: true,
        acceptedAt: true,
        completedAt: true,
        updatedAt: true,
      },
    })

    if (input.status && input.status !== existing.status) {
      await this.prisma.auditLog.create({
        data: {
          actorId: actor.userId,
          action: 'task.transitioned',
          subjectType: 'task',
          subjectId: taskId,
          metadata: { from: existing.status, to: input.status },
        },
      })
    }

    return {
      ...task,
      dueAt: task.dueAt?.toISOString() ?? null,
      completedAt: task.completedAt?.toISOString() ?? null,
      updatedAt: task.updatedAt.toISOString(),
    }
  }

  /**
   * Adds an assignee to a task.
   *
   * Requires `task.assign` at the workspace scope. A task may have unlimited assignees.
   */
  async addAssignee(actor: Actor, taskId: string, input: { userId: string }) {
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      select: { conversationId: true },
    })

    if (!task) throw Errors.notFound('That task')

    // Resolve workspace from the conversation for assignment authz
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: task.conversationId },
      select: { workspaceId: true },
    })

    if (conversation?.workspaceId) {
      await this.authz.require(actor, 'task.assign', {
        kind: 'workspace',
        workspaceId: conversation.workspaceId,
      })
    } else {
      // Personal conversation — the creator can assign
      await this.authz.require(actor, 'task.transition', {
        kind: 'conversation',
        conversationId: task.conversationId,
      })
    }

    // Checked after the authorization above, not before: a caller who may not assign at all should
    // not be able to use this call to find out who is in the room.
    await this.assertAssignableToConversation(task.conversationId, [input.userId])

    const assignee = await this.prisma.taskAssignee.upsert({
      where: { taskId_userId: { taskId, userId: input.userId } },
      create: { taskId, userId: input.userId },
      update: {},
      select: {
        userId: true,
        assignedAt: true,
        user: { select: { id: true, displayName: true, username: true } },
      },
    })

    await this.prisma.auditLog.create({
      data: {
        actorId: actor.userId,
        action: 'task.assignee.added',
        subjectType: 'task',
        subjectId: taskId,
        metadata: { assignedUserId: input.userId },
      },
    })

    return assignee
  }

  /**
   * Removes an assignee from a task.
   */
  async removeAssignee(actor: Actor, taskId: string, userId: string) {
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      select: { conversationId: true },
    })

    if (!task) throw Errors.notFound('That task')

    await this.authz.require(actor, 'task.assign', {
      kind: 'conversation',
      conversationId: task.conversationId,
    })

    await this.prisma.taskAssignee.deleteMany({
      where: { taskId, userId },
    })

    await this.prisma.auditLog.create({
      data: {
        actorId: actor.userId,
        action: 'task.assignee.removed',
        subjectType: 'task',
        subjectId: taskId,
        metadata: { removedUserId: userId },
      },
    })

    this.logger.log(`Assignee ${userId} removed from task ${taskId} by ${actor.userId}`)
  }

  /**
   * Adds a comment to a task.
   *
   * Requires membership in the task's conversation.
   */
  async addComment(actor: Actor, taskId: string, input: { body: string }) {
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      select: { conversationId: true },
    })

    if (!task) throw Errors.notFound('That task')

    await this.authz.require(actor, 'conversation.read', {
      kind: 'conversation',
      conversationId: task.conversationId,
    })

    const comment = await this.prisma.taskComment.create({
      data: {
        taskId,
        authorId: actor.userId,
        body: input.body,
      },
      select: {
        id: true,
        body: true,
        createdAt: true,
        author: { select: { id: true, displayName: true, username: true } },
      },
    })

    return {
      ...comment,
      createdAt: comment.createdAt.toISOString(),
    }
  }

  /**
   * Lists comments for a task.
   */
  async listComments(actor: Actor, taskId: string) {
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      select: { conversationId: true },
    })

    if (!task) throw Errors.notFound('That task')

    await this.authz.require(actor, 'conversation.read', {
      kind: 'conversation',
      conversationId: task.conversationId,
    })

    const comments = await this.prisma.taskComment.findMany({
      where: { taskId },
      select: {
        id: true,
        body: true,
        createdAt: true,
        author: { select: { id: true, displayName: true, username: true, photoUrl: true } },
      },
      orderBy: { createdAt: 'asc' },
    })

    return comments.map((c) => ({
      ...c,
      createdAt: c.createdAt.toISOString(),
    }))
  }

  /**
   * Accepts an AI-suggested task (§15).
   *
   * Only the person it was suggested to (or an admin) may accept it.
   */
  async accept(actor: Actor, taskId: string) {
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      select: {
        aiSuggested: true,
        acceptedAt: true,
        conversationId: true,
        assignees: { select: { userId: true } },
      },
    })

    if (!task) throw Errors.notFound('That task')
    if (!task.aiSuggested) throw Errors.actionNotAvailable('task.accept')
    if (task.acceptedAt) return { accepted: true } // Idempotent

    await this.authz.require(actor, 'task.transition', {
      kind: 'conversation',
      conversationId: task.conversationId,
    })

    await this.prisma.task.update({
      where: { id: taskId },
      data: { acceptedAt: new Date() },
    })

    await this.prisma.auditLog.create({
      data: {
        actorId: actor.userId,
        action: 'task.accepted',
        subjectType: 'task',
        subjectId: taskId,
      },
    })

    return { accepted: true }
  }
}