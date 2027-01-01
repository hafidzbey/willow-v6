import { describe, expect, it, vi, beforeEach } from 'vitest'
import { TasksService } from '../src/tasks/tasks.service'
import { Errors } from '../src/common/errors'
import type { PrismaService } from '../src/prisma/prisma.service'
import type { AuthzService } from '../src/authz/authz.service'

describe('TasksService', () => {
  let service: TasksService
  let prisma: ReturnType<typeof createMockPrisma>
  let authz: ReturnType<typeof createMockAuthz>
  const actor = { userId: 'user-1', sessionId: 'session-1' }
  const conversationId = 'conv-1'
  const taskId = 'task-1'

  function createMockPrisma() {
    return {
      task: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        count: vi.fn(),
      },
      taskAssignee: {
        upsert: vi.fn(),
        deleteMany: vi.fn(),
      },
      taskComment: {
        create: vi.fn(),
        findMany: vi.fn(),
      },
      conversation: {
        findUnique: vi.fn(),
      },
      // `create` and `addAssignee` now check that an assignee is an active member of the
      // conversation, and that a source message belongs to it.
      conversationMember: {
        findMany: vi.fn(),
      },
      message: {
        findFirst: vi.fn(),
      },
      $transaction: vi.fn(),
      auditLog: { create: vi.fn() },
    }
  }

  function createMockAuthz() {
    return {
      require: vi.fn(),
      check: vi.fn(),
    }
  }

  beforeEach(() => {
    prisma = createMockPrisma()
    authz = createMockAuthz()
    authz.require.mockResolvedValue({ allowed: true })
    authz.check.mockResolvedValue({ allowed: true })

    prisma.$transaction.mockImplementation(
      (cb: (tx: typeof prisma) => unknown) => cb(prisma),
    )

    service = new TasksService(prisma as unknown as PrismaService, authz as unknown as AuthzService)
  })

  describe('create', () => {
    it('creates a task with minimal fields', async () => {
      const now = new Date()
      prisma.task.create.mockResolvedValue({
        id: taskId,
        conversationId,
        title: 'Fix login bug',
        notes: null,
        status: 'OPEN',
        priority: 'HIGH',
        dueAt: null,
        aiSuggested: false,
        createdAt: now,
        assignees: [],
      })

      const result = await service.create(actor, {
        conversationId,
        title: 'Fix login bug',
        priority: 'HIGH',
      })

      expect(authz.require).toHaveBeenCalledWith(actor, 'task.create', {
        kind: 'conversation',
        conversationId,
      })
      expect(prisma.task.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            conversationId,
            title: 'Fix login bug',
            priority: 'HIGH',
            assignees: undefined,
          }),
        }),
      )
      expect(result.title).toBe('Fix login bug')
      expect(result.priority).toBe('HIGH')
    })

    it('creates a task with assignees', async () => {
      const now = new Date()
      prisma.task.create.mockResolvedValue({
        id: taskId,
        conversationId,
        title: 'Test task',
        notes: 'Some notes',
        status: 'OPEN',
        priority: 'NORMAL',
        dueAt: null,
        aiSuggested: false,
        createdAt: now,
        assignees: [
          {
            userId: 'user-2',
            assignedAt: now,
            user: { id: 'user-2', displayName: 'User 2', username: 'user2' },
          },
        ],
      })

      prisma.conversationMember.findMany.mockResolvedValue([{ userId: 'user-2' }])

      const result = await service.create(actor, {
        conversationId,
        title: 'Test task',
        notes: 'Some notes',
        // `createTaskSchema` defaults this, so every request that passes through the controller
        // carries it. Calling the service directly skips that boundary, so it must be supplied.
        priority: 'NORMAL',
        assigneeIds: ['user-2'],
      })

      expect(prisma.task.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            assignees: {
              create: [{ userId: 'user-2', assignedAt: expect.any(Date) }],
            },
          }),
        }),
      )
      expect(result.assignees).toHaveLength(1)
    })

    it('audits task creation', async () => {
      const now = new Date()
      prisma.task.create.mockResolvedValue({
        id: taskId,
        conversationId,
        title: 'Test',
        notes: null,
        status: 'OPEN',
        priority: 'NORMAL',
        dueAt: null,
        aiSuggested: false,
        createdAt: now,
        assignees: [],
      })

      await service.create(actor, { conversationId, title: 'Test', priority: 'NORMAL' })

      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            actorId: actor.userId,
            action: 'task.created',
            subjectType: 'task',
            subjectId: taskId,
          }),
        }),
      )
    })

    it('rejects creation when not authorized', async () => {
      authz.require.mockRejectedValue(Errors.actionNotAvailable('task.create'))

      await expect(
        service.create(actor, { conversationId, title: 'Nope', priority: 'NORMAL' }),
      ).rejects.toThrow()
    })
  })

  describe('list', () => {
    it('lists tasks assigned to the actor by default', async () => {
      prisma.task.findMany.mockResolvedValue([])
      prisma.task.count.mockResolvedValue(0)

      await service.list(actor, { limit: 50, offset: 0 })

      expect(prisma.task.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            deletedAt: null,
            assignees: { some: { userId: actor.userId } },
          }),
        }),
      )
    })

    it('filters by conversation when provided', async () => {
      prisma.task.findMany.mockResolvedValue([])
      prisma.task.count.mockResolvedValue(0)

      await service.list(actor, {
        conversationId: 'conv-42',
        limit: 50,
        offset: 0,
      })

      expect(authz.require).toHaveBeenCalledWith(actor, 'conversation.read', {
        kind: 'conversation',
        conversationId: 'conv-42',
      })
    })
  })

  describe('get', () => {
    it('returns a task with all related data', async () => {
      prisma.task.findUnique
        .mockResolvedValueOnce({ conversationId }) // First call for authz check
        .mockResolvedValueOnce({
          id: taskId,
          conversationId,
          sourceMessageId: null,
          title: 'My task',
          notes: 'Details',
          status: 'IN_PROGRESS',
          priority: 'HIGH',
          dueAt: null,
          aiSuggested: false,
          acceptedAt: null,
          completedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          createdBy: { id: 'user-1', displayName: 'Me', username: 'me', photoUrl: null },
          assignees: [],
          comments: [],
        })

      const result = await service.get(actor, taskId)

      expect(result).not.toBeNull()
      expect(result?.title).toBe('My task')
    })

    it('throws not-found for missing task', async () => {
      prisma.task.findUnique.mockResolvedValueOnce(null)

      await expect(service.get(actor, 'nonexistent')).rejects.toThrow()
    })
  })

  describe('update', () => {
    it('updates task fields', async () => {
      prisma.task.findUnique.mockResolvedValue({
        conversationId,
        status: 'OPEN',
        createdById: 'user-1',
      })
      prisma.task.update.mockResolvedValue({
        id: taskId,
        conversationId,
        title: 'Updated title',
        notes: null,
        status: 'OPEN',
        priority: 'LOW',
        dueAt: null,
        aiSuggested: false,
        acceptedAt: null,
        completedAt: null,
        updatedAt: new Date(),
      })

      const result = await service.update(actor, taskId, {
        title: 'Updated title',
        priority: 'LOW',
      })

      expect(result.title).toBe('Updated title')
      expect(result.priority).toBe('LOW')
    })

    it('sets completedAt when transitioning to DONE', async () => {
      prisma.task.findUnique.mockResolvedValue({
        conversationId,
        status: 'OPEN',
        createdById: 'user-1',
      })
      prisma.task.update.mockResolvedValue({
        id: taskId,
        conversationId,
        title: 'Task',
        notes: null,
        status: 'DONE',
        priority: 'NORMAL',
        dueAt: null,
        aiSuggested: false,
        acceptedAt: null,
        completedAt: new Date(),
        updatedAt: new Date(),
      })

      const result = await service.update(actor, taskId, { status: 'DONE' })

      expect(result.status).toBe('DONE')
      expect(result.completedAt).not.toBeNull()
    })

    it('audits status transitions', async () => {
      prisma.task.findUnique.mockResolvedValue({
        conversationId,
        status: 'OPEN',
        createdById: 'user-1',
      })
      prisma.task.update.mockResolvedValue({
        id: taskId,
        conversationId,
        title: 'Task',
        notes: null,
        status: 'DONE',
        priority: 'NORMAL',
        dueAt: null,
        aiSuggested: false,
        acceptedAt: null,
        completedAt: new Date(),
        updatedAt: new Date(),
      })

      await service.update(actor, taskId, { status: 'DONE' })

      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'task.transitioned',
            metadata: { from: 'OPEN', to: 'DONE' },
          }),
        }),
      )
    })

    it('requires task.transition for status changes', async () => {
      prisma.task.findUnique.mockResolvedValue({
        conversationId,
        status: 'OPEN',
        createdById: 'user-1',
      })
      // The service returns the row `update` produced, so an unmocked update resolves to
      // `undefined` and the assertion below is never reached — the test fails on a TypeError
      // instead of on the authorization it is meant to check.
      prisma.task.update.mockResolvedValue({
        id: taskId,
        conversationId,
        title: 'Task',
        notes: null,
        status: 'DONE',
        priority: 'NORMAL',
        dueAt: null,
        aiSuggested: false,
        acceptedAt: null,
        completedAt: new Date(),
        updatedAt: new Date(),
      })

      await service.update(actor, taskId, { status: 'DONE' })

      expect(authz.require).toHaveBeenCalledWith(actor, 'task.transition', {
        kind: 'conversation',
        conversationId,
      })
    })
  })

  describe('addAssignee', () => {
    it('adds an assignee to a task', async () => {
      prisma.task.findUnique.mockResolvedValue({ conversationId })
      prisma.conversation.findUnique.mockResolvedValue({ workspaceId: 'ws-1' })
      prisma.conversationMember.findMany.mockResolvedValue([{ userId: 'user-2' }])
      prisma.taskAssignee.upsert.mockResolvedValue({
        userId: 'user-2',
        assignedAt: new Date(),
        user: { id: 'user-2', displayName: 'User 2', username: 'user2' },
      })

      const result = await service.addAssignee(actor, taskId, { userId: 'user-2' })

      expect(result.userId).toBe('user-2')
      expect(authz.require).toHaveBeenCalledWith(actor, 'task.assign', {
        kind: 'workspace',
        workspaceId: 'ws-1',
      })
    })
  })

  describe('addComment', () => {
    it('adds a comment to a task', async () => {
      prisma.task.findUnique.mockResolvedValue({ conversationId })
      prisma.taskComment.create.mockResolvedValue({
        id: 'comment-1',
        body: 'Looks good',
        createdAt: new Date(),
        author: { id: 'user-2', displayName: 'User 2', username: 'user2' },
      })

      const result = await service.addComment(actor, taskId, {
        body: 'Looks good',
      })

      expect(result.body).toBe('Looks good')
    })
  })

  describe('accept', () => {
    it('accepts an AI-suggested task', async () => {
      prisma.task.findUnique.mockResolvedValue({
        aiSuggested: true,
        acceptedAt: null,
        conversationId,
        assignees: [{ userId: 'user-1' }],
      })

      const result = await service.accept(actor, taskId)

      expect(result.accepted).toBe(true)
      expect(prisma.task.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: taskId },
          data: { acceptedAt: expect.any(Date) },
        }),
      )
    })

    it('rejects accepting a non-AI task', async () => {
      prisma.task.findUnique.mockResolvedValue({
        aiSuggested: false,
        acceptedAt: null,
        conversationId,
        assignees: [],
      })

      await expect(service.accept(actor, taskId)).rejects.toThrow()
    })

    it('is idempotent when already accepted', async () => {
      prisma.task.findUnique.mockResolvedValue({
        aiSuggested: true,
        acceptedAt: new Date(),
        conversationId,
        assignees: [],
      })

      const result = await service.accept(actor, taskId)

      expect(result.accepted).toBe(true)
      expect(prisma.task.update).not.toHaveBeenCalled()
    })
  })
})