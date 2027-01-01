import { Injectable } from '@nestjs/common'
import type { Prisma } from '@willow/database'
import { PrismaService } from '../prisma/prisma.service'
import { OutboxService } from '../outbox/outbox.service'
import { AuthzService, type Actor } from '../authz/authz.service'
import { canManageMember, resolveGroupRole, type GroupRole, type GroupRoleRow } from '../authz/actions'
import { Errors } from '../common/errors'
import { toPublicUser } from '../users/user.mapper'
import { resolveVisibility } from '../users/visibility'
import { MAX_GROUP_MEMBERS } from './dto'

/**
 * Groups (§5.1 G-01, G-02, G-08).
 *
 * A group **is** a conversation — the `Group` row hangs off one by a unique `conversation_id` — so
 * messages, sync, receipts and membership already work in one. What did not exist was any way to
 * create one, name it, staff it, or leave it, and no notion of who administers it. That is what
 * this service adds, and it adds it without a second messaging path: every group here is a
 * `PERSONAL`-scope `GROUP` conversation, `PRIVATE_ROOM` by construction, and `MessagesService`
 * needs no knowledge of it.
 *
 * Three rules the shape of this file follows:
 *
 * 1. **`ConversationMember` is membership.** Who is in the group is an active row in the room's own
 *    membership table, which is the table every authorization check in the product joins. A
 *    `GroupMember` row carries the role and nothing else.
 * 2. **Exactly one owner.** Every path that could leave zero owners is refused, and promoting
 *    someone to `OWNER` hands ownership over in the same transaction rather than creating a second
 *    one. `ownerMustTransfer` is the error a client shows when it hits the refusal.
 * 3. **A group with nobody left in it is deleted, not emptied.** Leaving is not deletion, but the
 *    last person leaving is, because a group whose members have all left is a row no client can
 *    reach.
 */
@Injectable()
export class GroupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly authz: AuthzService,
  ) {}

  /**
   * Creates a personal group.
   *
   * `PERSONAL` scope, deliberately: a personal group has no tenant, so no organization
   * administrator can reach into it, and the `conversation_scope_tenancy` CHECK constraint keeps
   * that true in the database rather than in this file. Workspace rooms with names already exist
   * through `POST /conversations`; giving them group administration is a separate change.
   */
  async create(actor: Actor, input: { name: string; memberIds: string[] }) {
    const memberIds = [...new Set(input.memberIds)].filter((id) => id !== actor.userId)

    if (memberIds.length + 1 > MAX_GROUP_MEMBERS) throw Errors.groupIsFull(MAX_GROUP_MEMBERS)

    await this.assertPeopleExist(memberIds)
    await this.assertNoBlockBetween(actor.userId, memberIds)

    const groupId = await this.prisma.$transaction(async (tx) => {
      const conversation = await tx.conversation.create({
        data: {
          type: 'GROUP',
          scope: 'PERSONAL',
          privacyMode: 'PRIVATE_ROOM',
          members: { create: [actor.userId, ...memberIds].map((userId) => ({ userId })) },
          group: { create: { name: input.name, createdById: actor.userId } },
        },
        select: { id: true, group: { select: { id: true } } },
      })

      if (!conversation.group) throw Errors.notFound('That group')

      const groupId = conversation.group.id

      await tx.groupMember.createMany({
        data: [
          { groupId, userId: actor.userId, role: 'OWNER' },
          ...memberIds.map((userId) => ({
            groupId,
            userId,
            role: 'MEMBER' as const,
          })),
        ],
      })

      // Sequence 0 belongs to creation, as it does for a room (§39).
      await tx.conversationEvent.create({
        data: { conversationId: conversation.id, seq: 0, kind: 'CREATED', actorId: actor.userId },
      })

      // One event per person added. A client learns about a new group from its conversation list —
      // an event alone cannot reach someone who is not subscribed to a room they do not know about
      // — but the event is what a client that is *already* open uses to refresh, and it costs
      // nothing to be right about who joined.
      for (const userId of [actor.userId, ...memberIds]) {
        await this.outbox.record(tx, {
          type: 'conversation.member_joined',
          payload: { conversationId: conversation.id, userId },
          conversationId: conversation.id,
          conversationSeq: 0,
        })
      }

      return conversation.group.id
    })

    return this.read(actor, groupId)
  }

  /** The groups the actor is an active member of, most recently active first. */
  async list(actor: Actor, limit: number) {
    const memberships = await this.prisma.conversationMember.findMany({
      where: {
        userId: actor.userId,
        leftAt: null,
        conversation: { deletedAt: null, group: { deletedAt: null } },
      },
      select: {
        conversation: {
          select: {
            id: true,
            lastSeq: true,
            lastMessageAt: true,
            createdAt: true,
            /**
             * Who is in the room is `ConversationMember`. Counting the group's role rows instead
             * asks a different table a different question, and gets it wrong for every room that
             * predates the role rows — the pilot workspaces, and any titled room created before
             * this branch wrote them. The count is a number a client puts on screen, so it comes
             * from the same place as the member list the read route returns.
             */
            _count: { select: { members: { where: { leftAt: null } } } },
            group: {
              select: {
                id: true,
                name: true,
                description: true,
                photoUrl: true,
                createdById: true,
                members: { select: { userId: true, role: true } },
              },
            },
          },
        },
        lastReadSeq: true,
      },
      // A group with no messages has a null `last_message_at`, and Postgres sorts nulls first on
      // a descending order. A group someone just created would otherwise lead a list sorted by
      // recency, above rooms that have actual unread messages.
      orderBy: { conversation: { lastMessageAt: { sort: 'desc', nulls: 'last' } } },
      take: limit,
    })

    return {
      groups: memberships.map((m) => {
        const group = m.conversation.group
        if (!group) throw Errors.notFound('That group')

        const myRole = roleOf(actor.userId, {
          ...group,
          participantIds: [actor.userId],
        })
        if (!myRole) throw Errors.notFound('That group')

        return {
          id: group.id,
          conversationId: m.conversation.id,
          name: group.name,
          description: group.description,
          photoUrl: group.photoUrl,
          memberCount: m.conversation._count.members,
          myRole,
          lastSeq: m.conversation.lastSeq,
          lastReadSeq: m.lastReadSeq,
          unread: Math.max(0, m.conversation.lastSeq - m.lastReadSeq),
          lastMessageAt: m.conversation.lastMessageAt?.toISOString() ?? null,
          createdAt: m.conversation.createdAt.toISOString(),
        }
      }),
      count: memberships.length,
    }
  }

  /**
   * One group, with its members.
   *
   * Members see each other: that is what a group is, and hiding the list from a member would make
   * the feature unusable. What is *not* disclosed is anything the members' own privacy settings
   * hide — photos and last-seen are resolved through the same boundary every other profile view
   * uses, rather than being read straight off the row here.
   */
  async read(actor: Actor, groupId: string) {
    await this.authz.require(actor, 'group.read', { kind: 'group', groupId })

    const group = await this.prisma.group.findFirst({
      where: { id: groupId, deletedAt: null, conversation: { deletedAt: null } },
      select: {
        id: true,
        name: true,
        description: true,
        photoUrl: true,
        createdById: true,
        createdAt: true,
        updatedAt: true,
        members: { select: { userId: true, role: true } },
        conversation: {
          select: {
            id: true,
            members: {
              where: { leftAt: null },
              select: {
                userId: true,
                joinedAt: true,
                user: {
                  select: {
                    id: true,
                    displayName: true,
                    username: true,
                    photoUrl: true,
                    bio: true,
                    lastSeenAt: true,
                    isOnline: true,
                    privacy: true,
                  },
                },
              },
            },
          },
        },
      },
    })

    if (!group) throw Errors.notFound('That group')

    const roleRows: GroupRoleRow[] = group.members.map((m) => ({
      userId: m.userId,
      role: m.role as GroupRole,
    }))

    const participantIds = group.conversation.members.map((m) => m.userId)
    const contactIds = await this.contactIdsAmong(actor.userId, participantIds)
    const myRole = roleOf(actor.userId, {
      createdById: group.createdById,
      participantIds,
      members: roleRows,
    })
    if (!myRole) throw Errors.notFound('That group')

    return {
      id: group.id,
      conversationId: group.conversation.id,
      name: group.name,
      description: group.description,
      photoUrl: group.photoUrl,
      createdById: group.createdById,
      myRole,
      createdAt: group.createdAt.toISOString(),
      updatedAt: group.updatedAt.toISOString(),
      memberCount: group.conversation.members.length,
      members: group.conversation.members.map((m) => ({
        role: roleOf(m.userId, {
          createdById: group.createdById,
          participantIds,
          members: roleRows,
        })!,
        joinedAt: m.joinedAt.toISOString(),
        user: toPublicUser(m.user, {
          canSeeLastSeen: resolveVisibility(
            m.user.privacy?.lastSeenVisibility,
            contactIds.has(m.userId),
          ),
          canSeePhoto: resolveVisibility(m.user.privacy?.photoVisibility, contactIds.has(m.userId)),
        }),
      })),
    }
  }

  /** Renames a group or changes its description or photo. Owner and admins. */
  async update(
    actor: Actor,
    groupId: string,
    patch: { name?: string; description?: string | null; photoUrl?: string | null },
  ) {
    await this.authz.require(actor, 'group.update', { kind: 'group', groupId })

    await this.prisma.group.update({
      where: { id: groupId },
      data: {
        ...(patch.name === undefined ? {} : { name: patch.name }),
        ...(patch.description === undefined ? {} : { description: patch.description }),
        ...(patch.photoUrl === undefined ? {} : { photoUrl: patch.photoUrl }),
      },
    })

    // No `ConversationEvent` and no outbox event: the sync stream carries messages and membership,
    // and `POLICY_CHANGED` in that enum means policy. A name is not worth inventing a contract for
    // in this change; a group's clients refetch it when they open it.
    return this.read(actor, groupId)
  }

  /**
   * Deletes a group for everyone. Owner only.
   *
   * The room is soft-deleted rather than removed, so its messages stay attributable and the
   * deletion is auditable; every membership interval is closed in the same transaction, which is
   * what makes the group disappear from each member's list.
   */
  async destroy(actor: Actor, groupId: string): Promise<void> {
    await this.authz.require(actor, 'group.delete', { kind: 'group', groupId })

    await this.prisma.$transaction(async (tx) => {
      const group = await tx.group.findFirst({
        where: { id: groupId, deletedAt: null, conversation: { deletedAt: null } },
        select: { id: true, conversationId: true },
      })

      if (!group) throw Errors.notFound('That group')

      await this.closeEveryone(tx, group.id, group.conversationId)
    })
  }

  /**
   * Leaves a group.
   *
   * The owner may not leave while anyone else is in it: the group would be left with no one able
   * to administer it, and no client has a way to express "adopt this abandoned group". The remedy
   * is to promote someone, which is a `PATCH` on that person's role.
   *
   * When the owner is the last member, leaving deletes the group — see `destroy`, which this
   * reaches for rather than duplicating.
   */
  async leave(actor: Actor, groupId: string): Promise<void> {
    await this.authz.require(actor, 'group.leave', { kind: 'group', groupId })

    const group = await this.prisma.group.findFirst({
      where: { id: groupId, deletedAt: null, conversation: { deletedAt: null } },
      select: {
        id: true,
        conversationId: true,
        createdById: true,
        members: { select: { userId: true, role: true } },
        conversation: { select: { members: { where: { leftAt: null }, select: { userId: true } } } },
      },
    })

    if (!group) throw Errors.notFound('That group')

    const participantIds = group.conversation.members.map((m) => m.userId)
    const others = participantIds.filter((id) => id !== actor.userId)
    const role = roleOf(actor.userId, { ...group, participantIds })

    if (!role) throw Errors.notFound('That membership')
    if (role === 'OWNER' && others.length > 0) throw Errors.ownerMustTransfer()
    if (role === 'OWNER' && others.length === 0) return this.destroy(actor, groupId)

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.conversationMember.updateMany({
        where: { conversationId: group.conversationId, userId: actor.userId, leftAt: null },
        data: { leftAt: new Date() },
      })

      if (count === 0) throw Errors.notFound('That membership')

      await tx.groupMember.deleteMany({ where: { groupId: group.id, userId: actor.userId } })

      const seq = await nextSeq(tx, group.conversationId)

      await tx.conversationEvent.create({
        data: {
          conversationId: group.conversationId,
          seq,
          kind: 'MEMBER_LEFT',
          actorId: actor.userId,
          subjectUserId: actor.userId,
        },
      })

      await this.outbox.record(tx, {
        type: 'conversation.member_removed',
        payload: { conversationId: group.conversationId, userId: actor.userId },
        conversationId: group.conversationId,
        conversationSeq: seq,
      })
    })
  }

  /**
   * Adds people to a group. Owner and admins.
   *
   * All or nothing: if one of the people named is already in the group the request is refused with
   * `ALREADY_A_GROUP_MEMBER` rather than adding the rest, because a client that retries a partial
   * batch has no way to know which half landed.
   */
  async addMembers(actor: Actor, groupId: string, userIds: string[]) {
    await this.authz.require(actor, 'group.member.add', { kind: 'group', groupId })

    const group = await this.prisma.group.findFirst({
      where: { id: groupId, deletedAt: null, conversation: { deletedAt: null } },
      select: {
        id: true,
        conversationId: true,
        createdById: true,
        members: { select: { userId: true, role: true } },
        conversation: {
          select: {
            type: true,
            members: { where: { leftAt: null }, select: { userId: true } },
          },
        },
      },
    })

    if (!group) throw Errors.notFound('That group')

    const active = new Set(group.conversation.members.map((m) => m.userId))
    const toAdd = [...new Set(userIds)].filter((id) => id !== actor.userId)

    if (toAdd.some((id) => active.has(id))) throw Errors.alreadyAGroupMember()
    if (active.size + toAdd.length > MAX_GROUP_MEMBERS) throw Errors.groupIsFull(MAX_GROUP_MEMBERS)

    await this.assertPeopleExist(toAdd)
    await this.assertNoBlockBetween(actor.userId, toAdd)

    await this.prisma.$transaction(async (tx) => {
      // Roles are written for everyone before the first role write lands, so a room created before
      // roles existed cannot end up half-migrated with no owner (see `resolveGroupRole`).
      await this.materialiseRoles(tx, group, [...active])

      // Synchronize `Conversation.type` to 'GROUP' in the same transaction (Issue #40, Option 1).
      // Covers rooms created with `type: 'DIRECT'` that grow to 3+ members or already have a Group row.
      if (group.conversation.type !== 'GROUP') {
        await tx.conversation.updateMany({
          where: { id: group.conversationId, type: { not: 'GROUP' } },
          data: { type: 'GROUP' },
        })
      }

      for (const userId of toAdd) {
        /* Leaving is a soft leave: the `ConversationMember` row stays, with `leftAt` set, so
         * somebody who left still holds `(conversation_id, user_id)`. Adding them back has to
         * restore that row. Inserting a second one for the pair fails the unique constraint, which
         * reached the client as a 500 on the route whose only job is to add people — the shape a
         * client hits when somebody is removed by mistake and put back a minute later.
         *
         * `joinedAt` moves to the re-join, because that is when they joined the room they are in. */
        const restored = await tx.conversationMember.updateMany({
          where: { conversationId: group.conversationId, userId },
          data: { leftAt: null, joinedAt: new Date() },
        })

        if (restored.count === 0) {
          await tx.conversationMember.create({
            data: { conversationId: group.conversationId, userId },
          })
        }

        // Their role row was deleted when they left, so this is the only row for the pair either
        // way — and a re-added person is a member, not the admin they may have been before.
        await tx.groupMember.upsert({
          where: { groupId_userId: { groupId: group.id, userId } },
          create: { groupId: group.id, userId, role: 'MEMBER' as const },
          update: { role: 'MEMBER' as const },
        })

        const seq = await nextSeq(tx, group.conversationId)

        await tx.conversationEvent.create({
          data: {
            conversationId: group.conversationId,
            seq,
            kind: 'MEMBER_JOINED',
            actorId: actor.userId,
            subjectUserId: userId,
          },
        })

        await this.outbox.record(tx, {
          type: 'conversation.member_joined',
          payload: { conversationId: group.conversationId, userId },
          conversationId: group.conversationId,
          conversationSeq: seq,
        })
      }
    })

    return this.read(actor, groupId)
  }

  /**
   * Removes someone from a group, or removes yourself by using `leave`'s rules.
   *
   * The owner cannot be removed: `groupMemberIsOwner` says to transfer ownership first. Removing
   * yourself through this route is a leave, and is routed there rather than refused, because a
   * client that offers "exit group" from a member list is doing exactly that.
   */
  async removeMember(actor: Actor, groupId: string, subjectUserId: string): Promise<void> {
    if (subjectUserId === actor.userId) return this.leave(actor, groupId)

    const actorDecision = await this.authz.require(actor, 'group.member.remove', {
      kind: 'group',
      groupId,
    })

    const group = await this.prisma.group.findFirst({
      where: { id: groupId, deletedAt: null, conversation: { deletedAt: null } },
      select: {
        id: true,
        conversationId: true,
        createdById: true,
        members: { select: { userId: true, role: true } },
        conversation: { select: { members: { where: { leftAt: null }, select: { userId: true } } } },
      },
    })

    if (!group) throw Errors.notFound('That group')

    const participantIds = group.conversation.members.map((m) => m.userId)
    const targetRole = roleOf(subjectUserId, { ...group, participantIds })
    if (!targetRole) throw Errors.notFound('That member')
    if (targetRole === 'OWNER') throw Errors.groupMemberIsOwner()
    if (!canManageMember(actorDecision.role as GroupRole, targetRole)) {
      throw Errors.actionNotAvailable('group.member.remove')
    }

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.conversationMember.updateMany({
        where: { conversationId: group.conversationId, userId: subjectUserId, leftAt: null },
        data: { leftAt: new Date() },
      })

      if (count === 0) throw Errors.notFound('That member')

      await tx.groupMember.deleteMany({ where: { groupId: group.id, userId: subjectUserId } })

      const seq = await nextSeq(tx, group.conversationId)

      await tx.conversationEvent.create({
        data: {
          conversationId: group.conversationId,
          seq,
          kind: 'MEMBER_REMOVED',
          actorId: actor.userId,
          subjectUserId,
        },
      })

      await this.outbox.record(tx, {
        type: 'conversation.member_removed',
        payload: { conversationId: group.conversationId, userId: subjectUserId },
        conversationId: group.conversationId,
        conversationSeq: seq,
      })

      // Addressed to the removed person's own channel — the same reasoning as
      // `ConversationsService.removeMember`: they are no longer a subscriber to the room, so an
      // event published only there would never reach them.
      await this.outbox.record(tx, {
        type: 'security.session_revoked',
        payload: {
          userId: subjectUserId,
          sessionId: null,
          reason: 'removed from group',
        },
      })
    })
  }

  /**
   * Promotes or demotes a member. Owner only.
   *
   * `role: 'OWNER'` **transfers** ownership: the actor's own row becomes `ADMIN` in the same
   * transaction, so the group never has two owners and never has none.
   */
  async changeRole(actor: Actor, groupId: string, subjectUserId: string, role: GroupRole) {
    const actorDecision = await this.authz.require(actor, 'group.member.changeRole', {
      kind: 'group',
      groupId,
    })

    if (subjectUserId === actor.userId && role !== 'OWNER') throw Errors.ownerMustTransfer()

    const group = await this.prisma.group.findFirst({
      where: { id: groupId, deletedAt: null, conversation: { deletedAt: null } },
      select: {
        id: true,
        conversationId: true,
        createdById: true,
        members: { select: { userId: true, role: true } },
        conversation: { select: { members: { where: { leftAt: null }, select: { userId: true } } } },
      },
    })

    if (!group) throw Errors.notFound('That group')

    const active = group.conversation.members.map((m) => m.userId)
    const targetRole = roleOf(subjectUserId, { ...group, participantIds: active })
    if (!targetRole) throw Errors.notFound('That member')
    if (!canManageMember(actorDecision.role as GroupRole, targetRole, role)) {
      throw Errors.actionNotAvailable('group.member.changeRole')
    }

    await this.prisma.$transaction(async (tx) => {
      await this.materialiseRoles(tx, group, active)

      if (role === 'OWNER') {
        await tx.groupMember.updateMany({
          where: { groupId: group.id, userId: actor.userId },
          data: { role: 'ADMIN' },
        })
      }

      await tx.groupMember.updateMany({
        where: { groupId: group.id, userId: subjectUserId },
        data: { role },
      })

      const seq = await nextSeq(tx, group.conversationId)

      await tx.conversationEvent.create({
        data: {
          conversationId: group.conversationId,
          seq,
          kind: 'ROLE_CHANGED',
          actorId: actor.userId,
          subjectUserId,
          metadata: { role },
        },
      })
    })

    return this.read(actor, groupId)
  }

  /**
   * Closes every membership and soft-deletes the room. The one place a group stops existing, used
   * both by `destroy` and by the last member leaving.
   */
  private async closeEveryone(
    tx: Prisma.TransactionClient,
    groupId: string,
    conversationId: string,
  ): Promise<void> {
    const members = await tx.conversationMember.findMany({
      where: { conversationId, leftAt: null },
      select: { userId: true },
    })

    await tx.conversationMember.updateMany({
      where: { conversationId, leftAt: null },
      data: { leftAt: new Date() },
    })

    await tx.groupMember.deleteMany({ where: { groupId } })

    await tx.group.update({ where: { id: groupId }, data: { deletedAt: new Date() } })
    await tx.conversation.update({
      where: { id: conversationId },
      data: { deletedAt: new Date() },
    })

    for (const member of members) {
      await this.outbox.record(tx, {
        type: 'conversation.member_removed',
        payload: { conversationId, userId: member.userId },
        conversationId,
      })
    }
  }

  /**
   * Writes the role rows a room is missing.
   *
   * Only relevant to rooms created by `POST /conversations` before it wrote roles; the same rule
   * `resolveGroupRole` applies on read, applied on write so the two cannot disagree afterwards.
   */
  private async materialiseRoles(
    tx: Prisma.TransactionClient,
    group: { id: string; createdById: string; members: { userId: string }[] },
    activeUserIds: string[],
  ): Promise<void> {
    if (group.members.length > 0) return

    await tx.groupMember.createMany({
      data: activeUserIds.map((userId) => ({
        groupId: group.id,
        userId,
        role: userId === group.createdById ? ('OWNER' as const) : ('MEMBER' as const),
      })),
    })
  }

  /** Everyone named must be a real account; a group is not a way to conjure one. */
  private async assertPeopleExist(userIds: string[]): Promise<void> {
    if (userIds.length === 0) return

    const found = await this.prisma.user.findMany({
      where: { id: { in: userIds }, deletedAt: null },
      select: { id: true },
    })

    if (found.length !== userIds.length) throw Errors.notFound('That person')
  }

  /**
   * A block is not a way into someone's group.
   *
   * The pair checked is the one doing the adding and the one being added, which is the check the
   * existing personal-conversation path makes. A full pairwise check — what should happen to an
   * existing group when two of its members block each other — is a product decision this change
   * does not make, and is filed rather than guessed at.
   */
  private async assertNoBlockBetween(actorUserId: string, userIds: string[]): Promise<void> {
    if (userIds.length === 0) return

    const blocked = await this.prisma.blockedUser.findFirst({
      where: {
        OR: [
          { blockerId: actorUserId, blockedId: { in: userIds } },
          { blockerId: { in: userIds }, blockedId: actorUserId },
        ],
      },
      select: { id: true },
    })

    if (blocked) throw Errors.notFound('That person')
  }

  /** Which of these people the actor has saved as a contact, for the privacy boundary. */
  private async contactIdsAmong(actorUserId: string, userIds: string[]): Promise<Set<string>> {
    if (userIds.length === 0) return new Set()

    const contacts = await this.prisma.contact.findMany({
      where: { ownerId: actorUserId, matchedUserId: { in: userIds } },
      select: { matchedUserId: true },
    })

    return new Set(contacts.map((c) => c.matchedUserId).filter((id): id is string => id !== null))
  }
}

function roleOf(
  userId: string,
  group: {
    createdById: string
    participantIds: readonly string[]
    members: readonly GroupRoleRow[]
  },
): GroupRole | null {
  return resolveGroupRole({
    userId,
    createdById: group.createdById,
    participantIds: group.participantIds,
    rows: group.members,
  })
}

/**
 * Takes the next sequence for a conversation.
 *
 * The same statement `ConversationsService.removeMember` uses, for the same reason: the counter is
 * allocated in the same transaction as the row that consumes it, and the row is unique on
 * `(conversation_id, seq)`, so two events cannot race for one number.
 */
async function nextSeq(tx: Prisma.TransactionClient, conversationId: string): Promise<number> {
  const [row] = await tx.$queryRaw<{ last_seq: number }[]>`
    UPDATE conversations SET last_seq = last_seq + 1
     WHERE id = ${conversationId}::uuid
 RETURNING last_seq
  `

  if (!row) throw Errors.notFound('That group')

  return row.last_seq
}
