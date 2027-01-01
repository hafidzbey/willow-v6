import { Injectable } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { AuthzService, type Actor } from '../authz/authz.service'
import { Errors } from '../common/errors'

@Injectable()
export class WorkspacesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
  ) {}

  /**
   * Creates a workspace.
   *
   * The policy row is created with it, and `aiEnabled` defaults to **false**. An AI Workspace
   * is something an administrator turns on deliberately, having read what it means — not
   * something a room arrives with because that was the convenient default (§6.3).
   */
  async create(
    actor: Actor,
    organizationId: string,
    input: { name: string; description?: string; aiEnabled?: boolean },
  ) {
    await this.authz.require(actor, 'workspace.create', { kind: 'organization', organizationId })

    return this.prisma.$transaction(async (tx) => {
      const workspace = await tx.workspace.create({
        data: {
          organizationId,
          name: input.name,
          description: input.description ?? null,
          createdById: actor.userId,
          policy: { create: { aiEnabled: input.aiEnabled ?? false } },
          members: { create: { userId: actor.userId, role: 'ADMIN' } },
        },
        select: { id: true, name: true, description: true, createdAt: true },
      })

      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          action: 'workspace.created',
          subjectType: 'workspace',
          subjectId: workspace.id,
          metadata: { organizationId, aiEnabled: input.aiEnabled ?? false },
        },
      })

      return {
        ...workspace,
        createdAt: workspace.createdAt.toISOString(),
        aiEnabled: input.aiEnabled ?? false,
      }
    })
  }

  async listForOrganization(actor: Actor, organizationId: string) {
    // The published contract puts this in the request as a required query parameter, and a request
    // that does not carry it is refused here rather than passed on: everything below treats a
    // missing organization as "any organization", and the caller would receive every tenant's
    // workspaces (issue #48).
    if (!organizationId) throw Errors.organizationRequired()

    await this.authz.require(actor, 'organization.read', { kind: 'organization', organizationId })

    const workspaces = await this.prisma.workspace.findMany({
      where: {
        organizationId,
        deletedAt: null,
        // A member sees the workspaces they are in; an administrator sees all of them, which
        // falls out of the organization-scope grant rather than a separate branch.
        OR: [
          { members: { some: { userId: actor.userId, removedAt: null } } },
          { guests: { some: { userId: actor.userId, revokedAt: null } } },
        ],
      },
      select: {
        id: true,
        name: true,
        description: true,
        policy: { select: { aiEnabled: true } },
        _count: { select: { members: true } },
      },
      orderBy: { createdAt: 'asc' },
    })

    const isAdmin = await this.authz.check(actor, 'workspace.policy.update', {
      kind: 'organization',
      organizationId,
    })

    const visible = isAdmin.allowed
      ? await this.prisma.workspace.findMany({
          where: { organizationId, deletedAt: null },
          select: {
            id: true,
            name: true,
            description: true,
            policy: { select: { aiEnabled: true } },
            _count: { select: { members: true } },
          },
          orderBy: { createdAt: 'asc' },
        })
      : workspaces

    return visible.map((w) => ({
      id: w.id,
      name: w.name,
      description: w.description,
      aiEnabled: w.policy?.aiEnabled ?? false,
      memberCount: w._count.members,
    }))
  }

  /**
   * Updates the workspace policy, including the administrator's AI toggle (D-04).
   *
   * Turning AI off is a normal governance action, distinct from the emergency kill switch: it
   * needs no incident, and it is scoped to one workspace. Both are audited, and neither deletes
   * anything.
   */
  async updatePolicy(
    actor: Actor,
    workspaceId: string,
    input: {
      aiEnabled?: boolean
      onlyAdminsCanPost?: boolean
      readReceiptsEnabled?: boolean
      guestsSeeHistory?: boolean
    },
  ) {
    await this.authz.require(actor, 'workspace.policy.update', { kind: 'workspace', workspaceId })

    const previous = await this.prisma.workspacePolicy.findUnique({
      where: { workspaceId },
      select: { aiEnabled: true },
    })

    const policy = await this.prisma.workspacePolicy.upsert({
      where: { workspaceId },
      create: { workspaceId, ...input },
      update: input,
      select: {
        aiEnabled: true,
        onlyAdminsCanPost: true,
        readReceiptsEnabled: true,
        guestsSeeHistory: true,
      },
    })

    if (input.aiEnabled !== undefined && input.aiEnabled !== previous?.aiEnabled) {
      await this.prisma.auditLog.create({
        data: {
          actorId: actor.userId,
          action: input.aiEnabled ? 'workspace.ai.enabled' : 'workspace.ai.disabled',
          subjectType: 'workspace',
          subjectId: workspaceId,
          metadata: { previous: previous?.aiEnabled ?? false, next: input.aiEnabled },
        },
      })
    }

    return policy
  }

  async addMember(
    actor: Actor,
    workspaceId: string,
    input: { userId: string; role: 'ADMIN' | 'MEMBER' },
  ) {
    await this.authz.require(actor, 'workspace.member.add', { kind: 'workspace', workspaceId })

    const workspace = await this.prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { organizationId: true },
    })

    if (!workspace) throw Errors.notFound('That workspace')

    // A workspace member must already belong to the organization. Adding someone who does not
    // would create a person with room access and no tenant — invisible to the directory, to
    // member counts, and to removal.
    const inOrganization = await this.prisma.organizationMember.findFirst({
      where: {
        organizationId: workspace.organizationId,
        userId: input.userId,
        removedAt: null,
      },
      select: { id: true },
    })

    if (!inOrganization) throw Errors.notAnOrganizationMember()

    await this.prisma.workspaceMember.upsert({
      where: { workspaceId_userId: { workspaceId, userId: input.userId } },
      create: { workspaceId, userId: input.userId, role: input.role },
      update: { role: input.role, removedAt: null },
    })

    return { workspaceId, userId: input.userId, role: input.role }
  }

  async removeMember(actor: Actor, workspaceId: string, userId: string) {
    await this.authz.require(actor, 'workspace.member.remove', { kind: 'workspace', workspaceId })

    const { count } = await this.prisma.workspaceMember.updateMany({
      where: { workspaceId, userId, removedAt: null },
      data: { removedAt: new Date() },
    })

    if (count === 0) throw Errors.notFound('That member')

    await this.prisma.auditLog.create({
      data: {
        actorId: actor.userId,
        action: 'workspace.member.removed',
        subjectType: 'workspace',
        subjectId: workspaceId,
        metadata: { userId },
      },
    })
  }

  /**
   * Invites or updates an external guest in a workspace (DEC-010 / #56, §6.3 P0 D-07).
   *
   * Guests are confined to the `Guest` table (never `WorkspaceMember`) and the specific workspace
   * conversations named in `conversationIds`. `WorkspacePolicy.guestsSeeHistory` governs their
   * history floor: `true` grants full history (`historyFromSeq: 0`), while `false` pins the floor
   * to the invited conversation's `lastSeq` at invitation time.
   */
  async addGuest(
    actor: Actor,
    workspaceId: string,
    input: { userId: string; conversationIds?: string[] },
  ) {
    await this.authz.require(actor, 'workspace.member.add', { kind: 'workspace', workspaceId })

    const workspace = await this.prisma.workspace.findFirst({
      where: { id: workspaceId, deletedAt: null },
      select: {
        id: true,
        organizationId: true,
        policy: { select: { guestsSeeHistory: true } },
      },
    })

    if (!workspace) throw Errors.notFound('That workspace')

    const user = await this.prisma.user.findFirst({
      where: { id: input.userId, deletedAt: null },
      select: { id: true, displayName: true, username: true, photoUrl: true },
    })

    if (!user) throw Errors.notFound('That user')

    const uniqueConversationIds = [...new Set(input.conversationIds ?? [])]

    return this.prisma.$transaction(async (tx) => {
      const conversations =
        uniqueConversationIds.length > 0
          ? await tx.conversation.findMany({
              where: {
                id: { in: uniqueConversationIds },
                workspaceId,
                deletedAt: null,
              },
              select: { id: true, lastSeq: true },
            })
          : []

      // Every named conversation must belong to this workspace — returning 404 keeps cross-workspace
      // or cross-tenant conversation ids unprobeable (§13.2).
      if (conversations.length !== uniqueConversationIds.length) {
        throw Errors.notFound('That conversation')
      }

      const guestsSeeHistory = workspace.policy?.guestsSeeHistory ?? false
      const historyFromSeq = guestsSeeHistory
        ? 0
        : conversations.length > 0
          ? Math.max(...conversations.map((c) => c.lastSeq))
          : null

      const guest = await tx.guest.upsert({
        where: { workspaceId_userId: { workspaceId, userId: input.userId } },
        create: {
          organizationId: workspace.organizationId,
          workspaceId,
          userId: input.userId,
          invitedById: actor.userId,
          historyFromSeq,
        },
        update: {
          invitedById: actor.userId,
          historyFromSeq,
          revokedAt: null,
        },
        select: {
          id: true,
          workspaceId: true,
          organizationId: true,
          userId: true,
          invitedById: true,
          historyFromSeq: true,
          createdAt: true,
        },
      })

      for (const conversationId of uniqueConversationIds) {
        await tx.conversationMember.upsert({
          where: { conversationId_userId: { conversationId, userId: input.userId } },
          create: { conversationId, userId: input.userId },
          update: { leftAt: null },
        })
      }

      const activeRooms = await tx.conversationMember.findMany({
        where: {
          userId: input.userId,
          leftAt: null,
          conversation: { workspaceId, deletedAt: null },
        },
        select: { conversationId: true },
        orderBy: { joinedAt: 'asc' },
      })

      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          action: 'workspace.guest.added',
          subjectType: 'workspace',
          subjectId: workspaceId,
          metadata: {
            userId: input.userId,
            conversationIds: uniqueConversationIds,
            historyFromSeq,
          },
        },
      })

      return {
        id: guest.id,
        workspaceId: guest.workspaceId,
        organizationId: guest.organizationId,
        userId: guest.userId,
        invitedById: guest.invitedById,
        historyFromSeq: guest.historyFromSeq,
        conversationIds: activeRooms.map((room) => room.conversationId),
        displayName: user.displayName,
        username: user.username,
        photoUrl: user.photoUrl,
        createdAt: guest.createdAt.toISOString(),
      }
    })
  }

  /** Lists active guests in a workspace, scoped in SQL by `workspaceId` (DEC-010 / #56). */
  async listGuests(actor: Actor, workspaceId: string) {
    await this.authz.require(actor, 'workspace.member.add', { kind: 'workspace', workspaceId })

    const guests = await this.prisma.guest.findMany({
      where: { workspaceId, revokedAt: null, user: { deletedAt: null } },
      select: {
        id: true,
        workspaceId: true,
        organizationId: true,
        userId: true,
        invitedById: true,
        historyFromSeq: true,
        createdAt: true,
        user: { select: { displayName: true, username: true, photoUrl: true } },
      },
      orderBy: { createdAt: 'asc' },
    })

    if (guests.length === 0) return { items: [] }

    const memberships = await this.prisma.conversationMember.findMany({
      where: {
        userId: { in: guests.map((g) => g.userId) },
        leftAt: null,
        conversation: { workspaceId, deletedAt: null },
      },
      select: { userId: true, conversationId: true },
      orderBy: { joinedAt: 'asc' },
    })

    const roomsByUser = new Map<string, string[]>()
    for (const membership of memberships) {
      const existing = roomsByUser.get(membership.userId) ?? []
      existing.push(membership.conversationId)
      roomsByUser.set(membership.userId, existing)
    }

    return {
      items: guests.map((guest) => ({
        id: guest.id,
        workspaceId: guest.workspaceId,
        organizationId: guest.organizationId,
        userId: guest.userId,
        invitedById: guest.invitedById,
        historyFromSeq: guest.historyFromSeq,
        conversationIds: roomsByUser.get(guest.userId) ?? [],
        displayName: guest.user.displayName,
        username: guest.user.username,
        photoUrl: guest.user.photoUrl,
        createdAt: guest.createdAt.toISOString(),
      })),
    }
  }

  /** Revokes a workspace guest and removes them from this workspace's conversations (DEC-010 / #56). */
  async removeGuest(actor: Actor, workspaceId: string, userId: string) {
    await this.authz.require(actor, 'workspace.member.remove', { kind: 'workspace', workspaceId })

    await this.prisma.$transaction(async (tx) => {
      const now = new Date()
      const { count } = await tx.guest.updateMany({
        where: { workspaceId, userId, revokedAt: null },
        data: { revokedAt: now },
      })

      if (count === 0) throw Errors.notFound('That guest')

      await tx.conversationMember.updateMany({
        where: {
          userId,
          leftAt: null,
          conversation: { workspaceId },
        },
        data: { leftAt: now },
      })

      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          action: 'workspace.guest.removed',
          subjectType: 'workspace',
          subjectId: workspaceId,
          metadata: { userId },
        },
      })
    })
  }
}
