import { describe, expect, it, vi } from 'vitest'
import {
  canManageMember,
  groupAllows,
  organizationAllows,
  platformAllows,
  resolveGroupRole,
  workspaceAllows,
  type GroupRole,
  type OrganizationRole,
  type PlatformRole,
  type WorkspaceRole,
} from '../src/authz/actions'
import type { Actor, AuthzService } from '../src/authz/authz.service'
import type { OutboxService } from '../src/outbox/outbox.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import { GroupsService } from '../src/groups/groups.service'
import { OrganizationsService } from '../src/organizations/organizations.service'

describe('resolveGroupRole and groupAllows', () => {
  it('denies non-members even in legacy rooms with empty role rows and even if they are createdById', () => {
    expect(
      resolveGroupRole({
        userId: 'outsider',
        createdById: 'creator',
        participantIds: ['creator', 'member'],
        rows: [],
      }),
    ).toBeNull()

    expect(
      resolveGroupRole({
        userId: 'creator',
        createdById: 'creator',
        participantIds: ['member'],
        rows: [],
      }),
    ).toBeNull()

    expect(
      resolveGroupRole({
        userId: 'former-admin',
        createdById: 'creator',
        participantIds: ['creator', 'member'],
        rows: [{ userId: 'former-admin', role: 'ADMIN' }],
      }),
    ).toBeNull()

    expect(groupAllows(null, 'group.read')).toBe(false)
    expect(groupAllows(null, 'group.leave')).toBe(false)
  })

  it('reconstructs legacy creator as OWNER and others as MEMBER only while rows is empty and they remain participants', () => {
    expect(
      resolveGroupRole({
        userId: 'creator',
        createdById: 'creator',
        participantIds: ['creator', 'member'],
        rows: [],
      }),
    ).toBe('OWNER')

    expect(
      resolveGroupRole({
        userId: 'member',
        createdById: 'creator',
        participantIds: ['creator', 'member'],
        rows: [],
      }),
    ).toBe('MEMBER')
  })

  it('denies unknown roles safely instead of throwing TypeError', () => {
    expect(groupAllows('SUPERADMIN' as GroupRole, 'group.read')).toBe(false)
    expect(organizationAllows('SUPERADMIN' as OrganizationRole, 'organization.read')).toBe(false)
    expect(workspaceAllows('SUPERADMIN' as WorkspaceRole, 'workspace.read')).toBe(false)
    expect(platformAllows('SUPERADMIN' as PlatformRole, 'support.case.read')).toBe(false)
  })
})

describe('canManageMember', () => {
  it('allows OWNER to manage any member and assign any valid role', () => {
    expect(canManageMember('OWNER', 'OWNER')).toBe(true)
    expect(canManageMember('OWNER', 'ADMIN', 'OWNER')).toBe(true)
    expect(canManageMember('OWNER', 'MEMBER', 'ADMIN')).toBe(true)
    expect(canManageMember('OWNER', 'MEMBER', 'UNKNOWN' as GroupRole)).toBe(false)
  })

  it('prevents ADMIN from managing OWNER or another ADMIN and from promoting to OWNER', () => {
    expect(canManageMember('ADMIN', 'MEMBER')).toBe(true)
    expect(canManageMember('ADMIN', 'MEMBER', 'ADMIN')).toBe(true)
    expect(canManageMember('ADMIN', 'MEMBER', 'MEMBER')).toBe(true)

    expect(canManageMember('ADMIN', 'OWNER')).toBe(false)
    expect(canManageMember('ADMIN', 'OWNER', 'MEMBER')).toBe(false)
    expect(canManageMember('ADMIN', 'ADMIN')).toBe(false)
    expect(canManageMember('ADMIN', 'ADMIN', 'MEMBER')).toBe(false)
    expect(canManageMember('ADMIN', 'MEMBER', 'OWNER')).toBe(false)
  })

  it('prevents MEMBER and unknown roles from managing anyone', () => {
    expect(canManageMember('MEMBER', 'MEMBER')).toBe(false)
    expect(canManageMember('MEMBER', 'ADMIN')).toBe(false)
    expect(canManageMember('UNKNOWN' as GroupRole, 'MEMBER')).toBe(false)
    expect(canManageMember('OWNER', 'UNKNOWN' as GroupRole)).toBe(false)
  })
})

describe('service-level rank and owner-transfer guards', () => {
  const actor = (userId: string): Actor => ({ userId, sessionId: 's1' })

  it('prevents an organization ADMIN from removing an OWNER even when two owners exist', async () => {
    const prismaMock = {
      organizationMember: {
        findUnique: vi.fn().mockResolvedValue({ role: 'OWNER', removedAt: null }),
        count: vi.fn().mockResolvedValue(2),
      },
      $transaction: vi.fn(),
    }
    const authzMock = {
      require: vi.fn().mockResolvedValue({ allowed: true, scope: 'organization', role: 'ADMIN' }),
    }
    const service = new OrganizationsService(
      prismaMock as unknown as PrismaService,
      authzMock as unknown as AuthzService,
    )

    await expect(service.removeMember(actor('admin-1'), 'org-1', 'owner-1')).rejects.toMatchObject({
      code: 'ACTION_NOT_AVAILABLE',
    })
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
  })

  it('prevents a group ADMIN from removing another ADMIN', async () => {
    const prismaMock = {
      group: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'grp-1',
          conversationId: 'conv-1',
          createdById: 'owner-1',
          members: [
            { userId: 'owner-1', role: 'OWNER' },
            { userId: 'admin-1', role: 'ADMIN' },
            { userId: 'admin-2', role: 'ADMIN' },
          ],
          conversation: {
            members: [
              { userId: 'owner-1' },
              { userId: 'admin-1' },
              { userId: 'admin-2' },
            ],
          },
        }),
      },
      $transaction: vi.fn(),
    }
    const authzMock = {
      require: vi.fn().mockResolvedValue({ allowed: true, scope: 'group', role: 'ADMIN' }),
    }
    const service = new GroupsService(
      prismaMock as unknown as PrismaService,
      {} as OutboxService,
      authzMock as unknown as AuthzService,
    )

    await expect(service.removeMember(actor('admin-1'), 'grp-1', 'admin-2')).rejects.toMatchObject({
      code: 'ACTION_NOT_AVAILABLE',
    })
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
  })

  it('prevents the group OWNER from leaving while other members remain', async () => {
    const prismaMock = {
      group: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'grp-1',
          conversationId: 'conv-1',
          createdById: 'owner-1',
          members: [
            { userId: 'owner-1', role: 'OWNER' },
            { userId: 'member-1', role: 'MEMBER' },
          ],
          conversation: {
            members: [{ userId: 'owner-1' }, { userId: 'member-1' }],
          },
        }),
      },
      $transaction: vi.fn(),
    }
    const authzMock = {
      require: vi.fn().mockResolvedValue({ allowed: true, scope: 'group', role: 'OWNER' }),
    }
    const service = new GroupsService(
      prismaMock as unknown as PrismaService,
      {} as OutboxService,
      authzMock as unknown as AuthzService,
    )

    await expect(service.leave(actor('owner-1'), 'grp-1')).rejects.toMatchObject({
      code: 'OWNER_MUST_TRANSFER',
    })
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
  })
})
