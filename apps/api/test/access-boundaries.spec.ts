import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { JwtService } from '@nestjs/jwt'
import { env } from '@willow/config'
import { AuthzService, type Actor } from '../src/authz/authz.service'
import { TasksService } from '../src/tasks/tasks.service'
import { RemindersService } from '../src/reminders/reminders.service'
import { TokenService } from '../src/auth/token.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import { createTenant, createUser, prisma, resetDatabase, type TenantFixture } from './fixtures'

/**
 * The access boundaries the audit says are missing — F01 to F05 of
 * `docs/audits/AUDIT_2026-09-15.md`.
 *
 * Those findings were derived by reading code. Reading code is how they were found, so reading it
 * again cannot confirm them; only an attempt that *succeeds* where it should fail can. Every test
 * below is written to fail against the code as it stood, and each one is a negative: an actor who
 * must not reach something, reaching for it.
 *
 * These run against a real PostgreSQL database rather than a mock, because F01 and F02 are about
 * what a *query* filters, and a mock asserts the query you wrote rather than the rows that come
 * back. The whole class of defect here is a filter that was never added.
 */
describe('access boundaries (F01–F03)', () => {
  const prismaService = prisma as unknown as PrismaService
  const authz = new AuthzService(prismaService)
  const tasks = new TasksService(prismaService, authz)
  const reminders = new RemindersService(prismaService, authz)

  let aski: TenantFixture
  let starfindo: TenantFixture

  /** `sessionId` is deliberately present and meaningless: no implementation reads it. */
  const actor = (userId: string): Actor => ({ userId, sessionId: 'test-session' })

  beforeAll(async () => {
    await resetDatabase()
    aski = await createTenant('Aski')
    starfindo = await createTenant('Starfindo')
  })

  afterAll(async () => {
    await resetDatabase()
    await prisma.$disconnect()
  })

  describe('F01 — listing tasks must not cross a tenant boundary', () => {
    it('does not return another tenant’s task through the assignedTo filter', async () => {
      const task = await tasks.create(actor(aski.ownerId), {
        conversationId: aski.conversationId,
        title: 'ASKI supplier contract — terms are confidential',
        notes: 'Payment schedule and penalty clauses',
        priority: 'HIGH',
        assigneeIds: [aski.memberId],
      })

      // `assignedTo` is a free uuid in the query string. Nothing in the request says which tenant
      // the caller may see, so the service has to derive it.
      const leaked = await tasks.list(actor(starfindo.ownerId), {
        assignedTo: aski.memberId,
        limit: 50,
        offset: 0,
      })

      expect(leaked.data.map((t) => t.id)).not.toContain(task.id)
      expect(leaked.data).toEqual([])
      expect(leaked.total).toBe(0)
    })

    it('does not return another tenant’s task even when the assignee is named directly', async () => {
      const task = await tasks.create(actor(aski.ownerId), {
        conversationId: aski.conversationId,
        title: 'ASKI pricing model',
        priority: 'NORMAL',
        assigneeIds: [aski.ownerId],
      })

      const leaked = await tasks.list(actor(starfindo.memberId), {
        assignedTo: aski.ownerId,
        limit: 50,
        offset: 0,
      })

      expect(leaked.data.map((t) => t.id)).not.toContain(task.id)
    })

    it('stops showing a task to a member who has left the conversation', async () => {
      const leaver = await createTenant('Leaver')

      const task = await tasks.create(actor(leaver.ownerId), {
        conversationId: leaver.conversationId,
        title: 'Assigned while still a member',
        priority: 'NORMAL',
        assigneeIds: [leaver.memberId],
      })

      await prisma.conversationMember.updateMany({
        where: { conversationId: leaver.conversationId, userId: leaver.memberId },
        data: { leftAt: new Date() },
      })

      // The default listing — "tasks assigned to me" — filters on the assignee row and never asks
      // whether that person is still in the room. Leaving removed their access; their assignment
      // row outlived it.
      const mine = await tasks.list(actor(leaver.memberId), { limit: 50, offset: 0 })

      expect(mine.data.map((t) => t.id)).not.toContain(task.id)
      expect(mine.total).toBe(0)
    })
  })

  describe('F03 — assignment must respect membership', () => {
    it('refuses to create a task assigned to someone outside the conversation', async () => {
      await expect(
        tasks.create(actor(aski.ownerId), {
          conversationId: aski.conversationId,
          title: 'Offered to the wrong tenant',
          priority: 'NORMAL',
          assigneeIds: [starfindo.memberId],
        }),
      ).rejects.toThrow()
    })

    it('refuses to create a task assigned to someone who left', async () => {
      const leaver = await createTenant('LeaverTwo')

      await prisma.conversationMember.updateMany({
        where: { conversationId: leaver.conversationId, userId: leaver.memberId },
        data: { leftAt: new Date() },
      })

      await expect(
        tasks.create(actor(leaver.ownerId), {
          conversationId: leaver.conversationId,
          title: 'Offered to a former member',
          priority: 'NORMAL',
          assigneeIds: [leaver.memberId],
        }),
      ).rejects.toThrow()
    })

    it('refuses to add an assignee from another tenant', async () => {
      const task = await tasks.create(actor(aski.ownerId), {
        conversationId: aski.conversationId,
        title: 'Open task',
        priority: 'NORMAL',
      })

      await expect(
        tasks.addAssignee(actor(aski.ownerId), task.id, { userId: starfindo.memberId }),
      ).rejects.toThrow()
    })
  })

  describe('F02 — idempotency keys are not a way to read someone else’s reminder', () => {
    it('does not return an existing reminder to a different user', async () => {
      const key = `audit-f02-${Date.now()}`

      const mine = await reminders.create(actor(aski.memberId), {
        targetUserId: aski.memberId,
        body: 'ASKI board decision — confidential',
        remindAt: new Date(Date.now() + 3_600_000),
        idempotencyKey: key,
      })

      const theirs = await reminders.create(actor(starfindo.memberId), {
        targetUserId: starfindo.memberId,
        body: 'My own note',
        remindAt: new Date(Date.now() + 3_600_000),
        idempotencyKey: key,
      })

      expect(theirs.id).not.toBe(mine.id)
      expect(theirs.body).not.toBe('ASKI board decision — confidential')
    })

    it('still returns the same reminder to the same user on a genuine retry', async () => {
      const key = `audit-f02-retry-${Date.now()}`

      const first = await reminders.create(actor(aski.ownerId), {
        targetUserId: aski.ownerId,
        body: 'Retry me',
        remindAt: new Date(Date.now() + 3_600_000),
        idempotencyKey: key,
      })

      const second = await reminders.create(actor(aski.ownerId), {
        targetUserId: aski.ownerId,
        body: 'Retry me',
        remindAt: new Date(Date.now() + 3_600_000),
        idempotencyKey: key,
      })

      // The fix must not be "reject every replay" — retrying is the reason the key exists.
      expect(second.id).toBe(first.id)
    })
  })
})

/**
 * F05 — rotation is a read, then a create, then an update, with no lock and no compare-and-set.
 *
 * Two callers holding the same refresh token can both pass the `rotatedToId === null` check before
 * either writes. Both successors are then live, but the parent can only point at one — so the other
 * is unreachable from the chain, and `revokeChain` never touches it. A stolen token rotated
 * alongside the real client therefore survives the revocation that reuse detection is supposed to
 * trigger.
 *
 * Asserted as an invariant rather than as a race outcome, so the test does not depend on getting the
 * interleaving right: every session this user has must be reachable from the token that produced it.
 */
describe('F05 — refresh rotation is atomic', () => {
  const prismaService = prisma as unknown as PrismaService

  const tokenService = new TokenService(
    prismaService,
    new JwtService({
      secret: env().JWT_SECRET,
      signOptions: { issuer: 'willow', audience: 'willow-app' },
      verifyOptions: { issuer: 'willow', audience: 'willow-app' },
    }),
  )

  afterAll(async () => {
    await resetDatabase()
    await prisma.$disconnect()
  })

  it('produces exactly one successor and leaves no session outside the chain', async () => {
    const userId = await createUser('Rotator')

    const device = await prisma.device.create({
      data: { userId, installationId: crypto.randomUUID(), platform: 'web' },
      select: { id: true },
    })

    const session = await prisma.session.create({
      data: {
        userId,
        deviceId: device.id,
        // Overwritten by `issue()` below; unique only so the row can be inserted.
        refreshTokenHash: 'f'.repeat(64),
        expiresAt: new Date(Date.now() + 86_400_000),
      },
      select: { id: true },
    })

    const tokens = await tokenService.issue(userId, session.id)

    const attempts = await Promise.allSettled(
      Array.from({ length: 8 }, () => tokenService.rotate(tokens.refreshToken)),
    )
    const succeeded = attempts.filter((a) => a.status === 'fulfilled')

    expect(succeeded).toHaveLength(1)

    // Walk the chain the way revokeChain does, then confirm it covers every session.
    const reachable = new Set<string>([session.id])
    let current: string | null = session.id
    while (current !== null) {
      const row: { rotatedToId: string | null } | null = await prisma.session.findUnique({
        where: { id: current },
        select: { rotatedToId: true },
      })
      current = row?.rotatedToId ?? null
      if (current !== null && !reachable.has(current)) reachable.add(current)
    }

    const all = await prisma.session.findMany({ where: { userId }, select: { id: true } })
    const unreachable = all.map((s) => s.id).filter((id) => !reachable.has(id))

    expect(unreachable).toEqual([])
  })
})
