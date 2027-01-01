import { Injectable } from '@nestjs/common'
import type { AccountDeletionResult, AccountExport } from '@willow/types'
import { PrismaService } from '../prisma/prisma.service'
import { Errors } from '../common/errors'
import { PhoneService } from '../auth/phone.service'

/**
 * What the export will not hand over, and why — returned in the document rather than left to
 * documentation.
 *
 * The list exists because an omission a reader can see is a different thing from one they have to
 * discover. It is also the part of the response meant to change: when `P-02` decides the protocol,
 * entry one is what moves.
 */
const EXCLUSIONS = [
  {
    what: 'Message bodies',
    why:
      'Personal messages are committed to end-to-end encryption (ADR-0007). Once that lands the server cannot produce their content, so an export promising it would be permanently broken or would force a plaintext retention path the product forbids. Counts and date ranges are included instead.',
  },
  {
    what: 'OTP codes, refresh tokens and session secrets',
    why:
      'Credentials are not data a person needs returned, and a refresh token in an exported file is a live capability rather than a record.',
  },
  {
    what: 'Push tokens',
    why:
      'Reported as a yes/no flag. The token itself would let anyone holding the file send to that device.',
  },
  {
    what: 'Other participants in shared conversations',
    why:
      'A conversation is shared. This document describes the account\u2019s own membership and activity, never the other people\u2019s profiles, messages or read state.',
  },
  {
    what: 'Operator backups and server logs',
    why:
      'A snapshot the operator holds is not reachable from this code path, and the retention window that makes deletion true end to end is an open decision (ADR-0012).',
  },
]

/**
 * Account deletion and data export (§5.1, ADR-0015).
 *
 * Two properties decide the whole design, and both are enforced here rather than described:
 *
 *   1. **Deletion is a tombstone, not a row removal.** A hard delete cascades through
 *      `ConversationMember`, `Contact` and `Session`, which would remove one person's account out of
 *      another person's conversation. `Message.senderId` is nullable and `MessageTombstone` exists
 *      precisely so that history outlives the account that produced it.
 *   2. **The export states its own limits.** Message bodies are not exported and the response says
 *      so, with the reason.
 *
 * The deletion path deliberately stops short of three things, all recorded in ADR-0015: it does not
 * require re-authentication, it does not touch operator backups, and it cannot delete key material
 * held on the device (ADR-0014, client work).
 */
@Injectable()
export class PrivacyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly phones: PhoneService,
  ) {}

  /**
   * Deletes the account, destroying the personal data on the row and everything keyed to it.
   *
   * The `User` row survives with `deleted_at` set and nothing else identifying. It has to: a message
   * someone else holds keeps a stable `sender_id`, so it renders as a deleted account instead of a
   * broken reference.
   */
  async deleteAccount(userId: string, ip?: string): Promise<AccountDeletionResult> {
    return this.prisma.$transaction(async (tx) => {
      // Re-checks `deletedAt` rather than trusting the caller: a second call on an already-deleted
      // account must not resurrect state or re-audit the action.
      const user = await tx.user.findFirst({
        where: { id: userId, deletedAt: null },
        select: { id: true },
      })

      if (!user) throw Errors.notFound('That account')

      const now = new Date()

      // Sessions die first, and they are the one part of this that is a security boundary rather
      // than a privacy one: `AuthGuard` validates the session and never looks at `User.deletedAt`,
      // so a session left alive would keep working against an account that no longer exists.
      //
      // `updateMany` covers the rotation chains as well, which `revokeChain` walks one link at a
      // time. Every successor belongs to the same user, so a single statement reaches all of them —
      // the chain walk matters for reuse detection, where the set is unknown, and not here, where it
      // is exactly "all of this account's".
      const sessions = await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      })

      const devices = await tx.device.deleteMany({ where: { userId } })

      // The number is the login credential and the strongest identifier on the account. Removing
      // the row releases the unique `lookup_hash`, so the number can register again as a new
      // account.
      const phones = await tx.userPhone.deleteMany({ where: { userId } })

      const privacySettings = await tx.userPrivacySettings.deleteMany({ where: { userId } })
      const contacts = await tx.contact.deleteMany({ where: { ownerId: userId } })

      // Other people's address books point at this user. Left alone, the number stays bound to a
      // tombstone: the contact would read "Deleted account" forever and would never re-match, since
      // re-registering the same number creates a new user row.
      const contactMatchesCleared = await tx.contact.updateMany({
        where: { matchedUserId: userId },
        data: { matchedUserId: null },
      })

      const discoveryConsent = await tx.contactMatchConsent.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      })

      const aiConsent = await tx.aiProcessingConsent.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      })

      const notifications = await tx.notification.deleteMany({ where: { userId } })
      const notificationSettings = await tx.notificationSetting.deleteMany({ where: { userId } })

      // A deleted account must not keep operator authority.
      const administrator = await tx.platformAdministrator.deleteMany({ where: { userId } })

      const assignments = await tx.taskAssignee.deleteMany({ where: { userId } })

      // Membership ends; the room and its history do not.
      const conversationMemberships = await tx.conversationMember.updateMany({
        where: { userId, leftAt: null },
        data: { leftAt: now },
      })
      const workspaceMemberships = await tx.workspaceMember.updateMany({
        where: { userId, removedAt: null },
        data: { removedAt: now },
      })
      const guestAccess = await tx.guest.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      })

      await tx.user.update({
        where: { id: userId },
        data: {
          displayName: 'Deleted account',
          username: null,
          photoUrl: null,
          bio: null,
          timezone: 'Asia/Jakarta',
          language: 'en',
          isOnline: false,
          lastSeenAt: null,
          deletedAt: now,
        },
      })

      const destroyed: Record<string, number> = {
        sessionsRevoked: sessions.count,
        devices: devices.count,
        phones: phones.count,
        privacySettings: privacySettings.count,
        contacts: contacts.count,
        contactMatchesCleared: contactMatchesCleared.count,
        discoveryConsentRevoked: discoveryConsent.count,
        aiConsentRevoked: aiConsent.count,
        notifications: notifications.count,
        notificationSettings: notificationSettings.count,
        administratorRoles: administrator.count,
        taskAssignments: assignments.count,
        conversationMembershipsLeft: conversationMemberships.count,
        workspaceMembershipsEnded: workspaceMemberships.count,
        guestAccessRevoked: guestAccess.count,
      }

      // ADR-0013: there are no silent account actions. Counts, never content.
      await tx.auditLog.create({
        data: {
          actorId: userId,
          action: 'account.deleted',
          subjectType: 'user',
          subjectId: userId,
          ip: ip ?? null,
          metadata: destroyed,
        },
      })

      return { deletedAt: now.toISOString(), destroyed }
    })
  }

  /**
   * The account's own data, as the service holds it.
   *
   * Assembled from projections rather than by dumping rows, because the shape is the contract a
   * client renders and a row dump would leak whatever column is added next.
   */
  async exportAccount(userId: string): Promise<AccountExport> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        displayName: true,
        username: true,
        language: true,
        timezone: true,
        createdAt: true,
        deletedAt: true,
        phone: true,
      },
    })

    if (!user) throw Errors.notFound('That account')

    const [privacySettings, devices, sessions, contacts, memberships, activity] = await Promise.all([
      this.prisma.userPrivacySettings.findUnique({ where: { userId } }),
      this.prisma.device.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          platform: true,
          model: true,
          osVersion: true,
          appVersion: true,
          pushToken: true,
          createdAt: true,
        },
      }),
      this.prisma.session.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
        select: { id: true, createdAt: true, lastActiveAt: true, expiresAt: true, revokedAt: true },
      }),
      this.prisma.contact.findMany({
        where: { ownerId: userId },
        orderBy: { syncedAt: 'asc' },
        select: { phoneHash: true, localName: true, matchedUserId: true, syncedAt: true },
      }),
      this.prisma.conversationMember.findMany({
        where: { userId },
        orderBy: { joinedAt: 'asc' },
        select: {
          joinedAt: true,
          leftAt: true,
          pinnedAt: true,
          archivedAt: true,
          mutedUntil: true,
          conversation: { select: { id: true, type: true, scope: true, privacyMode: true } },
        },
      }),
      // Metadata about what was sent, never what was said. This survives any protocol decision.
      this.prisma.message.groupBy({
        by: ['conversationId'],
        where: { senderId: userId },
        _count: { _all: true },
        _min: { createdAt: true },
        _max: { createdAt: true },
      }),
    ])

    await this.prisma.auditLog.create({
      data: {
        actorId: userId,
        action: 'account.exported',
        subjectType: 'user',
        subjectId: userId,
        metadata: { conversations: memberships.length, contacts: contacts.length },
      },
    })

    return {
      exportedAt: new Date().toISOString(),
      subject: {
        id: user.id,
        displayName: user.displayName,
        username: user.username,
        // Decrypted for the account's own owner, at this boundary only — the same rule
        // `GET /users/me` already follows.
        phoneE164: user.phone ? this.phones.fromUserPhoneFields(user.phone) : '',
        language: user.language,
        timezone: user.timezone,
        createdAt: user.createdAt.toISOString(),
        deletedAt: user.deletedAt?.toISOString() ?? null,
      },
      privacySettings: privacySettings
        ? {
            lastSeenVisibility: privacySettings.lastSeenVisibility,
            photoVisibility: privacySettings.photoVisibility,
            readReceiptsEnabled: privacySettings.readReceiptsEnabled,
            discoverableByContacts: privacySettings.discoverableByContacts,
          }
        : null,
      devices: devices.map((device) => ({
        id: device.id,
        platform: device.platform,
        model: device.model,
        osVersion: device.osVersion,
        appVersion: device.appVersion,
        hasPushToken: device.pushToken !== null,
        createdAt: device.createdAt.toISOString(),
      })),
      sessions: sessions.map((session) => ({
        id: session.id,
        createdAt: session.createdAt.toISOString(),
        lastActiveAt: session.lastActiveAt.toISOString(),
        expiresAt: session.expiresAt.toISOString(),
        revokedAt: session.revokedAt?.toISOString() ?? null,
      })),
      contacts: contacts.map((contact) => ({
        phoneHash: contact.phoneHash,
        localName: contact.localName,
        matchedUserId: contact.matchedUserId,
        syncedAt: contact.syncedAt.toISOString(),
      })),
      conversations: memberships.map((membership) => ({
        id: membership.conversation.id,
        type: membership.conversation.type,
        scope: membership.conversation.scope,
        privacyMode: membership.conversation.privacyMode,
        joinedAt: membership.joinedAt.toISOString(),
        leftAt: membership.leftAt?.toISOString() ?? null,
        pinnedAt: membership.pinnedAt?.toISOString() ?? null,
        archivedAt: membership.archivedAt?.toISOString() ?? null,
        mutedUntil: membership.mutedUntil?.toISOString() ?? null,
      })),
      messageActivity: activity.map((row) => ({
        conversationId: row.conversationId,
        sent: row._count._all,
        firstSentAt: row._min.createdAt?.toISOString() ?? null,
        lastSentAt: row._max.createdAt?.toISOString() ?? null,
      })),
      excluded: EXCLUSIONS,
    }
  }
}
