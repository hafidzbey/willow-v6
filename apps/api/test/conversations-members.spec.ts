import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { ConversationsService } from '../src/conversations/conversations.service'
import { MessagesService } from '../src/conversations/messages.service'
import { OutboxService } from '../src/outbox/outbox.service'
import { AuthzService } from '../src/authz/authz.service'
import { MemoryConsistencyService } from '../src/ai/memory-consistency.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import { unlimitedRateLimit, createTenant, prisma, resetDatabase, type TenantFixture } from './fixtures'

/**
 * The conversation list is how a client learns who is in a room and what was last said, without
 * making one request per conversation. The members endpoint is the same information for a single
 * room. Both must respect the same photo privacy rule as a public profile: a photo hidden on
 * `GET /users/{id}` is hidden here, not read straight off the row.
 */
describe('conversation members and last message', () => {
  const db = prisma as unknown as PrismaService
  const outbox = new OutboxService()
  const authz = new AuthzService(db)
  const messages = new MessagesService(db, outbox, authz, new MemoryConsistencyService(db), unlimitedRateLimit)
  const conversations = new ConversationsService(db, outbox, authz)

  let tenant: TenantFixture

  const actor = (userId: string) => ({ userId, sessionId: 'test-session', installationId: 'install-test-session' })

  beforeAll(async () => {
    await resetDatabase()
  })

  beforeEach(async () => {
    await resetDatabase()
    tenant = await createTenant('MemberProbe')
  })

  afterAll(async () => {
    await resetDatabase()
    await prisma.$disconnect()
  })

  describe('GET /v1/conversations', () => {
    it('carries members and the newest message on every item', async () => {
      const sent = await messages.send(actor(tenant.ownerId), {
        conversationId: tenant.conversationId,
        clientMessageId: randomUUID(),
        body: 'halo',
      })

      const items = await conversations.list(actor(tenant.ownerId))
      const item = items[0]
      if (item === undefined) throw new Error('expected a conversation in the list')

      expect(item).toBeDefined()
      expect(item.members.map((m) => m.userId).sort()).toEqual(
        [tenant.ownerId, tenant.memberId].sort(),
      )
      expect(item.members.every((m) => typeof m.displayName === 'string')).toBe(true)

      expect(item.lastMessage).toEqual({
        id: sent.message.id,
        senderId: tenant.ownerId,
        body: 'halo',
        seq: sent.message.seq,
        createdAt: sent.message.createdAt,
      })
      expect(typeof item.lastMessageAt).toBe('string')
    })

    it('returns a null last message for a room with no messages', async () => {
      const items = await conversations.list(actor(tenant.ownerId))
      const item = items[0]
      if (item === undefined) throw new Error('expected a conversation in the list')

      expect(item).toBeDefined()
      expect(item.lastMessage).toBeNull()
      expect(item.members).toHaveLength(2)
    })

    it('keeps a deleted newest message but empties its body', async () => {
      const sent = await messages.send(actor(tenant.ownerId), {
        conversationId: tenant.conversationId,
        clientMessageId: randomUUID(),
        body: 'ini akan dihapus',
      })

      await messages.deleteForEveryone(actor(tenant.ownerId), sent.message.id)

      const items = await conversations.list(actor(tenant.ownerId))
      const item = items[0]
      if (item === undefined) throw new Error('expected a conversation in the list')

      expect(item.lastMessage).toMatchObject({
        id: sent.message.id,
        senderId: tenant.ownerId,
        seq: sent.message.seq,
      })
      // MessagePreview has no deletedAt field, so deletion is expressed as an empty body.
      expect(item.lastMessage?.body).toBe('')
    })
  })

  describe('photo privacy is applied through the public projection', () => {
    it('hides a member photo the viewer is not permitted to see', async () => {
      await prisma.user.update({
        where: { id: tenant.ownerId },
        data: { photoUrl: 'https://cdn.willow.app/u/owner.jpg' },
      })
      await prisma.user.update({
        where: { id: tenant.memberId },
        data: { photoUrl: 'https://cdn.willow.app/u/member.jpg' },
      })
      await prisma.userPrivacySettings.create({
        data: { userId: tenant.memberId, photoVisibility: 'NOBODY' },
      })

      const byOwner = await conversations.getMembers(actor(tenant.ownerId), tenant.conversationId)
      const ownerSeesMember = byOwner.items.find((m) => m.userId === tenant.memberId)
      const ownerSeesSelf = byOwner.items.find((m) => m.userId === tenant.ownerId)

      expect(ownerSeesMember?.photoUrl).toBeNull()
      // A user always sees their own photo, even under a NOBODY setting.
      expect(ownerSeesSelf?.photoUrl).toBe('https://cdn.willow.app/u/owner.jpg')

      // The list and the members endpoint agree: the same member is hidden in both.
      const items = await conversations.list(actor(tenant.ownerId))
      const item = items[0]
      if (item === undefined) throw new Error('expected a conversation in the list')
      expect(item.members.find((m) => m.userId === tenant.memberId)?.photoUrl).toBeNull()
    })

    it('shows a photo to a viewer the setting permits', async () => {
      await prisma.user.update({
        where: { id: tenant.ownerId },
        data: { photoUrl: 'https://cdn.willow.app/u/owner.jpg' },
      })

      const byMember = await conversations.getMembers(actor(tenant.memberId), tenant.conversationId)
      const memberSeesOwner = byMember.items.find((m) => m.userId === tenant.ownerId)

      // Owner has no privacy row, so photoVisibility defaults to EVERYONE.
      expect(memberSeesOwner?.photoUrl).toBe('https://cdn.willow.app/u/owner.jpg')
    })
  })

  describe('GET /v1/conversations/{id}/members authorization', () => {
    it('refuses a non-member', async () => {
      await expect(
        conversations.getMembers(actor(tenant.outsiderId), tenant.conversationId),
      ).rejects.toMatchObject({ response: { error: 'NOT_FOUND' } })
    })

    it('returns 404 for a room that does not exist', async () => {
      await expect(
        conversations.getMembers(actor(tenant.ownerId), randomUUID()),
      ).rejects.toMatchObject({ response: { error: 'NOT_FOUND' } })
    })
  })
})
