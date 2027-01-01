import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { RemindersService } from '../src/reminders/reminders.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import type { AuthzService } from '../src/authz/authz.service'

describe('RemindersService', () => {
  let service: RemindersService
  let prisma: ReturnType<typeof createMockPrisma>
  const actor = { userId: 'user-1', sessionId: 'session-1' }
  const reminderId = 'reminder-1'
  const baseReminder = {
    id: reminderId,
    body: 'Meeting in 10 minutes',
    remindAt: new Date(Date.now() + 600_000),
    status: 'PENDING' as const,
    createdAt: new Date(),
    updatedAt: new Date(),
    createdById: actor.userId,
    targetUserId: 'user-2',
    conversationId: null,
    sourceMessageId: null,
    sentAt: null,
    failureReason: null,
    idempotencyKey: 'idem-001',
  }

  const now = new Date()

  function createMockPrisma() {
    return {
      reminder: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        count: vi.fn(),
      },
      conversationMember: {
        findFirst: vi.fn(),
      },
      message: {
        findFirst: vi.fn(),
      },
      $transaction: vi.fn(),
      auditLog: { create: vi.fn() },
    }
  }

  beforeEach(() => {
    vi.useFakeTimers({ now: now })
    prisma = createMockPrisma()

    // A reminder may name a conversation and a source message; neither unit test needs the check
    // to deny, so this only has to exist. The denial itself is covered against a real database in
    // `access-boundaries.spec.ts`.
    const authz = { require: vi.fn() }

    service = new RemindersService(
      prisma as unknown as PrismaService,
      authz as unknown as AuthzService,
    )
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('create', () => {
    it('creates a reminder for oneself', async () => {
      prisma.reminder.findUnique.mockResolvedValue(null)
      prisma.reminder.create.mockResolvedValue({
        ...baseReminder,
        createdBy: { id: actor.userId, displayName: 'Me' },
        targetUser: { id: actor.userId, displayName: 'Me', username: 'me' },
      })

      const result = await service.create(actor, {
        targetUserId: actor.userId,
        body: 'Standup in 5',
        remindAt: new Date(Date.now() + 300_000),
        idempotencyKey: 'idem-002',
      })

      expect(prisma.reminder.create).toHaveBeenCalled()
      expect(result.body).toBe('Meeting in 10 minutes')
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            actorId: actor.userId,
            action: 'reminder.created',
          }),
        }),
      )
    })

    it('checks shared membership for other-user reminders', async () => {
      prisma.conversationMember.findFirst.mockResolvedValue(null)

      await expect(
        service.create(actor, {
          targetUserId: 'user-3',
          body: 'Reminder for other',
          remindAt: new Date(Date.now() + 600_000),
          idempotencyKey: 'idem-003',
        }),
      ).rejects.toThrow()
    })

    it('returns existing reminder on idempotency match', async () => {
      prisma.reminder.findUnique.mockResolvedValue({
        ...baseReminder,
        createdBy: { id: actor.userId, displayName: 'Me' },
      })

      const existingReminder = await service.create(actor, {
        targetUserId: actor.userId,
        body: 'Duplicate reminder',
        remindAt: new Date(Date.now() + 600_000),
        idempotencyKey: 'idem-001',
      })

      expect(existingReminder.id).toBe(reminderId)
      expect(prisma.reminder.create).not.toHaveBeenCalled()
    })
  })

  describe('list', () => {
    it('lists reminders for the current user', async () => {
      prisma.reminder.findMany.mockResolvedValue([
        {
          ...baseReminder,
          createdBy: { id: actor.userId, displayName: 'Me', username: 'me' },
          conversationId: null,
          sourceMessageId: null,
          sentAt: null,
        },
      ])
      prisma.reminder.count.mockResolvedValue(1)

      const result = await service.list(actor, { limit: 50, offset: 0 })

      expect(result.data).toHaveLength(1)
      expect(result.total).toBe(1)
      expect(prisma.reminder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { targetUserId: actor.userId },
        }),
      )
    })

    it('filters by status', async () => {
      prisma.reminder.findMany.mockResolvedValue([])
      prisma.reminder.count.mockResolvedValue(0)

      await service.list(actor, { status: 'PENDING', limit: 50, offset: 0 })

      expect(prisma.reminder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { targetUserId: actor.userId, status: 'PENDING' },
        }),
      )
    })
  })

  describe('get', () => {
    it('returns a reminder for the target user', async () => {
      prisma.reminder.findUnique.mockResolvedValue({
        ...baseReminder,
        createdBy: { id: 'user-2', displayName: 'Other', username: 'other', photoUrl: null },
        targetUser: { id: actor.userId, displayName: 'Me', username: 'me', photoUrl: null },
        sentAt: null,
        failureReason: null,
        conversationId: null,
        sourceMessageId: null,
        updatedAt: now,
      })

      const result = await service.get(actor, reminderId)

      expect(result).not.toBeNull()
      expect(result?.id).toBe(reminderId)
    })

    it('allows creator to view', async () => {
      prisma.reminder.findUnique.mockResolvedValue({
        ...baseReminder,
        createdBy: { id: actor.userId, displayName: 'Me', username: 'me', photoUrl: null },
        targetUser: { id: 'user-2', displayName: 'Other', username: 'other', photoUrl: null },
        sentAt: null,
        failureReason: null,
        conversationId: null,
        sourceMessageId: null,
        updatedAt: now,
      })

      const result = await service.get(actor, reminderId)

      expect(result?.id).toBe(reminderId)
    })

    it('hides reminder from strangers', async () => {
      prisma.reminder.findUnique.mockResolvedValue({
        ...baseReminder,
        createdBy: { id: 'user-2', displayName: 'Other', username: 'other', photoUrl: null },
        targetUser: { id: 'user-3', displayName: 'Stranger', username: 'stranger', photoUrl: null },
        sentAt: null,
        failureReason: null,
        conversationId: null,
        sourceMessageId: null,
        updatedAt: now,
      })

      await expect(service.get(actor, reminderId)).rejects.toThrow()
    })

    it('throws not-found for missing reminder', async () => {
      prisma.reminder.findUnique.mockResolvedValue(null)

      await expect(service.get(actor, 'nonexistent')).rejects.toThrow()
    })
  })

  describe('update', () => {
    it('updates reminder body and time', async () => {
      const newRemindAt = new Date(Date.now() + 3_600_000)
      prisma.reminder.findUnique
        .mockResolvedValueOnce(baseReminder)
        .mockResolvedValueOnce({
          ...baseReminder,
          body: 'Updated reminder',
          remindAt: newRemindAt,
          updatedAt: now,
        })
      prisma.reminder.update.mockResolvedValue({
        id: reminderId,
        body: 'Updated reminder',
        remindAt: newRemindAt,
        status: 'PENDING',
        createdAt: now,
        updatedAt: now,
      })

      const result = await service.update(actor, reminderId, {
        body: 'Updated reminder',
        remindAt: newRemindAt,
      })

      expect(result.body).toBe('Updated reminder')
    })

    it('cancels a reminder', async () => {
      prisma.reminder.findUnique.mockResolvedValue(baseReminder)
      prisma.reminder.update.mockResolvedValue({
        id: reminderId,
        body: baseReminder.body,
        remindAt: baseReminder.remindAt,
        status: 'CANCELLED',
        createdAt: now,
        updatedAt: now,
      })

      const result = await service.update(actor, reminderId, { status: 'CANCELLED' })

      expect(result.status).toBe('CANCELLED')
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ action: 'reminder.cancelled' }),
        }),
      )
    })

    it('rejects update from a stranger', async () => {
      const strangerActor = { userId: 'stranger', sessionId: 'session-x' }
      prisma.reminder.findUnique.mockResolvedValue(baseReminder)

      await expect(
        service.update(strangerActor, reminderId, { body: 'Hacked' }),
      ).rejects.toThrow()
    })

    it('allows target user to cancel', async () => {
      const targetActor = { userId: 'user-2', sessionId: 'session-2' }
      prisma.reminder.findUnique.mockResolvedValue({
        ...baseReminder,
        targetUserId: 'user-2',
      })
      prisma.reminder.update.mockResolvedValue({
        id: reminderId,
        body: baseReminder.body,
        remindAt: baseReminder.remindAt,
        status: 'CANCELLED',
        createdAt: now,
        updatedAt: now,
      })

      const result = await service.update(targetActor, reminderId, {
        status: 'CANCELLED',
      })

      expect(result.status).toBe('CANCELLED')
    })
  })
})