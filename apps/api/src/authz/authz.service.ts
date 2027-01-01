import { Injectable } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { Errors } from '../common/errors'
import {
  groupAllows,
  organizationAllows,
  platformAllows,
  resolveGroupRole,
  workspaceAllows,
  PERSONAL_CONVERSATION_ACTIONS,
  type Action,
  type GroupRole,
  type OrganizationRole,
  type PlatformRole,
  type WorkspaceRole,
} from './actions'

export interface Actor {
  userId: string
  sessionId: string
  platformRole?: PlatformRole
  displayName?: string
  username?: string
  photoUrl?: string
}

export type Resource =
  | { kind: 'organization'; organizationId: string }
  | { kind: 'workspace'; workspaceId: string }
  | { kind: 'conversation'; conversationId: string }
  | { kind: 'group'; groupId: string }
  | { kind: 'platform' }

/** Which scope granted the decision. Useful in audit records and in tests. */
export type GrantScope = 'organization' | 'workspace' | 'personal' | 'group' | 'platform'

export interface Decision {
  allowed: boolean
  scope?: GrantScope
  role?: OrganizationRole | WorkspaceRole | PlatformRole | GroupRole
  /**
   * True when the actor can see the resource at all, even though this particular action was
   * refused.
   *
   * This is the difference between "you may not know this exists" and "this action is not
   * available here". Returning not-found for a room the person is demonstrably sitting in is
   * not security, it is confusion — the IDOR protection only matters for resources whose
   * existence is itself a secret (§13.2).
   */
  visible?: boolean
  /** Why it was denied. Never returned to the client — used for audit and tests. */
  reason?: string
}

/**
 * The single authorization seam (ADR-0002).
 *
 * Every endpoint that touches tenant data passes through `require()`. Three rules hold:
 *
 * 1. **Deny by default.** An unknown combination is denied, not permitted.
 * 2. **No role comparison lives outside `actions.ts`.** This service asks the matrix; callers
 *    ask this service. Nothing writes `role === 'ADMIN'`.
 * 3. **Organization identity is derived, never accepted.** The caller supplies a resource id and
 *    the tenant is resolved from it server-side (§11.2).
 *
 * A denial returns "not found" rather than "forbidden" for tenant-scoped resources, so an actor
 * cannot probe another organization for the existence of a resource (§13.2 IDOR/BOLA).
 */
@Injectable()
export class AuthzService {
  constructor(private readonly prisma: PrismaService) {}

  async check(actor: Actor, action: Action, resource: Resource): Promise<Decision> {
    switch (resource.kind) {
      case 'platform':
        return this.checkPlatform(actor, action)
      case 'organization':
        return this.checkOrganization(actor, action, resource.organizationId)
      case 'workspace':
        return this.checkWorkspace(actor, action, resource.workspaceId)
      case 'conversation':
        return this.checkConversation(actor, action, resource.conversationId)
      case 'group':
        return this.checkGroup(actor, action, resource.groupId)
    }
  }

  /**
   * Throws if the action is not permitted. Returns the decision when it is.
   *
   * A resource the actor cannot see returns not-found, so its existence stays secret. A
   * resource they *can* see returns a forbidden that names the action, because pretending a
   * room they are reading does not exist only wastes their time.
   */
  async require(actor: Actor, action: Action, resource: Resource): Promise<Decision> {
    const decision = await this.check(actor, action, resource)

    if (!decision.allowed) {
      if (decision.visible) throw Errors.actionNotAvailable(action)
      throw Errors.notFound('That')
    }

    return decision
  }

  private async checkPlatform(actor: Actor, action: Action): Promise<Decision> {
    const staff = await this.prisma.platformAdministrator.findFirst({
      where: { userId: actor.userId, revokedAt: null },
      select: { role: true },
    })

    if (!staff) return { allowed: false, reason: 'not platform staff' }

    const role = staff.role as PlatformRole
    return platformAllows(role, action)
      ? { allowed: true, scope: 'platform', role }
      : { allowed: false, role, reason: `platform role ${role} may not ${action}` }
  }

  private async checkOrganization(
    actor: Actor,
    action: Action,
    organizationId: string,
  ): Promise<Decision> {
    // An id that was not supplied is not a wildcard (issue #48). Prisma drops an `undefined` field
    // from a `where`, so without this the lookup below matched whichever organization the actor
    // belonged to and allowed the action there — and a route that forgot to pass the id widened to
    // every tenant instead of failing.
    if (!organizationId) return { allowed: false, reason: 'no organization was named' }

    const membership = await this.prisma.organizationMember.findFirst({
      where: { organizationId, userId: actor.userId, removedAt: null },
      select: { role: true },
    })

    if (!membership) return { allowed: false, reason: 'not a member of this organization' }

    const role = membership.role as OrganizationRole
    return organizationAllows(role, action)
      ? { allowed: true, scope: 'organization', role }
      : { allowed: false, role, reason: `organization role ${role} may not ${action}` }
  }

  private async checkWorkspace(
    actor: Actor,
    action: Action,
    workspaceId: string,
  ): Promise<Decision> {
    // Same rule as the organization scope: `{ id: undefined }` would have matched any workspace.
    if (!workspaceId) return { allowed: false, reason: 'no workspace was named' }

    const workspace = await this.prisma.workspace.findFirst({
      where: { id: workspaceId, deletedAt: null },
      select: { organizationId: true },
    })

    if (!workspace) return { allowed: false, reason: 'workspace does not exist' }

    // A guest is checked first and never falls through to an organization role, even if they
    // somehow hold one. Guest confinement must not be escapable by accumulating memberships.
    const guest = await this.prisma.guest.findFirst({
      where: { workspaceId, userId: actor.userId, revokedAt: null },
      select: { id: true },
    })

    if (guest) {
      return workspaceAllows('GUEST', action)
        ? { allowed: true, scope: 'workspace', role: 'GUEST' }
        : { allowed: false, visible: true, role: 'GUEST', reason: `guests may not ${action}` }
    }

    const workspaceMembership = await this.prisma.workspaceMember.findFirst({
      where: { workspaceId, userId: actor.userId, removedAt: null },
      select: { role: true },
    })

    if (workspaceMembership) {
      const role = workspaceMembership.role as WorkspaceRole
      if (workspaceAllows(role, action)) {
        return { allowed: true, scope: 'workspace', role }
      }
    }

    const seesWorkspace = workspaceMembership !== null

    // An organization admin reaches workspace administration without being added to every
    // workspace individually. Content actions are not in the organization grant list, so this
    // does not let an admin read rooms they are not a member of.
    const organization = await this.checkOrganization(actor, action, workspace.organizationId)

    return organization.allowed || !seesWorkspace
      ? organization
      : { ...organization, visible: true }
  }

  private async checkConversation(
    actor: Actor,
    action: Action,
    conversationId: string,
  ): Promise<Decision> {
    // Same rule as the other two scopes: `{ id: undefined }` would have matched any conversation,
    // and conversation membership is the only thing standing between a personal chat and everyone.
    if (!conversationId) return { allowed: false, reason: 'no conversation was named' }

    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, deletedAt: null },
      select: { scope: true, workspaceId: true },
    })

    if (!conversation) return { allowed: false, reason: 'conversation does not exist' }

    // Membership of the conversation itself is required in both scopes. This is the check that
    // makes a removed member's next request return nothing (§6.2 acceptance criteria).
    const membership = await this.prisma.conversationMember.findFirst({
      where: { conversationId, userId: actor.userId, leftAt: null },
      select: { id: true },
    })

    if (!membership) return { allowed: false, reason: 'not a member of this conversation' }

    // A personal conversation has no tenant, so conversation membership is the whole story.
    // No organization role can reach it — which is what makes personal chat invisible to
    // organization administrators (ADR-0002).
    if (conversation.scope === 'PERSONAL') {
      return PERSONAL_CONVERSATION_ACTIONS.includes(action)
        ? { allowed: true, scope: 'personal' }
        : {
            allowed: false,
            visible: true,
            reason: `${action} is not available in a personal conversation`,
          }
    }

    if (!conversation.workspaceId) {
      // Unreachable while the check constraint holds; treated as a denial rather than a crash.
      return { allowed: false, reason: 'organization conversation without a workspace' }
    }

    return this.checkWorkspace(actor, action, conversation.workspaceId)
  }

  /**
   * Group administration, resolved inside the group.
   *
   * Two checks, in this order, and the order is the point:
   *
   * 1. **Membership of the underlying conversation.** A group *is* a conversation, so the room's
   *    own membership interval decides whether this person is in it at all. Someone removed from
   *    the room is out of the group, whatever `group_members` still says.
   * 2. **The group role.** Resolved by `resolveGroupRole`, asked against `GROUP_GRANTS`. A
   *    workspace or organization role is never consulted: an organization owner who is a plain
   *    member of a group is a plain member of that group.
   *
   * A non-member is answered with `visible: false`, which `require()` turns into not-found. A
   * member who is merely not allowed to administer gets a visible denial naming the action,
   * because they can already see the group and pretending otherwise wastes their time.
   */
  private async checkGroup(actor: Actor, action: Action, groupId: string): Promise<Decision> {
    // Same rule as the other scopes (issue #48): `{ id: undefined }` would match any group the
    // database holds, and the actor's role in that arbitrary group would decide the request.
    if (!groupId) return { allowed: false, reason: 'no group was named' }

    const group = await this.prisma.group.findFirst({
      where: { id: groupId, deletedAt: null, conversation: { deletedAt: null } },
      select: {
        createdById: true,
        members: { select: { userId: true, role: true } },
        conversation: {
          select: {
            members: { where: { leftAt: null }, select: { userId: true } },
          },
        },
      },
    })

    if (!group) return { allowed: false, reason: 'group does not exist' }

    const isMember = group.conversation.members.some((m) => m.userId === actor.userId)
    if (!isMember) return { allowed: false, reason: 'not a member of this group' }

    const participantIds = group.conversation.members.map((m) => m.userId)
    const role = resolveGroupRole({
      userId: actor.userId,
      createdById: group.createdById,
      participantIds,
      rows: group.members.map((m) => ({ userId: m.userId, role: m.role as GroupRole })),
    })

    if (!role) return { allowed: false, reason: 'not a member of this group' }

    return groupAllows(role, action)
      ? { allowed: true, scope: 'group', role }
      : { allowed: false, visible: true, role, reason: `group role ${role} may not ${action}` }
  }
}
