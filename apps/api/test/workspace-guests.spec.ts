import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { AuthzService, type Actor } from '../src/authz/authz.service'
import { ConversationsService } from '../src/conversations/conversations.service'
import { MessagesService } from '../src/conversations/messages.service'
import { MemoryConsistencyService } from '../src/ai/memory-consistency.service'
import { OutboxService } from '../src/outbox/outbox.service'
import { WorkspacesService } from '../src/workspaces/workspaces.service'
import {
  listWorkspaceGuestsResponseSchema,
  workspaceGuestSchema,
} from '../src/workspaces/dto'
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
 * Workspace Guest management & `WorkspacePolicy.guestsSeeHistory` (DEC-010 / #56, §6.3 P0 D-07).
 *
 * Proves that Workspace Admins (and Org Admins/Owners) can invite, list, and revoke guests
 * backed by the `Guest` table, that `guestsSeeHistory` governs `historyFromSeq` at invite time,
 * and that authorization and workspace boundaries hold in SQL.
 */
describe('workspace guests (#56)', () => {
  const db = prisma as unknown as PrismaService
  const authz = new AuthzService(db)
  const outbox = new OutboxService()
  const memory = new MemoryConsistencyService(db)
  const workspaces = new WorkspacesService(db, authz)
  const conversations = new ConversationsService(db, outbox, authz)
  const messages = new MessagesService(db, outbox, authz, memory, unlimitedRateLimit)

  const actor = (userId: string): Actor => ({ userId, sessionId: 'test-session' })

  let aski: TenantFixture
  let starfindo: TenantFixture
  let externalUserId: string

  beforeEach(async () => {
    await resetDatabase()
    aski = await createTenant('Aski')
    starfindo = await createTenant('Starfindo')
    externalUserId = await createUser('ExternalBuyer')
  })

  afterAll(async () => {
    await resetDatabase()
    await prisma.$disconnect()
  })

  it('allows a workspace admin to add, list, and revoke a guest, and confines them to invited rooms', async () => {
    const added = await workspaces.addGuest(actor(aski.ownerId), aski.workspaceId, {
      userId: externalUserId,
      conversationIds: [aski.conversationId],
    })

    expect(workspaceGuestSchema.parse(added)).toEqual(added)
    expect(added.workspaceId).toBe(aski.workspaceId)
    expect(added.organizationId).toBe(aski.organizationId)
    expect(added.userId).toBe(externalUserId)
    expect(added.invitedById).toBe(aski.ownerId)
    expect(added.conversationIds).toEqual([aski.conversationId])

    // Guests live in `guests`, never in `workspace_members`.
    expect(
      await prisma.workspaceMember.count({
        where: { workspaceId: aski.workspaceId, userId: externalUserId },
      }),
    ).toBe(0)

    // Guest can read the invited room, but cannot see the org directory or invoke AI.
    expect(
      (
        await authz.check(actor(externalUserId), 'conversation.read', {
          kind: 'conversation',
          conversationId: aski.conversationId,
        })
      ).allowed,
    ).toBe(true)
    expect(
      (
        await authz.check(actor(externalUserId), 'organization.directory.read', {
          kind: 'organization',
          organizationId: aski.organizationId,
        })
      ).allowed,
    ).toBe(false)
    expect(
      (
        await authz.check(actor(externalUserId), 'ai.invoke', {
          kind: 'conversation',
          conversationId: aski.conversationId,
        })
      ).allowed,
    ).toBe(false)

    // Listing returns the active guest and matches the response schema.
    const listed = await workspaces.listGuests(actor(aski.ownerId), aski.workspaceId)
    expect(listWorkspaceGuestsResponseSchema.parse(listed)).toEqual(listed)
    expect(listed.items).toHaveLength(1)
    expect(listed.items[0]?.userId).toBe(externalUserId)
    expect(listed.items[0]?.conversationIds).toEqual([aski.conversationId])

    // Revoking removes guest access and leaves the workspace's rooms.
    await workspaces.removeGuest(actor(aski.ownerId), aski.workspaceId, externalUserId)

    const afterRevoke = await workspaces.listGuests(actor(aski.ownerId), aski.workspaceId)
    expect(afterRevoke.items).toEqual([])
    expect(
      (
        await authz.check(actor(externalUserId), 'conversation.read', {
          kind: 'conversation',
          conversationId: aski.conversationId,
        })
      ).allowed,
    ).toBe(false)

    // Revoking again returns 404.
    await expect(
      workspaces.removeGuest(actor(aski.ownerId), aski.workspaceId, externalUserId),
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' })
  })

  it('refuses regular members and guests with 403, and strangers with 404', async () => {
    const guestId = await createUser('ExistingGuest')
    await workspaces.addGuest(actor(aski.ownerId), aski.workspaceId, {
      userId: guestId,
      conversationIds: [aski.conversationId],
    })

    // Regular workspace member sees the workspace (visible: true) -> 403 ACTION_NOT_AVAILABLE.
    await expect(
      workspaces.addGuest(actor(aski.memberId), aski.workspaceId, {
        userId: externalUserId,
        conversationIds: [aski.conversationId],
      }),
    ).rejects.toMatchObject({ status: 403, code: 'ACTION_NOT_AVAILABLE' })

    await expect(
      workspaces.listGuests(actor(aski.memberId), aski.workspaceId),
    ).rejects.toMatchObject({ status: 403, code: 'ACTION_NOT_AVAILABLE' })

    await expect(
      workspaces.removeGuest(actor(aski.memberId), aski.workspaceId, guestId),
    ).rejects.toMatchObject({ status: 403, code: 'ACTION_NOT_AVAILABLE' })

    // A guest cannot manage other guests -> 403 ACTION_NOT_AVAILABLE.
    await expect(
      workspaces.addGuest(actor(guestId), aski.workspaceId, {
        userId: externalUserId,
        conversationIds: [aski.conversationId],
      }),
    ).rejects.toMatchObject({ status: 403, code: 'ACTION_NOT_AVAILABLE' })

    await expect(
      workspaces.listGuests(actor(guestId), aski.workspaceId),
    ).rejects.toMatchObject({ status: 403, code: 'ACTION_NOT_AVAILABLE' })

    await expect(
      workspaces.removeGuest(actor(guestId), aski.workspaceId, guestId),
    ).rejects.toMatchObject({ status: 403, code: 'ACTION_NOT_AVAILABLE' })

    // Outsider and another tenant's owner cannot see the workspace -> 404 NOT_FOUND.
    for (const outsider of [aski.outsiderId, starfindo.ownerId]) {
      await expect(
        workspaces.addGuest(actor(outsider), aski.workspaceId, {
          userId: externalUserId,
          conversationIds: [aski.conversationId],
        }),
      ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' })

      await expect(
        workspaces.listGuests(actor(outsider), aski.workspaceId),
      ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' })

      await expect(
        workspaces.removeGuest(actor(outsider), aski.workspaceId, guestId),
      ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' })
    }
  })

  it('sets historyFromSeq to current lastSeq when guestsSeeHistory is false and 0 when true', async () => {
    for (let i = 1; i <= 3; i += 1) {
      await messages.send(actor(aski.ownerId), {
        conversationId: aski.conversationId,
        clientMessageId: randomUUID(),
        body: `Pre-join message ${i}`,
      })
    }

    // Default policy has guestsSeeHistory = false.
    const restrictedGuestId = await createUser('RestrictedGuest')
    const restricted = await workspaces.addGuest(actor(aski.ownerId), aski.workspaceId, {
      userId: restrictedGuestId,
      conversationIds: [aski.conversationId],
    })
    expect(restricted.historyFromSeq).toBe(3)

    // Send a new message after invitation: restricted guest sees from seq 3 onward, not 1 or 2.
    await messages.send(actor(aski.ownerId), {
      conversationId: aski.conversationId,
      clientMessageId: randomUUID(),
      body: 'Post-join message 4',
    })

    const restrictedPage = await conversations.events(
      actor(restrictedGuestId),
      aski.conversationId,
      0,
    )
    expect(restrictedPage.entries.map((entry) => entry.seq)).toEqual([3, 4])

    // Enable guestsSeeHistory on the workspace policy.
    await workspaces.updatePolicy(actor(aski.ownerId), aski.workspaceId, {
      guestsSeeHistory: true,
    })

    const historyGuestId = await createUser('HistoryGuest')
    const withHistory = await workspaces.addGuest(actor(aski.ownerId), aski.workspaceId, {
      userId: historyGuestId,
      conversationIds: [aski.conversationId],
    })
    expect(withHistory.historyFromSeq).toBe(0)

    const fullPage = await conversations.events(actor(historyGuestId), aski.conversationId, 0)
    expect(fullPage.entries.map((entry) => entry.seq)).toEqual([1, 2, 3, 4])
  })

  it('rejects cross-workspace and personal conversations without creating a guest row', async () => {
    // Another workspace inside the same organization.
    const siblingWorkspace = await workspaces.create(actor(aski.ownerId), aski.organizationId, {
      name: 'Sibling Workspace',
    })
    const siblingConversation = await prisma.conversation.create({
      data: {
        type: 'GROUP',
        scope: 'ORGANIZATION',
        organizationId: aski.organizationId,
        workspaceId: siblingWorkspace.id,
        privacyMode: 'PRIVATE_ROOM',
        members: { create: [{ userId: aski.ownerId }] },
      },
      select: { id: true },
    })

    const personalConversationId = await createPersonalConversation(aski.ownerId, aski.memberId)

    for (const invalidConvId of [
      siblingConversation.id,
      starfindo.conversationId,
      personalConversationId,
      randomUUID(),
    ]) {
      await expect(
        workspaces.addGuest(actor(aski.ownerId), aski.workspaceId, {
          userId: externalUserId,
          conversationIds: [aski.conversationId, invalidConvId],
        }),
      ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' })
    }

    // Transaction rolled back cleanly: no guest or room membership was written.
    expect(
      await prisma.guest.count({
        where: { workspaceId: aski.workspaceId, userId: externalUserId },
      }),
    ).toBe(0)
    expect(
      await prisma.conversationMember.count({
        where: { conversationId: aski.conversationId, userId: externalUserId },
      }),
    ).toBe(0)
  })

  it('returns 404 when the invited user does not exist or is soft-deleted', async () => {
    await expect(
      workspaces.addGuest(actor(aski.ownerId), aski.workspaceId, {
        userId: randomUUID(),
        conversationIds: [aski.conversationId],
      }),
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' })

    const deletedUserId = await createUser('DeletedUser')
    await prisma.user.update({
      where: { id: deletedUserId },
      data: { deletedAt: new Date() },
    })

    await expect(
      workspaces.addGuest(actor(aski.ownerId), aski.workspaceId, {
        userId: deletedUserId,
        conversationIds: [aski.conversationId],
      }),
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' })
  })

  it('isolates guest lists and revocations per workspace in SQL', async () => {
    const siblingWorkspace = await workspaces.create(actor(aski.ownerId), aski.organizationId, {
      name: 'Second Workspace',
    })
    const guestA = await createUser('GuestA')
    const guestB = await createUser('GuestB')

    await workspaces.addGuest(actor(aski.ownerId), aski.workspaceId, {
      userId: guestA,
      conversationIds: [aski.conversationId],
    })
    await workspaces.addGuest(actor(aski.ownerId), siblingWorkspace.id, {
      userId: guestB,
      conversationIds: [],
    })

    const listA = await workspaces.listGuests(actor(aski.ownerId), aski.workspaceId)
    const listB = await workspaces.listGuests(actor(aski.ownerId), siblingWorkspace.id)

    expect(listA.items.map((g) => g.userId)).toEqual([guestA])
    expect(listB.items.map((g) => g.userId)).toEqual([guestB])

    // Attempting to revoke Workspace B's guest from Workspace A returns 404 and leaves B untouched.
    await expect(
      workspaces.removeGuest(actor(aski.ownerId), aski.workspaceId, guestB),
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' })

    expect((await workspaces.listGuests(actor(aski.ownerId), siblingWorkspace.id)).items).toHaveLength(1)
  })
})
