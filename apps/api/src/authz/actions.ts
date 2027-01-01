/**
 * The centralized permission matrix (ADR-0002, founder amendment 2026-08-28).
 *
 * This file is the ONLY place a role is compared against a capability. Controllers and services
 * ask `AuthzService` whether an action is permitted; they never write `role === 'ADMIN'`.
 * Scattering that comparison is how a permission ends up meaning two different things in two
 * endpoints, and how one of them quietly stops being checked.
 *
 * ── Migration path to custom roles (P2, enterprise) ──────────────────────────────────────────
 * The enums below are closed-beta scaffolding. Should custom roles be required:
 *
 *   1. Add `permissions` (action catalogue), `roles` (tenant-scoped, named) and `role_permissions`
 *      tables. The action strings in `ACTIONS` become the seed rows of `permissions` — they are
 *      already stable identifiers, which is why they are named after product verbs rather than
 *      HTTP methods.
 *   2. Backfill: create one system role row per enum value per tenant, with the grants below.
 *      Existing membership rows gain a nullable `role_id` alongside the enum column.
 *   3. Cut over `AuthzService` to read grants from `role_permissions`, falling back to the enum
 *      while `role_id` is null.
 *   4. Drop the enum columns once every membership row carries a `role_id`.
 *
 * Nothing in the rest of the codebase changes, because nothing else reads a role.
 */

export const ACTIONS = [
  'organization.read',
  'organization.update',
  'organization.delete',
  'organization.member.invite',
  'organization.member.remove',
  'organization.member.changeRole',
  'organization.directory.read',
  'organization.audit.read',
  'organization.retention.update',

  'workspace.create',
  'workspace.read',
  'workspace.update',
  'workspace.delete',
  'workspace.member.add',
  'workspace.member.remove',
  'workspace.policy.update',

  'conversation.read',
  'conversation.post',
  'conversation.member.add',
  'conversation.member.remove',

  // Group administration. A group is a conversation (see the `Group` model), but its roles are
  // the group's own — WhatsApp's OWNER/ADMIN/MEMBER — and are not the workspace roles above. A
  // workspace administrator has no group-admin power by virtue of being one, and an organization
  // admin cannot reach into a personal group at all.
  'group.read',
  'group.update',
  'group.delete',
  'group.leave',
  'group.member.add',
  'group.member.remove',
  'group.member.changeRole',

  'ai.consent.grant',
  'ai.invoke',
  'ai.killSwitch.toggle',

  'task.create',
  'task.assign',
  'task.transition',

  'decision.confirm',
  'approval.decide',

  'support.case.read',
] as const

export type Action = (typeof ACTIONS)[number]

export type OrganizationRole = 'OWNER' | 'ADMIN' | 'MEMBER'
export type WorkspaceRole = 'ADMIN' | 'MEMBER' | 'GUEST'
export type PlatformRole = 'SUPPORT_OPERATOR' | 'PLATFORM_ADMIN'
export type GroupRole = 'OWNER' | 'ADMIN' | 'MEMBER'

/**
 * Organization-scope grants. Deny by default: an action absent from a role's list is denied.
 * There is no wildcard and no inheritance chain, so a reader sees exactly what a role may do.
 */
export const ORGANIZATION_GRANTS: Record<OrganizationRole, readonly Action[]> = {
  OWNER: [
    'organization.read',
    'organization.update',
    'organization.delete',
    'organization.member.invite',
    'organization.member.remove',
    'organization.member.changeRole',
    'organization.directory.read',
    'organization.audit.read',
    'organization.retention.update',
    'workspace.create',
    'workspace.read',
    'workspace.update',
    'workspace.delete',
    'workspace.member.add',
    'workspace.member.remove',
    'workspace.policy.update',
    'ai.killSwitch.toggle',
  ],

  ADMIN: [
    'organization.read',
    'organization.update',
    'organization.member.invite',
    'organization.member.remove',
    'organization.member.changeRole',
    'organization.directory.read',
    'organization.audit.read',
    'workspace.create',
    'workspace.read',
    'workspace.update',
    'workspace.delete',
    'workspace.member.add',
    'workspace.member.remove',
    'workspace.policy.update',
    'ai.killSwitch.toggle',
  ],

  MEMBER: ['organization.read', 'organization.directory.read', 'workspace.create'],
} as const

/**
 * Workspace-scope grants.
 *
 * `GUEST` is the important row: a guest may participate in the rooms it was invited to and can
 * see nothing about the organization around them. It also cannot invoke AI, because a guest has
 * not agreed to the organization's AI policy and is frequently an external party (§6.3 P0).
 */
export const WORKSPACE_GRANTS: Record<WorkspaceRole, readonly Action[]> = {
  ADMIN: [
    'workspace.read',
    'workspace.update',
    'workspace.member.add',
    'workspace.member.remove',
    'workspace.policy.update',
    'conversation.read',
    'conversation.post',
    'conversation.member.add',
    'conversation.member.remove',
    'ai.consent.grant',
    'ai.invoke',
    'ai.killSwitch.toggle',
    'task.create',
    'task.assign',
    'task.transition',
    'decision.confirm',
    'approval.decide',
  ],

  MEMBER: [
    'workspace.read',
    'conversation.read',
    'conversation.post',
    'ai.consent.grant',
    'ai.invoke',
    'task.create',
    'task.transition',
  ],

  GUEST: ['workspace.read', 'conversation.read', 'conversation.post'],
} as const

/**
 * Platform-scope grants, held outside tenant data.
 *
 * Deliberately almost empty. Platform staff can reach a support case; they cannot read
 * conversation content by virtue of the role alone.
 */
export const PLATFORM_GRANTS: Record<PlatformRole, readonly Action[]> = {
  SUPPORT_OPERATOR: ['support.case.read'],
  PLATFORM_ADMIN: ['support.case.read', 'ai.killSwitch.toggle'],
} as const

/** Actions available inside a personal conversation, which has no tenant at all (ADR-0002). */
export const PERSONAL_CONVERSATION_ACTIONS: readonly Action[] = [
  'conversation.read',
  'conversation.post',
] as const

/**
 * Group grants, resolved inside a group rather than inside a tenant.
 *
 * Three deliberate asymmetries, each one a decision rather than an accident:
 *
 * - **A member may leave and read.** Leaving is not an administrative act — a person who cannot
 *   leave a group they were added to has been given no way out — so it is not an admin power.
 * - **An admin may not delete.** Deleting a group takes it away from everyone in it, which is why
 *   it sits with the owner alone. An admin can rename it, add people and remove people.
 * - **An admin may not touch roles.** Promotion and demotion are how the owner delegates, and an
 *   admin who can demote the owner who appointed them is not a delegate.
 */
export const GROUP_GRANTS: Record<GroupRole, readonly Action[]> = {
  OWNER: [
    'group.read',
    'group.leave',
    'group.update',
    'group.delete',
    'group.member.add',
    'group.member.remove',
    'group.member.changeRole',
  ],

  ADMIN: [
    'group.read',
    'group.leave',
    'group.update',
    'group.member.add',
    'group.member.remove',
  ],

  MEMBER: ['group.read', 'group.leave'],
} as const

/** One row of `group_members`, as the resolver needs it. */
export interface GroupRoleRow {
  userId: string
  role: GroupRole
}

/**
 * Strict role hierarchy shared by group and organization member-management checks.
 *
 * Used *in addition to* the grant matrix above whenever an action targets another member, so a
 * delegate (`ADMIN`) can never remove a peer or superior or promote anyone to `OWNER`.
 */
const RANK = { MEMBER: 0, ADMIN: 1, OWNER: 2 } as const

export function canManageMember(
  actor: keyof typeof RANK,
  target: keyof typeof RANK,
  newRole?: keyof typeof RANK,
): boolean {
  const actorRank = RANK[actor]
  const targetRank = RANK[target]
  if (actorRank === undefined || targetRank === undefined) return false
  if (actor === 'OWNER') return newRole === undefined || RANK[newRole] !== undefined
  return (
    targetRank < actorRank &&
    (newRole === undefined || (RANK[newRole] !== undefined && RANK[newRole] <= actorRank))
  )
}

/**
 * The role a person holds in a group, and the single place that rule is written.
 *
 * Membership in the underlying conversation (`participantIds`) is checked first: a non-member
 * returns `null` even in legacy rooms with no `group_members` rows and even if they are
 * `createdById`.
 *
 * A row in `group_members` is authoritative when it exists. It may not exist in one case: rooms
 * created by `POST /conversations` before group roles were written at creation, where the `Group`
 * row carries a `createdById` and no roles were recorded. For those, the creator is the owner and
 * everyone else is a member — the same state the room was created in, reconstructed rather than
 * guessed, and only while no roles have been recorded for anyone. `GroupsService.create` and
 * `ConversationsService.create` both write the rows, so this path is compatibility, not a second
 * source of truth.
 */
export function resolveGroupRole(input: {
  userId: string
  createdById: string
  participantIds: readonly string[]
  rows: readonly GroupRoleRow[]
}): GroupRole | null {
  if (!input.participantIds.includes(input.userId)) return null
  const row = input.rows.find((r) => r.userId === input.userId)
  if (row) return row.role
  return input.rows.length === 0 && input.userId === input.createdById ? 'OWNER' : 'MEMBER'
}

export function groupAllows(role: GroupRole | null, action: Action): boolean {
  return role !== null && (GROUP_GRANTS[role]?.includes(action) ?? false)
}

export function organizationAllows(role: OrganizationRole, action: Action): boolean {
  return ORGANIZATION_GRANTS[role]?.includes(action) ?? false
}

export function workspaceAllows(role: WorkspaceRole, action: Action): boolean {
  return WORKSPACE_GRANTS[role]?.includes(action) ?? false
}

export function platformAllows(role: PlatformRole, action: Action): boolean {
  return PLATFORM_GRANTS[role]?.includes(action) ?? false
}
