import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { AuthzService } from '../src/authz/authz.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import {
  createPersonalConversation,
  createTenant,
  createUser,
  prisma,
  resetDatabase,
  type TenantFixture,
} from './fixtures'

/**
 * G-09 and G-10 — cross-tenant isolation. **Release blocker** (§13.2 IDOR/BOLA).
 *
 * Every assertion here is the same shape: an actor who should not reach a resource is denied,
 * and the denial is indistinguishable from the resource not existing.
 */
describe('cross-tenant isolation', () => {
  const authz = new AuthzService(prisma as unknown as PrismaService)

  let aski: TenantFixture
  let starfindo: TenantFixture

  beforeAll(async () => {
    await resetDatabase()
    aski = await createTenant('ASKI')
    starfindo = await createTenant('Starfindo')
  })

  afterAll(async () => {
    await resetDatabase()
    await prisma.$disconnect()
  })

  const actor = (userId: string) => ({ userId, sessionId: 'test-session' })

  describe('organization boundary', () => {
    it('an owner reaches their own organization', async () => {
      const decision = await authz.check(actor(aski.ownerId), 'organization.read', {
        kind: 'organization',
        organizationId: aski.organizationId,
      })
      expect(decision.allowed).toBe(true)
      expect(decision.role).toBe('OWNER')
    })

    it("an owner of ASKI cannot read Starfindo's organization", async () => {
      const decision = await authz.check(actor(aski.ownerId), 'organization.read', {
        kind: 'organization',
        organizationId: starfindo.organizationId,
      })
      expect(decision.allowed).toBe(false)
    })

    it("an owner of ASKI cannot administer Starfindo's members", async () => {
      const decision = await authz.check(actor(aski.ownerId), 'organization.member.remove', {
        kind: 'organization',
        organizationId: starfindo.organizationId,
      })
      expect(decision.allowed).toBe(false)
    })

    it('an outsider reaches nothing', async () => {
      for (const tenant of [aski, starfindo]) {
        const decision = await authz.check(actor(aski.outsiderId), 'organization.read', {
          kind: 'organization',
          organizationId: tenant.organizationId,
        })
        expect(decision.allowed).toBe(false)
      }
    })
  })

  describe('workspace boundary', () => {
    it('a member reaches their own workspace', async () => {
      const decision = await authz.check(actor(aski.memberId), 'workspace.read', {
        kind: 'workspace',
        workspaceId: aski.workspaceId,
      })
      expect(decision.allowed).toBe(true)
    })

    it("a member of ASKI cannot read Starfindo's workspace", async () => {
      const decision = await authz.check(actor(aski.memberId), 'workspace.read', {
        kind: 'workspace',
        workspaceId: starfindo.workspaceId,
      })
      expect(decision.allowed).toBe(false)
    })

    it('a plain member cannot change workspace policy', async () => {
      const decision = await authz.check(actor(aski.memberId), 'workspace.policy.update', {
        kind: 'workspace',
        workspaceId: aski.workspaceId,
      })
      expect(decision.allowed).toBe(false)
    })
  })

  describe('conversation boundary', () => {
    it('a member reads their own conversation', async () => {
      const decision = await authz.check(actor(aski.memberId), 'conversation.read', {
        kind: 'conversation',
        conversationId: aski.conversationId,
      })
      expect(decision.allowed).toBe(true)
    })

    it("a member of ASKI cannot read Starfindo's conversation", async () => {
      const decision = await authz.check(actor(aski.memberId), 'conversation.read', {
        kind: 'conversation',
        conversationId: starfindo.conversationId,
      })
      expect(decision.allowed).toBe(false)
    })

    it('an organization owner who is not a conversation member is denied', async () => {
      // Being an owner does not silently grant access to every room's content.
      const outsideRoom = await prisma.conversation.create({
        data: {
          type: 'GROUP',
          scope: 'ORGANIZATION',
          organizationId: aski.organizationId,
          workspaceId: aski.workspaceId,
          privacyMode: 'PRIVATE_ROOM',
          members: { create: [{ userId: aski.memberId }] },
        },
        select: { id: true },
      })

      const decision = await authz.check(actor(aski.ownerId), 'conversation.read', {
        kind: 'conversation',
        conversationId: outsideRoom.id,
      })
      expect(decision.allowed).toBe(false)
      expect(decision.reason).toMatch(/not a member of this conversation/)
    })

    it('a removed member is denied on the next check', async () => {
      // Added the way the product adds someone: to the workspace and to the room. Conversation
      // membership alone is deliberately not sufficient for an organization room — access is
      // checked at both levels, so a stale conversation row cannot outlive workspace removal.
      const removable = await createUser('Removable')
      await prisma.workspaceMember.create({
        data: { workspaceId: aski.workspaceId, userId: removable, role: 'MEMBER' },
      })
      await prisma.conversationMember.create({
        data: { conversationId: aski.conversationId, userId: removable },
      })

      const before = await authz.check(actor(removable), 'conversation.read', {
        kind: 'conversation',
        conversationId: aski.conversationId,
      })
      expect(before.allowed).toBe(true)

      await prisma.conversationMember.updateMany({
        where: { conversationId: aski.conversationId, userId: removable },
        data: { leftAt: new Date() },
      })

      const after = await authz.check(actor(removable), 'conversation.read', {
        kind: 'conversation',
        conversationId: aski.conversationId,
      })
      expect(after.allowed).toBe(false)
    })

    it('removal from the workspace alone also revokes room access', async () => {
      // Defence in depth: an administrator who removes someone from the workspace should not
      // have to remember to remove them from every room individually.
      const leaver = await createUser('Leaver')
      await prisma.workspaceMember.create({
        data: { workspaceId: aski.workspaceId, userId: leaver, role: 'MEMBER' },
      })
      await prisma.conversationMember.create({
        data: { conversationId: aski.conversationId, userId: leaver },
      })

      expect(
        (
          await authz.check(actor(leaver), 'conversation.read', {
            kind: 'conversation',
            conversationId: aski.conversationId,
          })
        ).allowed,
      ).toBe(true)

      await prisma.workspaceMember.updateMany({
        where: { workspaceId: aski.workspaceId, userId: leaver },
        data: { removedAt: new Date() },
      })

      expect(
        (
          await authz.check(actor(leaver), 'conversation.read', {
            kind: 'conversation',
            conversationId: aski.conversationId,
          })
        ).allowed,
      ).toBe(false)
    })
  })

  describe('G-10 — personal chat is invisible to organization administrators', () => {
    let personalId: string

    beforeAll(async () => {
      personalId = await createPersonalConversation(aski.memberId, starfindo.memberId)
    })

    it('the two participants can read it', async () => {
      for (const userId of [aski.memberId, starfindo.memberId]) {
        const decision = await authz.check(actor(userId), 'conversation.read', {
          kind: 'conversation',
          conversationId: personalId,
        })
        expect(decision.allowed).toBe(true)
      }
    })

    it("the organization owner of a participant cannot read it", async () => {
      const decision = await authz.check(actor(aski.ownerId), 'conversation.read', {
        kind: 'conversation',
        conversationId: personalId,
      })
      expect(decision.allowed).toBe(false)
    })

    it('no organization-level action is available inside a personal conversation', async () => {
      const decision = await authz.check(actor(aski.memberId), 'conversation.member.remove', {
        kind: 'conversation',
        conversationId: personalId,
      })
      expect(decision.allowed).toBe(false)
      // Visible, because the actor is in the room — the refusal names the action rather than
      // pretending the conversation does not exist.
      expect(decision.visible).toBe(true)
    })

    it('AI cannot be invoked in a personal conversation', async () => {
      const decision = await authz.check(actor(aski.memberId), 'ai.invoke', {
        kind: 'conversation',
        conversationId: personalId,
      })
      expect(decision.allowed).toBe(false)
    })
  })

  describe('guest confinement (D-07)', () => {
    let guestId: string

    beforeAll(async () => {
      guestId = await createUser('Buyer')
      await prisma.guest.create({
        data: {
          organizationId: aski.organizationId,
          workspaceId: aski.workspaceId,
          userId: guestId,
          invitedById: aski.ownerId,
        },
      })
      await prisma.conversationMember.create({
        data: { conversationId: aski.conversationId, userId: guestId },
      })
    })

    it('a guest reads the workspace they were invited to', async () => {
      const decision = await authz.check(actor(guestId), 'workspace.read', {
        kind: 'workspace',
        workspaceId: aski.workspaceId,
      })
      expect(decision.allowed).toBe(true)
      expect(decision.role).toBe('GUEST')
    })

    it('a guest cannot read the organization directory', async () => {
      const decision = await authz.check(actor(guestId), 'organization.directory.read', {
        kind: 'organization',
        organizationId: aski.organizationId,
      })
      expect(decision.allowed).toBe(false)
    })

    it('a guest cannot invoke AI', async () => {
      const decision = await authz.check(actor(guestId), 'ai.invoke', {
        kind: 'conversation',
        conversationId: aski.conversationId,
      })
      expect(decision.allowed).toBe(false)
    })

    it('a guest cannot reach the other organization at all', async () => {
      const decision = await authz.check(actor(guestId), 'workspace.read', {
        kind: 'workspace',
        workspaceId: starfindo.workspaceId,
      })
      expect(decision.allowed).toBe(false)
    })
  })

  describe('denials are indistinguishable from absence', () => {
    it('require() throws NOT_FOUND, never FORBIDDEN, for another tenant', async () => {
      await expect(
        authz.require(actor(aski.ownerId), 'organization.read', {
          kind: 'organization',
          organizationId: starfindo.organizationId,
        }),
      ).rejects.toMatchObject({ response: { error: 'NOT_FOUND' } })
    })

    it('a resource that does not exist produces the same error', async () => {
      await expect(
        authz.require(actor(aski.ownerId), 'organization.read', {
          kind: 'organization',
          organizationId: '00000000-0000-4000-8000-000000000000',
        }),
      ).rejects.toMatchObject({ response: { error: 'NOT_FOUND' } })
    })
  })
})
