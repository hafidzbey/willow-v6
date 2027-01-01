import { Injectable } from '@nestjs/common'
import { Prisma } from '@willow/database'
import { PrismaService } from '../prisma/prisma.service'
import { AuthzService, type Actor } from '../authz/authz.service'
import { canManageMember, type OrganizationRole } from '../authz/actions'
import { Errors } from '../common/errors'

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
  ) {}

  /**
   * Creates an organization.
   *
   * Deliberately requires no prior tenancy: this is how a tenant comes into existence, so
   * there is nothing to authorize against yet. The creator becomes its owner in the same
   * transaction — an organization with no owner is unrecoverable.
   */
  async create(actor: Actor, input: { name: string; slug: string; description?: string }) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const organization = await tx.organization.create({
          data: {
            name: input.name,
            slug: input.slug,
            description: input.description ?? null,
            createdById: actor.userId,
            members: { create: { userId: actor.userId, role: 'OWNER' } },
          },
          select: { id: true, name: true, slug: true, createdAt: true },
        })

        await tx.auditLog.create({
          data: {
            actorId: actor.userId,
            action: 'organization.created',
            subjectType: 'organization',
            subjectId: organization.id,
            metadata: { slug: organization.slug },
          },
        })

        return { ...organization, createdAt: organization.createdAt.toISOString(), role: 'OWNER' }
      })
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw Errors.slugTaken()
      }
      throw error
    }
  }

  /** Organizations the actor currently belongs to. */
  async listMine(actor: Actor) {
    const memberships = await this.prisma.organizationMember.findMany({
      where: { userId: actor.userId, removedAt: null, organization: { deletedAt: null } },
      select: {
        role: true,
        organization: { select: { id: true, name: true, slug: true, description: true } },
      },
      orderBy: { joinedAt: 'asc' },
    })

    return memberships.map((m) => ({ ...m.organization, role: m.role }))
  }

  /**
   * The member directory.
   *
   * Guests are excluded: a guest is in the organization's data but not of it, and listing them
   * beside employees misrepresents who belongs (§6.3).
   */
  async directory(actor: Actor, organizationId: string) {
    await this.authz.require(actor, 'organization.directory.read', {
      kind: 'organization',
      organizationId,
    })

    const members = await this.prisma.organizationMember.findMany({
      where: { organizationId, removedAt: null },
      select: {
        role: true,
        joinedAt: true,
        user: {
          select: { id: true, displayName: true, username: true, photoUrl: true, bio: true },
        },
      },
      orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
    })

    return members.map((m) => ({
      ...m.user,
      role: m.role,
      joinedAt: m.joinedAt.toISOString(),
    }))
  }

  async invite(
    actor: Actor,
    organizationId: string,
    input: { role: 'ADMIN' | 'MEMBER'; maxUses?: number; expiresInHours?: number },
  ) {
    await this.authz.require(actor, 'organization.member.invite', {
      kind: 'organization',
      organizationId,
    })

    const code = `WLW-${Math.random().toString(36).slice(2, 10).toUpperCase()}`

    const invitation = await this.prisma.organizationInvitation.create({
      data: {
        organizationId,
        code,
        role: input.role,
        createdById: actor.userId,
        maxUses: input.maxUses ?? null,
        expiresAt: input.expiresInHours
          ? new Date(Date.now() + input.expiresInHours * 3_600_000)
          : null,
      },
      select: { code: true, role: true, maxUses: true, expiresAt: true },
    })

    await this.prisma.auditLog.create({
      data: {
        actorId: actor.userId,
        action: 'organization.invitation.created',
        subjectType: 'organization',
        subjectId: organizationId,
        metadata: { role: invitation.role },
      },
    })

    return { ...invitation, expiresAt: invitation.expiresAt?.toISOString() ?? null }
  }

  /** Redeems an invitation code. Idempotent: joining twice is not an error. */
  async join(actor: Actor, code: string) {
    const invitation = await this.prisma.organizationInvitation.findUnique({
      where: { code },
      select: {
        id: true,
        organizationId: true,
        role: true,
        maxUses: true,
        useCount: true,
        expiresAt: true,
        revokedAt: true,
        organization: { select: { name: true, slug: true, deletedAt: true } },
      },
    })

    if (!invitation || invitation.revokedAt || invitation.organization.deletedAt) {
      throw Errors.notFound('That invitation')
    }

    if (invitation.expiresAt && invitation.expiresAt.getTime() <= Date.now()) {
      throw Errors.invitationExpired()
    }

    if (invitation.maxUses !== null && invitation.useCount >= invitation.maxUses) {
      throw Errors.invitationExhausted()
    }

    const existing = await this.prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: { organizationId: invitation.organizationId, userId: actor.userId },
      },
      select: { role: true, removedAt: true },
    })

    if (existing && existing.removedAt === null) {
      return { organizationId: invitation.organizationId, role: existing.role, alreadyMember: true }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.organizationMember.upsert({
        where: {
          organizationId_userId: {
            organizationId: invitation.organizationId,
            userId: actor.userId,
          },
        },
        create: {
          organizationId: invitation.organizationId,
          userId: actor.userId,
          role: invitation.role,
        },
        update: { removedAt: null, role: invitation.role },
      })

      await tx.organizationInvitation.update({
        where: { id: invitation.id },
        data: { useCount: { increment: 1 } },
      })

      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          action: 'organization.member.joined',
          subjectType: 'organization',
          subjectId: invitation.organizationId,
          metadata: { via: 'invitation', role: invitation.role },
        },
      })
    })

    return { organizationId: invitation.organizationId, role: invitation.role, alreadyMember: false }
  }

  /**
   * Removes a member and revokes their sessions.
   *
   * The last owner cannot be removed: an organization without an owner cannot transfer
   * ownership, change billing, or be deleted (§13.5).
   */
  async removeMember(actor: Actor, organizationId: string, userId: string) {
    const decision = await this.authz.require(actor, 'organization.member.remove', {
      kind: 'organization',
      organizationId,
    })

    const member = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
      select: { role: true, removedAt: true },
    })

    if (!member || member.removedAt !== null) throw Errors.notFound('That member')

    if (!canManageMember(decision.role as OrganizationRole, member.role as OrganizationRole)) {
      throw Errors.actionNotAvailable('organization.member.remove')
    }

    if (member.role === 'OWNER') {
      const owners = await this.prisma.organizationMember.count({
        where: { organizationId, role: 'OWNER', removedAt: null },
      })
      if (owners <= 1) throw Errors.lastOwner()
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.organizationMember.update({
        where: { organizationId_userId: { organizationId, userId } },
        data: { removedAt: new Date() },
      })

      // Removal must end access now, not when the access token happens to expire.
      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      })

      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          action: 'organization.member.removed',
          subjectType: 'organization',
          subjectId: organizationId,
          metadata: { userId },
        },
      })
    })
  }
}
