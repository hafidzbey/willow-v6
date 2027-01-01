import { Injectable } from '@nestjs/common'
import type { ConversationEntry, ReceiptStatus, SyncPage } from '@willow/types'
import { type Visibility } from '@willow/database'
import { PrismaService } from '../prisma/prisma.service'
import { OutboxService } from '../outbox/outbox.service'
import { AuthzService, type Actor } from '../authz/authz.service'
import { Errors } from '../common/errors'
import { toPublicUser } from '../users/user.mapper'
import type { ConversationDetail, ConversationParticipant } from './dto'
import { toMessage } from './messages.service'

const MAX_SYNC_ENTRIES = 200

/** The user fields a member summary needs, plus the privacy settings that govern the photo. */
interface MemberUserRow {
  id: string
  displayName: string
  username: string | null
  photoUrl: string | null
  bio: string | null
  lastSeenAt: Date | null
  isOnline: boolean
  deletedAt?: Date | null
  privacy: {
    lastSeenVisibility: Visibility
    photoVisibility: Visibility
  } | null
}

type MemberSummary = {
  userId: string
  displayName: string
  photoUrl: string | null
}

type LastMessagePreview = {
  id: string
  senderId: string
  body: string
  seq: number
  createdAt: string
}

type LastMessageRow = {
  id: string
  conversationId: string
  senderId: string | null
  body: string | null
  seq: number
  createdAt: Date
}

type VisibilityValue = Visibility | undefined

function resolveVisibility(setting: VisibilityValue, isContact: boolean): boolean {
  switch (setting) {
    case 'NOBODY':
      return false
    case 'CONTACTS':
      return isContact
    case 'EVERYONE':
    case undefined:
      return true
  }
}

/**
 * Projects one member through `toPublicUser`, the single privacy boundary the rest of the API
 * uses. A photo hidden on `GET /users/{id}` must be hidden here too, so the row's `photoUrl` is
 * never read directly.
 */
function summarizeMember(
  user: MemberUserRow,
  viewerId: string,
  contacts: Set<string>,
): MemberSummary {
  if (user.deletedAt != null) {
    return {
      userId: user.id,
      displayName: 'Deleted account',
      photoUrl: null,
    }
  }

  const isSelf = user.id === viewerId
  const projected = toPublicUser(user, {
    canSeeLastSeen: isSelf
      ? true
      : resolveVisibility(user.privacy?.lastSeenVisibility, contacts.has(user.id)),
    canSeePhoto: isSelf
      ? true
      : resolveVisibility(user.privacy?.photoVisibility, contacts.has(user.id)),
  })

  return {
    userId: projected.id,
    displayName: projected.displayName,
    photoUrl: projected.photoUrl,
  }
}

/**
 * Projects an active conversation participant for `GET /v1/conversations/:id`, applying both
 * account-deletion redaction and the `toPublicUser` privacy boundary.
 */
function projectParticipant(
  member: { joinedAt: Date; user: MemberUserRow },
  viewerId: string,
  contacts: Set<string>,
): ConversationParticipant {
  const { user, joinedAt } = member
  if (user.deletedAt != null) {
    return {
      userId: user.id,
      displayName: 'Deleted account',
      username: null,
      photoUrl: null,
      joinedAt: joinedAt.toISOString(),
    }
  }

  const isSelf = user.id === viewerId
  const projected = toPublicUser(user, {
    canSeeLastSeen: isSelf
      ? true
      : resolveVisibility(user.privacy?.lastSeenVisibility, contacts.has(user.id)),
    canSeePhoto: isSelf
      ? true
      : resolveVisibility(user.privacy?.photoVisibility, contacts.has(user.id)),
  })

  return {
    userId: projected.id,
    displayName: projected.displayName,
    username: projected.username,
    photoUrl: projected.photoUrl,
    joinedAt: joinedAt.toISOString(),
  }
}

/**
 * Resolves privacy for every member in a page with a constant number of queries: one fetch of
 * the subject users, one fetch of which subjects have the viewer saved as a contact, then the
 * pure projection above.
 */
async function projectMembers(
  prisma: PrismaService,
  viewerId: string,
  members: Array<{ conversationId: string; user: MemberUserRow }>,
): Promise<Map<string, MemberSummary[]>> {
  const subjectIds = [...new Set(members.map((m) => m.user.id))]

  const contacts = await prisma.contact.findMany({
    where: { ownerId: { in: subjectIds }, matchedUserId: viewerId },
    select: { ownerId: true },
  })

  const contactIds = new Set(contacts.map((c) => c.ownerId))
  const byConversation = new Map<string, MemberSummary[]>()

  for (const { conversationId, user } of members) {
    const summaries = byConversation.get(conversationId) ?? []
    summaries.push(summarizeMember(user, viewerId, contactIds))
    byConversation.set(conversationId, summaries)
  }

  return byConversation
}

/**
 * The newest message per conversation, one query for the whole page.
 *
 * A deleted newest message is still returned, not dropped: the client contract says a deleted
 * message is not a missing one. The Flutter `MessagePreview` has no `deletedAt` field, so the
 * deletion is expressed as an empty `body` (the model already coalesces a missing body to '').
 */
async function lastMessagesByConversation(
  prisma: PrismaService,
  conversationIds: string[],
): Promise<Map<string, LastMessagePreview>> {
  const rows = await prisma.$queryRaw<LastMessageRow[]>`
    SELECT DISTINCT ON (conversation_id)
           id,
           conversation_id AS "conversationId",
           sender_id AS "senderId",
           body,
           seq,
           created_at AS "createdAt"
      FROM messages
     WHERE conversation_id = ANY(${conversationIds}::uuid[])
     ORDER BY conversation_id, seq DESC
  `

  return new Map(
    rows.map((row) => [
      row.conversationId,
      {
        id: row.id,
        // SYSTEM and AI messages have no human sender. The client preview expects a string, so a
        // missing sender is expressed as the empty string rather than null.
        senderId: row.senderId ?? '',
        body: row.body ?? '',
        seq: row.seq,
        createdAt: row.createdAt.toISOString(),
      },
    ]),
  )
}

@Injectable()
export class ConversationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly authz: AuthzService,
  ) {}

  /**
   * Creates a conversation (D-01).
   *
   * The privacy mode is chosen here, at creation, and it is the one decision that cannot be
   * quietly changed later: `PERSONAL` rooms are locked to `PRIVATE_ROOM` by a database
   * constraint, and moving an organization room between modes is an explicit action with a
   * warning (§6.3), not a settings toggle.
   *
   * An AI Workspace additionally requires the workspace's own AI policy to be on. A room
   * created as an AI Workspace inside a workspace with AI disabled would promise something the
   * policy forbids.
   */
  async create(
    actor: Actor,
    input: {
      scope: 'PERSONAL' | 'ORGANIZATION'
      privacyMode: 'PRIVATE_ROOM' | 'AI_WORKSPACE'
      memberIds: string[]
      workspaceId?: string
      title?: string
    },
  ) {
    if (input.scope === 'PERSONAL') {
      if (input.privacyMode !== 'PRIVATE_ROOM') {
        throw Errors.aiNotAvailable('Obrolan pribadi tidak dapat menjadi AI Workspace.')
      }
      const other = input.memberIds[0]
      if (input.memberIds.length !== 1 || !other) throw Errors.badPersonalConversation()
      return this.createPersonal(actor, other)
    }

    const workspaceId = input.workspaceId
    if (!workspaceId) throw Errors.badOrganizationConversation()

    await this.authz.require(actor, 'conversation.member.add', { kind: 'workspace', workspaceId })

    const workspace = await this.prisma.workspace.findFirst({
      where: { id: workspaceId, deletedAt: null },
      select: { organizationId: true, policy: { select: { aiEnabled: true } } },
    })

    if (!workspace) throw Errors.notFound('That workspace')

    if (input.privacyMode === 'AI_WORKSPACE' && workspace.policy?.aiEnabled !== true) {
      throw Errors.aiNotAvailable(
        'AI dimatikan untuk workspace ini, jadi ruangan AI Workspace tidak dapat dibuat.',
      )
    }

    // Everyone added must already be in the workspace; otherwise the room would contain people
    // the workspace does not know it has.
    const memberIds = [...new Set([actor.userId, ...input.memberIds])]

    const eligible = await this.prisma.workspaceMember.findMany({
      where: { workspaceId, userId: { in: memberIds }, removedAt: null },
      select: { userId: true },
    })

    if (eligible.length !== memberIds.length) throw Errors.notAWorkspaceMember()

    return this.prisma.$transaction(async (tx) => {
      const conversation = await tx.conversation.create({
        data: {
          // Any room that carries a `Group` row — even a two-person titled room — is a GROUP so
          // `Conversation.type` and the group routes stay in step (Issue #40, Option 1).
          type: input.title || memberIds.length > 2 ? 'GROUP' : 'DIRECT',
          scope: 'ORGANIZATION',
          organizationId: workspace.organizationId,
          workspaceId,
          privacyMode: input.privacyMode,
          members: { create: memberIds.map((userId) => ({ userId })) },
          ...(input.title
            ? {
                group: {
                  create: {
                    name: input.title,
                    createdById: actor.userId,
                    // Roles are written at creation, not left for a later migration of roles that
                    // did not exist when this route was written. Without them the creator of a
                    // titled room owns a group with no owner in it (see `resolveGroupRole`).
                    members: {
                      create: memberIds.map((userId) => ({
                        userId,
                        role: userId === actor.userId ? ('OWNER' as const) : ('MEMBER' as const),
                      })),
                    },
                  },
                },
              }
            : {}),
        },
        select: { id: true, type: true, scope: true, privacyMode: true, createdAt: true },
      })

      await tx.conversationEvent.create({
        data: { conversationId: conversation.id, seq: 0, kind: 'CREATED', actorId: actor.userId },
      })

      await this.outbox.record(tx, {
        type: 'conversation.member_joined',
        payload: { conversationId: conversation.id, userId: actor.userId },
        conversationId: conversation.id,
        conversationSeq: 0,
        organizationId: workspace.organizationId,
      })

      return {
        ...conversation,
        createdAt: conversation.createdAt.toISOString(),
        title: input.title ?? null,
        memberIds,
        alreadyExisted: false,
      }
    })
  }

  /**
   * A personal 1:1 has no tenant at all. Deduplicated on the pair, so opening a chat with
   * someone twice returns the same room rather than fragmenting the history.
   */
  private async createPersonal(actor: Actor, otherUserId: string) {
    if (otherUserId === actor.userId) throw Errors.badPersonalConversation()

    // The member row is a foreign key, so the person has to exist before the room can be built.
    // Without this check the constraint answered first: a stale id from a client produced
    // `Internal server error` rather than "that person isn't here anymore" (§W-03, found by the
    // route sweep in test/e2e/route-authz.e2e.mjs).
    const person = await this.prisma.user.findFirst({
      where: { id: otherUserId, deletedAt: null },
      select: { id: true },
    })

    if (!person) throw Errors.notFound('That person')

    const blocked = await this.prisma.blockedUser.findFirst({
      where: {
        OR: [
          { blockerId: otherUserId, blockedId: actor.userId },
          { blockerId: actor.userId, blockedId: otherUserId },
        ],
      },
      select: { id: true },
    })

    if (blocked) throw Errors.notFound('That person')

    const existing = await this.prisma.conversation.findFirst({
      where: {
        scope: 'PERSONAL',
        // `DIRECT`, not any personal room. A personal *group* also contains this pair, and
        // returning it here would answer "open a chat with Ana" with the group Ana is in.
        // Excluding any room with a `Group` row keeps legacy rows from colliding as well.
        type: 'DIRECT',
        group: { is: null },
        deletedAt: null,
        AND: [
          { members: { some: { userId: actor.userId, leftAt: null } } },
          { members: { some: { userId: otherUserId, leftAt: null } } },
        ],
      },
      select: { id: true, type: true, scope: true, privacyMode: true, createdAt: true },
    })

    if (existing) {
      return {
        ...existing,
        createdAt: existing.createdAt.toISOString(),
        title: null,
        memberIds: [actor.userId, otherUserId],
        alreadyExisted: true,
      }
    }

    const conversation = await this.prisma.conversation.create({
      data: {
        type: 'DIRECT',
        scope: 'PERSONAL',
        privacyMode: 'PRIVATE_ROOM',
        members: { create: [{ userId: actor.userId }, { userId: otherUserId }] },
      },
      select: { id: true, type: true, scope: true, privacyMode: true, createdAt: true },
    })

    return {
      ...conversation,
      createdAt: conversation.createdAt.toISOString(),
      title: null,
      memberIds: [actor.userId, otherUserId],
      alreadyExisted: false,
    }
  }

  /** Conversations the actor is currently a member of, most recently active first. */
  async list(actor: Actor) {
    const memberships = await this.prisma.conversationMember.findMany({
      where: { userId: actor.userId, leftAt: null, conversation: { deletedAt: null } },
      select: {
        lastReadSeq: true,
        conversation: {
          select: {
            id: true,
            type: true,
            scope: true,
            privacyMode: true,
            organizationId: true,
            workspaceId: true,
            lastSeq: true,
            lastMessageAt: true,
            group: { select: { name: true } },
          },
        },
      },
      orderBy: { conversation: { lastMessageAt: 'desc' } },
    })

    const conversationIds = memberships.map((m) => m.conversation.id)

    if (conversationIds.length === 0) return []

    const [memberRows, lastByConversation] = await Promise.all([
      this.prisma.conversationMember.findMany({
        where: { conversationId: { in: conversationIds }, leftAt: null },
        select: {
          conversationId: true,
          user: {
            select: {
              id: true,
              displayName: true,
              username: true,
              photoUrl: true,
              bio: true,
              lastSeenAt: true,
              isOnline: true,
              privacy: { select: { lastSeenVisibility: true, photoVisibility: true } },
            },
          },
        },
        orderBy: { joinedAt: 'asc' },
      }),
      lastMessagesByConversation(this.prisma, conversationIds),
    ])

    const membersByConversation = await projectMembers(this.prisma, actor.userId, memberRows)

    return memberships.map((m) => ({
      id: m.conversation.id,
      type: m.conversation.type,
      scope: m.conversation.scope,
      privacyMode: m.conversation.privacyMode,
      organizationId: m.conversation.organizationId,
      workspaceId: m.conversation.workspaceId,
      title: m.conversation.group?.name ?? null,
      lastSeq: m.conversation.lastSeq,
      lastReadSeq: m.lastReadSeq,
      unread: Math.max(0, m.conversation.lastSeq - m.lastReadSeq),
      lastMessageAt: m.conversation.lastMessageAt?.toISOString() ?? null,
      members: membersByConversation.get(m.conversation.id) ?? [],
      lastMessage: lastByConversation.get(m.conversation.id) ?? null,
    }))
  }

  /**
   * Single conversation detail (Issue #42).
   *
   * Returns room metadata, active participants projected through the public privacy boundary
   * (with deleted accounts redacted), the latest visible non-deleted message respecting any
   * guest history floor, and the caller's read cursor. Non-members and missing rooms receive 404.
   */
  async getById(actor: Actor, conversationId: string): Promise<ConversationDetail> {
    await this.authz.require(actor, 'conversation.read', { kind: 'conversation', conversationId })

    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, deletedAt: null },
      select: {
        id: true,
        scope: true,
        type: true,
        organizationId: true,
        workspaceId: true,
        privacyMode: true,
        lastSeq: true,
        createdAt: true,
        updatedAt: true,
        group: { select: { name: true, deletedAt: true } },
        members: {
          where: { leftAt: null },
          orderBy: { joinedAt: 'asc' },
          select: {
            userId: true,
            lastReadSeq: true,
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
                deletedAt: true,
                privacy: { select: { lastSeenVisibility: true, photoVisibility: true } },
              },
            },
          },
        },
      },
    })

    if (!conversation) throw Errors.notFound('That conversation')

    let guestFloor = 0
    if (conversation.workspaceId) {
      const guest = await this.prisma.guest.findFirst({
        where: { workspaceId: conversation.workspaceId, userId: actor.userId, revokedAt: null },
        select: { historyFromSeq: true },
      })

      if (guest) {
        // Same floor rule as `events()`: null means no pre-join history (clamped to `lastSeq`),
        // `0` grants full history, and a positive sequence grants from that sequence inclusive.
        guestFloor = guest.historyFromSeq ?? conversation.lastSeq
      }
    }

    const subjectIds = [
      ...new Set(conversation.members.filter((m) => m.user.deletedAt === null).map((m) => m.user.id)),
    ]

    const [contacts, latestMessage] = await Promise.all([
      subjectIds.length > 0
        ? this.prisma.contact.findMany({
            where: { ownerId: { in: subjectIds }, matchedUserId: actor.userId },
            select: { ownerId: true },
          })
        : Promise.resolve([]),
      this.prisma.message.findFirst({
        where: {
          conversationId,
          deletedAt: null,
          ...(guestFloor > 0 ? { seq: { gte: guestFloor } } : {}),
        },
        orderBy: { seq: 'desc' },
        select: {
          id: true,
          senderId: true,
          body: true,
          seq: true,
          createdAt: true,
        },
      }),
    ])

    const contactIds = new Set(contacts.map((c) => c.ownerId))
    const participants = conversation.members.map((member) =>
      projectParticipant(member, actor.userId, contactIds),
    )

    const callerMembership = conversation.members.find((m) => m.userId === actor.userId)
    const callerCursor = callerMembership
      ? {
          lastReadSeq: callerMembership.lastReadSeq,
          unread: Math.max(0, conversation.lastSeq - callerMembership.lastReadSeq),
        }
      : null

    return {
      id: conversation.id,
      scope: conversation.scope,
      type: conversation.type,
      title:
        conversation.group && conversation.group.deletedAt === null
          ? conversation.group.name
          : null,
      organizationId: conversation.organizationId,
      workspaceId: conversation.workspaceId,
      privacyMode: conversation.privacyMode,
      lastSeq: conversation.lastSeq,
      createdAt: conversation.createdAt.toISOString(),
      updatedAt: conversation.updatedAt.toISOString(),
      participants,
      lastMessage: latestMessage
        ? {
            id: latestMessage.id,
            senderId: latestMessage.senderId ?? '',
            body: latestMessage.body ?? '',
            seq: latestMessage.seq,
            createdAt: latestMessage.createdAt.toISOString(),
          }
        : null,
      callerCursor,
    }
  }

  /** The room's active members, projected through the same privacy rules as a public profile. */
  async getMembers(actor: Actor, conversationId: string): Promise<{ items: MemberSummary[] }> {
    await this.authz.require(actor, 'conversation.read', { kind: 'conversation', conversationId })

    const members = await this.prisma.conversationMember.findMany({
      where: { conversationId, leftAt: null },
      select: {
        conversationId: true,
        user: {
          select: {
            id: true,
            displayName: true,
            username: true,
            photoUrl: true,
            bio: true,
            lastSeenAt: true,
            isOnline: true,
            privacy: { select: { lastSeenVisibility: true, photoVisibility: true } },
          },
        },
      },
      orderBy: { joinedAt: 'asc' },
    })

    const membersByConversation = await projectMembers(this.prisma, actor.userId, members)

    return { items: membersByConversation.get(conversationId) ?? [] }
  }

  /**
   * Cursor-based incremental sync (ADR-0003).
   *
   * Returns messages *and* membership/policy events interleaved on the same sequence, so a
   * client replaying a gap sees a join or a removal in the position it actually happened.
   *
   * A guest is additionally clamped to the sequence from which history was granted — pre-join
   * history is not theirs to replay (§6.3 P0).
   */
  async events(actor: Actor, conversationId: string, sinceSeq: number): Promise<SyncPage> {
    await this.authz.require(actor, 'conversation.read', { kind: 'conversation', conversationId })

    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { lastSeq: true, workspaceId: true },
    })

    if (!conversation) throw Errors.notFound('That conversation')

    let floor = sinceSeq

    if (conversation.workspaceId) {
      const guest = await this.prisma.guest.findFirst({
        where: { workspaceId: conversation.workspaceId, userId: actor.userId, revokedAt: null },
        select: { historyFromSeq: true },
      })

      if (guest) {
        // No grant means no pre-join history at all, which is the default.
        floor = Math.max(floor, (guest.historyFromSeq ?? conversation.lastSeq) - 1)
      }
    }

    const [messages, conversationEvents] = await Promise.all([
      this.prisma.message.findMany({
        where: { conversationId, seq: { gt: floor } },
        orderBy: { seq: 'asc' },
        take: MAX_SYNC_ENTRIES,
      }),
      this.prisma.conversationEvent.findMany({
        where: { conversationId, seq: { gt: floor } },
        orderBy: { seq: 'asc' },
        take: MAX_SYNC_ENTRIES,
      }),
    ])

    const entries: ConversationEntry[] = [
      ...messages.map((m) => ({ kind: 'message' as const, seq: m.seq, message: toMessage(m) })),
      ...conversationEvents.map((e) => ({
        kind: 'event' as const,
        seq: e.seq,
        event: {
          id: e.id,
          type: e.kind,
          actorId: e.actorId,
          subjectUserId: e.subjectUserId,
          createdAt: e.createdAt.toISOString(),
        },
      })),
    ]
      .sort((a, b) => a.seq - b.seq)
      .slice(0, MAX_SYNC_ENTRIES)

    // `hasMore` is derived from truncation, not from comparing against `lastSeq`.
    //
    // The counter can legitimately run ahead of the highest existing entry — a send that lost a
    // race to the unique constraint consumes a number without producing a row. Comparing
    // against it would tell a fully synced client that it is still behind.
    return {
      entries,
      latestSeq: conversation.lastSeq,
      hasMore: entries.length === MAX_SYNC_ENTRIES,
    }
  }

  /**
   * Advances a read receipt to a sequence.
   *
   * Monotonic by construction: the update only applies where the stored value is lower, so a
   * late event arriving out of order is discarded rather than moving the marker backwards.
   */
  async advanceReceipt(
    actor: Actor,
    conversationId: string,
    upToSeq: number,
    status: ReceiptStatus,
  ): Promise<{ advanced: boolean; lastReadSeq: number }> {
    await this.authz.require(actor, 'conversation.read', { kind: 'conversation', conversationId })

    const result = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.conversationMember.updateMany({
        where: { conversationId, userId: actor.userId, leftAt: null, lastReadSeq: { lt: upToSeq } },
        data: { lastReadSeq: upToSeq },
      })

      if (count > 0) {
        await this.outbox.record(tx, {
          type: 'receipt.advanced',
          payload: { conversationId, userId: actor.userId, status, upToSeq },
          conversationId,
          conversationSeq: upToSeq,
        })
      }

      const membership = await tx.conversationMember.findFirst({
        where: { conversationId, userId: actor.userId },
        select: { lastReadSeq: true },
      })

      return { advanced: count > 0, lastReadSeq: membership?.lastReadSeq ?? 0 }
    })

    return result
  }

  /**
   * Removes a member.
   *
   * Three things happen in one transaction: the membership interval closes, a conversation
   * event takes a sequence so the removal appears in the stream at the right position, and a
   * revocation event is queued so any open socket is dropped rather than left listening.
   */
  async removeMember(actor: Actor, conversationId: string, subjectUserId: string): Promise<void> {
    await this.authz.require(actor, 'conversation.member.remove', {
      kind: 'conversation',
      conversationId,
    })

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.conversationMember.updateMany({
        where: { conversationId, userId: subjectUserId, leftAt: null },
        data: { leftAt: new Date() },
      })

      if (count === 0) throw Errors.notFound('That member')

      const [conversation] = await tx.$queryRaw<{ last_seq: number }[]>`
        UPDATE conversations SET last_seq = last_seq + 1
         WHERE id = ${conversationId}::uuid
     RETURNING last_seq
      `

      if (!conversation) throw Errors.notFound('That conversation')

      await tx.conversationEvent.create({
        data: {
          conversationId,
          seq: conversation.last_seq,
          kind: 'MEMBER_REMOVED',
          actorId: actor.userId,
          subjectUserId,
        },
      })

      await this.outbox.record(tx, {
        type: 'conversation.member_removed',
        payload: { conversationId, userId: subjectUserId },
        conversationId,
        conversationSeq: conversation.last_seq,
      })

      // Addressed to the removed person's own channel, not the room's. They are no longer a
      // subscriber to the room, so an event published only there would never reach them and
      // their socket would sit open, listening to nothing, until the token expired.
      await this.outbox.record(tx, {
        type: 'security.session_revoked',
        payload: {
          userId: subjectUserId,
          sessionId: null,
          reason: 'removed from conversation',
        },
      })
    })
  }
}
