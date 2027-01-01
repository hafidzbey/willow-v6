import { randomUUID } from 'node:crypto'
import type { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { MemoryConsistencyService } from '../src/ai/memory-consistency.service'
import { AuthGuard } from '../src/auth/auth.guard'
import { AuthzService } from '../src/authz/authz.service'
import { ConversationsController } from '../src/conversations/conversations.controller'
import { ConversationsService } from '../src/conversations/conversations.service'
import { conversationDetailSchema } from '../src/conversations/dto'
import { MessagesService } from '../src/conversations/messages.service'
import { GroupsService } from '../src/groups/groups.service'
import { OutboxService } from '../src/outbox/outbox.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import {
  createPersonalConversation,
  createTenant,
  createUser,
  prisma,
  resetDatabase,
  unlimitedRateLimit,
  type TenantFixture,
} from './fixtures'

/**
 * Integration coverage for:
 * - Issue #40 (Option 1): `Conversation.type` stays synchronized to `'GROUP'` whenever a room
 *   carries a `Group` row or grows to 3+ members, without breaking personal 1:1 direct lookup.
 * - Issue #42: `GET /v1/conversations/:id` returns room metadata, active privacy-filtered
 *   participants, latest visible non-deleted message (respecting guest history floor), and
 *   callerCursor; returns 404 for strangers/missing rooms and 400 for non-UUID path params.
 */
describe('conversation detail (Issue #42) and type sync (Issue #40)', () => {
  const db = prisma as unknown as PrismaService
  const outbox = new OutboxService()
  const authz = new AuthzService(db)
  const conversations = new ConversationsService(db, outbox, authz)
  const messages = new MessagesService(
    db,
    outbox,
    authz,
    new MemoryConsistencyService(db),
    unlimitedRateLimit,
  )
  const groups = new GroupsService(db, outbox, authz)

  let tenant: TenantFixture
  let thirdMemberId: string

  const actor = (userId: string) => ({
    userId,
    sessionId: `session-${userId}`,
    installationId: `install-${userId}`,
  })

  async function addWorkspaceMember(userId: string): Promise<void> {
    await prisma.organizationMember.create({
      data: { organizationId: tenant.organizationId, userId, role: 'MEMBER' },
    })
    await prisma.workspaceMember.create({
      data: { workspaceId: tenant.workspaceId, userId, role: 'MEMBER' },
    })
  }

  beforeAll(async () => {
    await resetDatabase()
  })

  beforeEach(async () => {
    await resetDatabase()
    tenant = await createTenant('ConvDetail')
    thirdMemberId = await createUser('Tiga')
    await addWorkspaceMember(thirdMemberId)
  })

  afterAll(async () => {
    await resetDatabase()
    await prisma.$disconnect()
  })

  describe('Issue #40: Conversation.type synchronization', () => {
    it('sets Conversation.type = GROUP for a 2-person titled room created via POST /conversations', async () => {
      const created = await conversations.create(actor(tenant.ownerId), {
        scope: 'ORGANIZATION',
        privacyMode: 'PRIVATE_ROOM',
        workspaceId: tenant.workspaceId,
        memberIds: [tenant.memberId],
        title: 'Dua Orang Bertajuk',
      })

      expect(created.type).toBe('GROUP')
      expect(created.title).toBe('Dua Orang Bertajuk')
      expect(created.memberIds).toHaveLength(2)

      const stored = await prisma.conversation.findUnique({
        where: { id: created.id },
        select: { type: true, group: { select: { id: true, name: true } } },
      })
      expect(stored?.type).toBe('GROUP')
      expect(stored?.group?.name).toBe('Dua Orang Bertajuk')

      const listed = await conversations.list(actor(tenant.ownerId))
      const entry = listed.find((c) => c.id === created.id)
      expect(entry?.type).toBe('GROUP')
      expect(entry?.title).toBe('Dua Orang Bertajuk')

      const groupList = await groups.list(actor(tenant.ownerId), 50)
      const groupEntry = groupList.groups.find((g) => g.conversationId === created.id)
      expect(groupEntry).toMatchObject({
        name: 'Dua Orang Bertajuk',
        memberCount: 2,
        myRole: 'OWNER',
      })
    })

    it('keeps an untitled 2-person workspace room DIRECT and makes an untitled 3-person room GROUP', async () => {
      const twoPerson = await conversations.create(actor(tenant.ownerId), {
        scope: 'ORGANIZATION',
        privacyMode: 'PRIVATE_ROOM',
        workspaceId: tenant.workspaceId,
        memberIds: [tenant.memberId],
      })
      expect(twoPerson.type).toBe('DIRECT')
      expect(twoPerson.title).toBeNull()

      const threePerson = await conversations.create(actor(tenant.ownerId), {
        scope: 'ORGANIZATION',
        privacyMode: 'PRIVATE_ROOM',
        workspaceId: tenant.workspaceId,
        memberIds: [tenant.memberId, thirdMemberId],
      })
      expect(threePerson.type).toBe('GROUP')
      expect(threePerson.title).toBeNull()
    })

    it('updates Conversation.type to GROUP in the same transaction when adding a 3rd member via POST /groups/:id/members', async () => {
      // Simulate a legacy 2-person titled room whose Conversation.type was written as DIRECT.
      const legacy = await prisma.conversation.create({
        data: {
          type: 'DIRECT',
          scope: 'ORGANIZATION',
          organizationId: tenant.organizationId,
          workspaceId: tenant.workspaceId,
          privacyMode: 'PRIVATE_ROOM',
          members: {
            create: [{ userId: tenant.ownerId }, { userId: tenant.memberId }],
          },
          group: {
            create: {
              name: 'Warisan Dua Orang',
              createdById: tenant.ownerId,
              members: {
                create: [
                  { userId: tenant.ownerId, role: 'OWNER' },
                  { userId: tenant.memberId, role: 'MEMBER' },
                ],
              },
            },
          },
        },
        select: { id: true, type: true, group: { select: { id: true } } },
      })

      expect(legacy.type).toBe('DIRECT')
      const groupId = legacy.group!.id

      const afterAdd = await groups.addMembers(actor(tenant.ownerId), groupId, [thirdMemberId])
      expect(afterAdd.members).toHaveLength(3)

      const updated = await prisma.conversation.findUnique({
        where: { id: legacy.id },
        select: { type: true },
      })
      expect(updated?.type).toBe('GROUP')

      const detail = await conversations.getById(actor(tenant.ownerId), legacy.id)
      expect(detail.type).toBe('GROUP')
      expect(detail.participants).toHaveLength(3)
    })

    it('direct personal chat lookup still returns the direct room and never collides with shared groups', async () => {
      const sharedGroup = await groups.create(actor(tenant.ownerId), {
        name: 'Grup Berdua',
        memberIds: [tenant.memberId],
      })

      // Even a legacy personal row carrying a Group with stale type='DIRECT' must not collide.
      const legacyGroupedPersonal = await prisma.conversation.create({
        data: {
          type: 'DIRECT',
          scope: 'PERSONAL',
          privacyMode: 'PRIVATE_ROOM',
          members: {
            create: [{ userId: tenant.ownerId }, { userId: tenant.memberId }],
          },
          group: {
            create: {
              name: 'Grup Warisan',
              createdById: tenant.ownerId,
            },
          },
        },
        select: { id: true },
      })

      const direct = await conversations.create(actor(tenant.ownerId), {
        scope: 'PERSONAL',
        privacyMode: 'PRIVATE_ROOM',
        memberIds: [tenant.memberId],
      })

      expect(direct.alreadyExisted).toBe(false)
      expect(direct.type).toBe('DIRECT')
      expect(direct.id).not.toBe(sharedGroup.conversationId)
      expect(direct.id).not.toBe(legacyGroupedPersonal.id)

      const reopened = await conversations.create(actor(tenant.memberId), {
        scope: 'PERSONAL',
        privacyMode: 'PRIVATE_ROOM',
        memberIds: [tenant.ownerId],
      })

      expect(reopened.alreadyExisted).toBe(true)
      expect(reopened.type).toBe('DIRECT')
      expect(reopened.id).toBe(direct.id)
    })
  })

  describe('Issue #42: GET /v1/conversations/:id service behavior', () => {
    it('returns room metadata, active participants, latest non-deleted message, and callerCursor', async () => {
      const room = await conversations.create(actor(tenant.ownerId), {
        scope: 'ORGANIZATION',
        privacyMode: 'AI_WORKSPACE',
        workspaceId: tenant.workspaceId,
        memberIds: [tenant.memberId, thirdMemberId],
        title: 'Koordinasi Produk',
      })

      await messages.send(actor(tenant.ownerId), {
        conversationId: room.id,
        clientMessageId: randomUUID(),
        body: 'pesan pertama',
      })
      const second = await messages.send(actor(tenant.memberId), {
        conversationId: room.id,
        clientMessageId: randomUUID(),
        body: 'pesan kedua',
      })

      // Remove thirdMemberId so we verify participants includes only active members.
      await conversations.removeMember(actor(tenant.ownerId), room.id, thirdMemberId)

      // Advance member's read cursor to seq 1 (while lastSeq is now 3 after member removal).
      await conversations.advanceReceipt(actor(tenant.memberId), room.id, 1, 'READ')

      const detail = await conversations.getById(actor(tenant.memberId), room.id)

      // Response matches the exported OpenAPI Zod schema.
      expect(conversationDetailSchema.parse(detail)).toEqual(detail)

      expect(detail).toMatchObject({
        id: room.id,
        scope: 'ORGANIZATION',
        type: 'GROUP',
        title: 'Koordinasi Produk',
        organizationId: tenant.organizationId,
        workspaceId: tenant.workspaceId,
        privacyMode: 'AI_WORKSPACE',
        lastSeq: 3,
      })
      expect(typeof detail.createdAt).toBe('string')
      expect(typeof detail.updatedAt).toBe('string')

      expect(detail.participants.map((p) => p.userId).sort()).toEqual(
        [tenant.ownerId, tenant.memberId].sort(),
      )
      for (const participant of detail.participants) {
        expect(typeof participant.displayName).toBe('string')
        expect(typeof participant.joinedAt).toBe('string')
      }

      expect(detail.lastMessage).toEqual({
        id: second.message.id,
        senderId: tenant.memberId,
        body: 'pesan kedua',
        seq: second.message.seq,
        createdAt: second.message.createdAt,
      })

      expect(detail.callerCursor).toEqual({
        lastReadSeq: 1,
        unread: 2,
      })
    })

    it('returns null title, tenant ids, and lastMessage for an empty personal direct chat', async () => {
      const dmId = await createPersonalConversation(tenant.ownerId, tenant.memberId)

      const detail = await conversations.getById(actor(tenant.ownerId), dmId)

      expect(conversationDetailSchema.parse(detail)).toEqual(detail)
      expect(detail).toMatchObject({
        id: dmId,
        scope: 'PERSONAL',
        type: 'DIRECT',
        title: null,
        organizationId: null,
        workspaceId: null,
        privacyMode: 'PRIVATE_ROOM',
        lastSeq: 0,
        lastMessage: null,
        callerCursor: { lastReadSeq: 0, unread: 0 },
      })
      expect(detail.participants).toHaveLength(2)
    })

    it('returns the latest non-deleted message and falls back to null when all messages are deleted', async () => {
      const first = await messages.send(actor(tenant.ownerId), {
        conversationId: tenant.conversationId,
        clientMessageId: randomUUID(),
        body: 'masih ada',
      })
      const second = await messages.send(actor(tenant.ownerId), {
        conversationId: tenant.conversationId,
        clientMessageId: randomUUID(),
        body: 'akan dihapus',
      })

      await messages.deleteForEveryone(actor(tenant.ownerId), second.message.id)

      const afterOneDelete = await conversations.getById(
        actor(tenant.memberId),
        tenant.conversationId,
      )
      expect(afterOneDelete.lastMessage).toEqual({
        id: first.message.id,
        senderId: tenant.ownerId,
        body: 'masih ada',
        seq: first.message.seq,
        createdAt: first.message.createdAt,
      })

      await messages.deleteForEveryone(actor(tenant.ownerId), first.message.id)

      const afterAllDeleted = await conversations.getById(
        actor(tenant.memberId),
        tenant.conversationId,
      )
      expect(afterAllDeleted.lastMessage).toBeNull()
    })

    it('respects participant photo privacy and redacts soft-deleted accounts', async () => {
      await prisma.user.update({
        where: { id: tenant.ownerId },
        data: { photoUrl: 'https://cdn.willow.app/u/owner.jpg' },
      })
      await prisma.user.update({
        where: { id: tenant.memberId },
        data: { photoUrl: 'https://cdn.willow.app/u/member.jpg' },
      })
      await prisma.user.update({
        where: { id: thirdMemberId },
        data: { photoUrl: 'https://cdn.willow.app/u/third.jpg' },
      })

      // Owner sets NOBODY (should still see own photo); member sets CONTACTS (owner is not in member's contacts).
      await prisma.userPrivacySettings.createMany({
        data: [
          { userId: tenant.ownerId, photoVisibility: 'NOBODY' },
          { userId: tenant.memberId, photoVisibility: 'CONTACTS' },
        ],
      })

      // Add thirdMemberId to room, then soft-delete the user record directly to verify redaction.
      await prisma.conversationMember.create({
        data: { conversationId: tenant.conversationId, userId: thirdMemberId },
      })
      await prisma.user.update({
        where: { id: thirdMemberId },
        data: { deletedAt: new Date() },
      })

      const detail = await conversations.getById(actor(tenant.ownerId), tenant.conversationId)

      const selfParticipant = detail.participants.find((p) => p.userId === tenant.ownerId)
      const hiddenContactParticipant = detail.participants.find((p) => p.userId === tenant.memberId)
      const deletedParticipant = detail.participants.find((p) => p.userId === thirdMemberId)

      expect(selfParticipant?.photoUrl).toBe('https://cdn.willow.app/u/owner.jpg')
      expect(hiddenContactParticipant?.photoUrl).toBeNull()
      expect(deletedParticipant).toMatchObject({
        userId: thirdMemberId,
        displayName: 'Deleted account',
        username: null,
        photoUrl: null,
      })
    })

    it('respects guest historyFromSeq floor when resolving lastMessage', async () => {
      for (let i = 1; i <= 3; i += 1) {
        await messages.send(actor(tenant.ownerId), {
          conversationId: tenant.conversationId,
          clientMessageId: randomUUID(),
          body: `pesan ${i}`,
        })
      }

      const createGuest = async (name: string, historyFromSeq: number | null) => {
        const guestId = await createUser(name)
        await prisma.guest.create({
          data: {
            organizationId: tenant.organizationId,
            workspaceId: tenant.workspaceId,
            userId: guestId,
            invitedById: tenant.ownerId,
            historyFromSeq,
          },
        })
        await prisma.conversationMember.create({
          data: { conversationId: tenant.conversationId, userId: guestId },
        })
        return guestId
      }

      const fullHistoryGuestId = await createGuest('GuestFull', 0)
      const futureFloorGuestId = await createGuest('GuestFuture', 4)
      const nullFloorGuestId = await createGuest('GuestNull', null)

      // Full history guest sees seq 3.
      const fullDetail = await conversations.getById(
        actor(fullHistoryGuestId),
        tenant.conversationId,
      )
      expect(fullDetail.lastMessage?.seq).toBe(3)
      expect(fullDetail.lastMessage?.body).toBe('pesan 3')

      // Guest whose floor is seq 4 does not see pre-join messages 1..3.
      const futureDetailBefore = await conversations.getById(
        actor(futureFloorGuestId),
        tenant.conversationId,
      )
      expect(futureDetailBefore.lastMessage).toBeNull()

      // Once seq 4 arrives, the guest with floor 4 sees seq 4.
      const fourth = await messages.send(actor(tenant.ownerId), {
        conversationId: tenant.conversationId,
        clientMessageId: randomUUID(),
        body: 'pesan 4',
      })
      const futureDetailAfter = await conversations.getById(
        actor(futureFloorGuestId),
        tenant.conversationId,
      )
      expect(futureDetailAfter.lastMessage?.id).toBe(fourth.message.id)
      expect(futureDetailAfter.lastMessage?.seq).toBe(4)

      // Deleting seq 4 must not leak pre-join seq 3 to the null-floor guest (clamped to lastSeq=4).
      await messages.deleteForEveryone(actor(tenant.ownerId), fourth.message.id)
      const nullFloorDetail = await conversations.getById(
        actor(nullFloorGuestId),
        tenant.conversationId,
      )
      expect(nullFloorDetail.lastMessage).toBeNull()
    })

    it('returns 404 (NOT_FOUND) for non-members, removed members, soft-deleted rooms, and missing rooms', async () => {
      // Stranger / outsider
      await expect(
        conversations.getById(actor(tenant.outsiderId), tenant.conversationId),
      ).rejects.toMatchObject({ status: 404, response: { error: 'NOT_FOUND' } })

      // Non-existent room UUID
      await expect(
        conversations.getById(actor(tenant.ownerId), randomUUID()),
      ).rejects.toMatchObject({ status: 404, response: { error: 'NOT_FOUND' } })

      // Removed member
      await conversations.removeMember(actor(tenant.ownerId), tenant.conversationId, tenant.memberId)
      await expect(
        conversations.getById(actor(tenant.memberId), tenant.conversationId),
      ).rejects.toMatchObject({ status: 404, response: { error: 'NOT_FOUND' } })

      // Soft-deleted room
      await prisma.conversation.update({
        where: { id: tenant.conversationId },
        data: { deletedAt: new Date() },
      })
      await expect(
        conversations.getById(actor(tenant.ownerId), tenant.conversationId),
      ).rejects.toMatchObject({ status: 404, response: { error: 'NOT_FOUND' } })
    })
  })

  describe('Issue #42: GET /v1/conversations/:id HTTP controller + UuidPathPipe', () => {
    let app: INestApplication
    let baseUrl: string

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        controllers: [ConversationsController],
        providers: [
          { provide: ConversationsService, useValue: conversations },
          { provide: MessagesService, useValue: messages },
        ],
      })
        .overrideGuard(AuthGuard)
        .useValue({
          canActivate: (context: {
            switchToHttp: () => {
              getRequest: () => { headers: Record<string, string | undefined>; auth?: unknown }
            }
          }) => {
            const req = context.switchToHttp().getRequest()
            const userId = req.headers['x-test-user-id'] ?? ''
            req.auth = { userId, sessionId: `session-${userId}` }
            return true
          },
        })
        .compile()

      app = moduleRef.createNestApplication()
      app.setGlobalPrefix('v1')
      // Deliberately do NOT register global pipes so this proves UuidPathPipe on @Param('id') itself.
      await app.listen(0)
      baseUrl = await app.getUrl()
    })

    afterAll(async () => {
      await app.close()
    })

    it('returns 200 with full conversation detail for a member', async () => {
      const sent = await messages.send(actor(tenant.ownerId), {
        conversationId: tenant.conversationId,
        clientMessageId: randomUUID(),
        body: 'halo http',
      })

      const response = await fetch(`${baseUrl}/v1/conversations/${tenant.conversationId}`, {
        headers: { 'x-test-user-id': tenant.memberId },
      })
      const body = (await response.json()) as unknown

      expect(response.status).toBe(200)
      const parsed = conversationDetailSchema.parse(body)
      expect(parsed.id).toBe(tenant.conversationId)
      expect(parsed.participants).toHaveLength(2)
      expect(parsed.lastMessage?.id).toBe(sent.message.id)
      expect(parsed.callerCursor).toEqual({ lastReadSeq: 0, unread: 1 })
    })

    it('returns 404 for a stranger', async () => {
      const response = await fetch(`${baseUrl}/v1/conversations/${tenant.conversationId}`, {
        headers: { 'x-test-user-id': tenant.outsiderId },
      })
      const body = (await response.json()) as { error?: string }

      expect(response.status).toBe(404)
      expect(body.error).toBe('NOT_FOUND')
    })

    it('returns 400 VALIDATION_FAILED for a non-UUID path parameter', async () => {
      const response = await fetch(`${baseUrl}/v1/conversations/not-a-uuid`, {
        headers: { 'x-test-user-id': tenant.ownerId },
      })
      const body = (await response.json()) as {
        error?: string
        fields?: Array<{ path: string; message: string }>
      }

      expect(response.status).toBe(400)
      expect(body.error).toBe('VALIDATION_FAILED')
      expect(body.fields?.[0]?.path).toBe('id')
    })
  })
})
