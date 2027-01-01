import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { AuthzService } from '../src/authz/authz.service'
import { GroupsService } from '../src/groups/groups.service'
import { OutboxService } from '../src/outbox/outbox.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import {
  ACTIONS,
  GROUP_GRANTS,
  ORGANIZATION_GRANTS,
  PLATFORM_GRANTS,
  WORKSPACE_GRANTS,
  groupAllows,
  organizationAllows,
  workspaceAllows,
} from '../src/authz/actions'
import { createTenant, createUser, prisma, resetDatabase, type TenantFixture } from './fixtures'

/** Founder amendment 2026-08-28 — roles are split by scope, and platform staff sit outside tenants. */
describe('permission matrix shape', () => {
  it('grants only actions that exist in the catalogue', () => {
    const catalogue = new Set<string>(ACTIONS)
    for (const grants of [ORGANIZATION_GRANTS, WORKSPACE_GRANTS, PLATFORM_GRANTS, GROUP_GRANTS]) {
      for (const [role, actions] of Object.entries(grants)) {
        for (const action of actions) {
          expect(catalogue.has(action), `${role} grants unknown action ${action}`).toBe(true)
        }
      }
    }
  })

  it('keeps group roles inside the group', () => {
    // A group's roles are the group's own. An administrator of the organization around it does not
    // acquire the right to rename it, and the group's roles grant nothing outside it.
    for (const role of ['OWNER', 'ADMIN', 'MEMBER'] as const) {
      for (const action of GROUP_GRANTS[role]) {
        expect(action.startsWith('group.'), `${role} grants non-group action ${action}`).toBe(true)
      }
    }

    for (const grants of [ORGANIZATION_GRANTS, WORKSPACE_GRANTS, PLATFORM_GRANTS]) {
      for (const actions of Object.values(grants)) {
        for (const action of actions) {
          expect(action.startsWith('group.'), `tenant scope grants ${action}`).toBe(false)
        }
      }
    }
  })

  it('gives a group admin less than the owner, and a member less than both', () => {
    // Renaming and staffing the group is what an admin is for.
    expect(groupAllows('ADMIN', 'group.update')).toBe(true)
    expect(groupAllows('ADMIN', 'group.member.add')).toBe(true)
    expect(groupAllows('ADMIN', 'group.member.remove')).toBe(true)

    // Taking the group away from everyone, and deciding who administers it, are not.
    expect(groupAllows('ADMIN', 'group.delete')).toBe(false)
    expect(groupAllows('ADMIN', 'group.member.changeRole')).toBe(false)

    // A member may see the group and leave it, and that is all. Leaving is not admin work: a
    // person added to a group they do not want must have a way out of it.
    expect(groupAllows('MEMBER', 'group.read')).toBe(true)
    expect(groupAllows('MEMBER', 'group.leave')).toBe(true)
    expect(groupAllows('MEMBER', 'group.update')).toBe(false)
    expect(groupAllows('MEMBER', 'group.member.add')).toBe(false)
    expect(groupAllows('MEMBER', 'group.delete')).toBe(false)

    expect(groupAllows('OWNER', 'group.delete')).toBe(true)
    expect(groupAllows('OWNER', 'group.member.changeRole')).toBe(true)
  })

  it('keeps conversation content out of organization-scope grants', () => {
    // An organization admin administers; they do not silently gain the right to read every
    // room's messages. Content access comes from workspace membership plus room membership.
    for (const role of ['OWNER', 'ADMIN', 'MEMBER'] as const) {
      expect(organizationAllows(role, 'conversation.read')).toBe(false)
      expect(organizationAllows(role, 'conversation.post')).toBe(false)
      expect(organizationAllows(role, 'ai.invoke')).toBe(false)
    }
  })

  it('gives a workspace GUEST no administrative or AI capability', () => {
    expect(workspaceAllows('GUEST', 'conversation.read')).toBe(true)
    expect(workspaceAllows('GUEST', 'conversation.post')).toBe(true)
    expect(workspaceAllows('GUEST', 'ai.invoke')).toBe(false)
    expect(workspaceAllows('GUEST', 'ai.consent.grant')).toBe(false)
    expect(workspaceAllows('GUEST', 'workspace.member.add')).toBe(false)
    expect(workspaceAllows('GUEST', 'task.assign')).toBe(false)
  })

  it('reserves the AI kill switch to organization owners, admins and workspace admins', () => {
    expect(organizationAllows('OWNER', 'ai.killSwitch.toggle')).toBe(true)
    expect(organizationAllows('ADMIN', 'ai.killSwitch.toggle')).toBe(true)
    expect(organizationAllows('MEMBER', 'ai.killSwitch.toggle')).toBe(false)
    expect(workspaceAllows('ADMIN', 'ai.killSwitch.toggle')).toBe(true)
    expect(workspaceAllows('MEMBER', 'ai.killSwitch.toggle')).toBe(false)
  })

  it('gives platform staff no tenant content capability', () => {
    for (const actions of Object.values(PLATFORM_GRANTS)) {
      expect(actions).not.toContain('conversation.read')
      expect(actions).not.toContain('organization.directory.read')
      expect(actions).not.toContain('ai.invoke')
    }
  })
})

describe('platform role lives outside tenant data', () => {
  const authz = new AuthzService(prisma as unknown as PrismaService)
  let tenant: TenantFixture
  let operatorId: string

  beforeAll(async () => {
    await resetDatabase()
    tenant = await createTenant('Starfindo')
    operatorId = await createUser('Operator')
    await prisma.platformAdministrator.create({
      data: { userId: operatorId, role: 'SUPPORT_OPERATOR' },
    })
  })

  afterAll(async () => {
    await resetDatabase()
    await prisma.$disconnect()
  })

  const actor = (userId: string) => ({ userId, sessionId: 'test-session' })

  it('a support operator can reach a support case', async () => {
    const decision = await authz.check(actor(operatorId), 'support.case.read', { kind: 'platform' })
    expect(decision.allowed).toBe(true)
    expect(decision.scope).toBe('platform')
  })

  it('a support operator is not an organization member', async () => {
    const membership = await prisma.organizationMember.findFirst({
      where: { userId: operatorId },
    })
    expect(membership).toBeNull()
  })

  it('a support operator cannot read the organization', async () => {
    const decision = await authz.check(actor(operatorId), 'organization.read', {
      kind: 'organization',
      organizationId: tenant.organizationId,
    })
    expect(decision.allowed).toBe(false)
  })

  it('a support operator cannot read a conversation', async () => {
    const decision = await authz.check(actor(operatorId), 'conversation.read', {
      kind: 'conversation',
      conversationId: tenant.conversationId,
    })
    expect(decision.allowed).toBe(false)
  })

  it('an ordinary organization owner has no platform capability', async () => {
    const decision = await authz.check(actor(tenant.ownerId), 'support.case.read', {
      kind: 'platform',
    })
    expect(decision.allowed).toBe(false)
    expect(decision.reason).toMatch(/not platform staff/)
  })

  it('a revoked platform grant stops working', async () => {
    await prisma.platformAdministrator.update({
      where: { userId: operatorId },
      data: { revokedAt: new Date() },
    })

    const decision = await authz.check(actor(operatorId), 'support.case.read', { kind: 'platform' })
    expect(decision.allowed).toBe(false)
  })
})

/**
 * A resource id that was not supplied is not a wildcard (issue #48).
 *
 * Every scope resolves its resource with a Prisma `findFirst`, and Prisma **drops** an `undefined`
 * field from a `where`. So `{ id: undefined, deletedAt: null }` is not "a resource with no id", it
 * is "any non-deleted resource", and the actor's membership in that arbitrary row decided the
 * request. `GET /v1/workspaces` reached exactly this: an account that owned an empty organization
 * passed `organization.read` scoped to `undefined` because it was a member of *some* organization,
 * and then received every workspace in the database.
 *
 * The check is now explicit, so a caller that forgets the id fails closed here rather than widening
 * a query three layers down.
 */
describe('a resource id that was not supplied is not a wildcard', () => {
  const authz = new AuthzService(prisma as unknown as PrismaService)
  let tenant: TenantFixture

  beforeAll(async () => {
    await resetDatabase()
    tenant = await createTenant('Wildcard')
  })

  afterAll(async () => {
    await resetDatabase()
    await prisma.$disconnect()
  })

  const actor = (userId: string) => ({ userId, sessionId: 'test-session' })

  it('denies an organization scope with no organization named', async () => {
    for (const empty of ['', undefined]) {
      const decision = await authz.check(actor(tenant.ownerId), 'organization.read', {
        kind: 'organization',
        organizationId: empty as unknown as string,
      })
      expect(decision.allowed, `organizationId=${JSON.stringify(empty)} was allowed`).toBe(false)
    }
  })

  it('denies a workspace scope with no workspace named', async () => {
    for (const empty of ['', undefined]) {
      const decision = await authz.check(actor(tenant.ownerId), 'conversation.read', {
        kind: 'workspace',
        workspaceId: empty as unknown as string,
      })
      expect(decision.allowed, `workspaceId=${JSON.stringify(empty)} was allowed`).toBe(false)
    }
  })

  it('denies a conversation scope with no conversation named', async () => {
    for (const empty of ['', undefined]) {
      const decision = await authz.check(actor(tenant.ownerId), 'conversation.read', {
        kind: 'conversation',
        conversationId: empty as unknown as string,
      })
      expect(decision.allowed, `conversationId=${JSON.stringify(empty)} was allowed`).toBe(false)
    }
  })

  it('denies a group scope with no group named', async () => {
    // The actor must belong to some group, or the lookup finds nothing and the case proves nothing.
    const groups = new GroupsService(prisma as unknown as PrismaService, new OutboxService(), authz)
    await groups.create(actor(tenant.ownerId), { name: 'Wildcard group', memberIds: [tenant.memberId] })

    for (const empty of ['', undefined]) {
      const decision = await authz.check(actor(tenant.ownerId), 'group.read', {
        kind: 'group',
        groupId: empty as unknown as string,
      })
      expect(decision.allowed, `groupId=${JSON.stringify(empty)} was allowed`).toBe(false)
    }
  })

  it('still allows the owner their own tenant, so the guard is not a blanket refusal', async () => {
    const decision = await authz.check(actor(tenant.ownerId), 'organization.read', {
      kind: 'organization',
      organizationId: tenant.organizationId,
    })
    expect(decision.allowed).toBe(true)
  })
})
