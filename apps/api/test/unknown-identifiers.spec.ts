import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { HttpException } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import { ContactsService } from '../src/contacts/contacts.service'
import { ConversationsService } from '../src/conversations/conversations.service'
import { OutboxService } from '../src/outbox/outbox.service'
import { AuthzService } from '../src/authz/authz.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import { unlimitedRateLimit, createTenant, prisma, resetDatabase, type TenantFixture } from './fixtures'

/**
 * An identifier that names nobody.
 *
 * Both routes below take a user id from the caller and put it in a foreign key. Neither asked
 * whether the row it named exists, so both answered `Internal server error` —
 * `blocked_users_blocked_id_fkey` and the conversation-members constraint respectively. A 500 is
 * the one answer a client can do nothing with: it looks like a crash, invites a blind retry, and
 * hides a decision the server never made.
 *
 * Found by `test/e2e/route-authz.e2e.mjs`, which calls all 64 published operations as a signed-in
 * account that belongs to nothing and treats any 5xx as a failure (§W-03).
 *
 * The positive cases are here because a fix that refuses everything would satisfy the negative
 * ones: a real person can still be blocked, and a real person can still be chatted with.
 */
describe('an identifier that names nobody', () => {
  const db = prisma as unknown as PrismaService
  const authz = new AuthzService(db)
  const conversations = new ConversationsService(db, new OutboxService(), authz)
  const contacts = new ContactsService(db, unlimitedRateLimit)

  const actor = (userId: string) => ({ userId, sessionId: 'test-session' })

  let tenant: TenantFixture

  beforeAll(async () => {
    await resetDatabase()
  })

  beforeEach(async () => {
    await resetDatabase()
    tenant = await createTenant('Nusantara')
  })

  afterAll(async () => {
    await resetDatabase()
    await prisma.$disconnect()
  })

  /** The refusal the caller received, or null if the call succeeded. */
  async function refusal(work: Promise<unknown>) {
    try {
      await work
      return null
    } catch (error) {
      if (error instanceof HttpException) {
        return { status: error.getStatus(), ...(error.getResponse() as Record<string, unknown>) }
      }
      throw error
    }
  }

  const personal = (otherUserId: string) =>
    conversations.create(actor(tenant.ownerId), {
      scope: 'PERSONAL',
      privacyMode: 'PRIVATE_ROOM',
      memberIds: [otherUserId],
    })

  describe('a personal conversation', () => {
    it('with an account that does not exist is a 404, not a foreign-key 500', async () => {
      const answer = await refusal(personal(randomUUID()))

      expect(answer).toMatchObject({ status: 404, error: 'NOT_FOUND' })
    })

    it('with an account that has been deleted is a 404 as well', async () => {
      const gone = tenant.outsiderId
      await prisma.user.update({ where: { id: gone }, data: { deletedAt: new Date() } })

      const answer = await refusal(personal(gone))

      expect(answer).toMatchObject({ status: 404, error: 'NOT_FOUND' })
    })

    it('with a real person still opens, and opening it twice returns the same room', async () => {
      const first = await personal(tenant.memberId)
      const second = await personal(tenant.memberId)

      expect(first.memberIds.sort()).toEqual([tenant.memberId, tenant.ownerId].sort())
      expect(second.id).toBe(first.id)
      expect(second.alreadyExisted).toBe(true)
    })
  })

  describe('blocking', () => {
    it('an account that does not exist is a 404, not a foreign-key 500', async () => {
      const answer = await refusal(contacts.block(tenant.ownerId, randomUUID()))

      expect(answer).toMatchObject({ status: 404, error: 'NOT_FOUND' })
    })

    it('an account that has been deleted is a 404 as well', async () => {
      const gone = tenant.outsiderId
      await prisma.user.update({ where: { id: gone }, data: { deletedAt: new Date() } })

      const answer = await refusal(contacts.block(tenant.ownerId, gone))

      expect(answer).toMatchObject({ status: 404, error: 'NOT_FOUND' })
    })

    it('yourself is refused, so a block row never means nothing at all', async () => {
      const answer = await refusal(contacts.block(tenant.ownerId, tenant.ownerId))

      expect(answer).toMatchObject({ status: 400 })
      expect(await prisma.blockedUser.count({ where: { blockerId: tenant.ownerId } })).toBe(0)
    })

    it('a real person is blocked once, and blocking again changes nothing', async () => {
      await contacts.block(tenant.ownerId, tenant.memberId)
      await contacts.block(tenant.ownerId, tenant.memberId)

      const rows = await prisma.blockedUser.findMany({
        where: { blockerId: tenant.ownerId, blockedId: tenant.memberId },
      })
      expect(rows).toHaveLength(1)

      await contacts.unblock(tenant.ownerId, tenant.memberId)
      expect(await prisma.blockedUser.count({ where: { blockerId: tenant.ownerId } })).toBe(0)
    })
  })
})
