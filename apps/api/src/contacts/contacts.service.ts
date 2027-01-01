import { Injectable, Logger } from '@nestjs/common'
import { env } from '@willow/config'
import type { ContactMatch, ContactSyncInput } from '@willow/types'
import { PrismaService } from '../prisma/prisma.service'
import { toPublicUser } from '../users/user.mapper'
import { permissionsFor } from '../users/visibility'
import { Errors } from '../common/errors'
import { RateLimitService } from '../auth/rate-limit.service'

/**
 * The fields discovery answers with, including the settings that decide whether the viewer may see
 * them. Both discovery paths select this, so neither can forget a privacy field.
 */
const discoveredUserSelect = {
  id: true,
  displayName: true,
  username: true,
  photoUrl: true,
  bio: true,
  lastSeenAt: true,
  isOnline: true,
  privacy: { select: { lastSeenVisibility: true, photoVisibility: true } },
} as const

/**
 * Who discovery may return to `viewerId` at all, as a filter on the subject.
 *
 * A block is two-way and absolute, and it is the same rule the profile route answers a 404 under:
 * if either side placed it, neither side is discoverable to the other. Without this the block
 * covered reading a profile and writing in a chat, but not the address-book path that hands out
 * the person in the first place.
 */
const discoverableTo = (viewerId: string) => ({
  deletedAt: null,
  id: { not: viewerId },
  // A user who has turned discovery off is returned to nobody (§6.1 P0).
  privacy: { is: { discoverableByContacts: true } },
  blocksMade: { none: { blockedId: viewerId } },
  blocksReceived: { none: { blockerId: viewerId } },
})

/**
 * Contact discovery (§6.1 P0, ADR-0005).
 *
 * The client normalises to E.164 locally, computes an HMAC digest, and uploads digests only.
 * The server never receives, and therefore never stores, an address book.
 *
 * Two gates precede any matching: an active consent record for the current policy version, and
 * the subject's own discoverability setting. Neither is evaluated on the client.
 *
 * The upload itself is metered (ADR-0005: limit matching by account, device and IP). Consent
 * answers "may you look"; the limit answers "how much may you look", and without it one account
 * can probe the whole hash space and learn which numbers are registered.
 */
@Injectable()
export class ContactsService {
  private readonly logger = new Logger(ContactsService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly rateLimit: RateLimitService,
  ) {}

  /** The consent policy text currently in force. Changing it re-prompts every user (§6.3). */
  private get policyVersion(): string {
    return env().CONSENT_POLICY_VERSION
  }

  async grantConsent(userId: string): Promise<{ policyVersion: string; grantedAt: string }> {
    const consent = await this.prisma.contactMatchConsent.create({
      data: { userId, scope: 'CONTACT_DISCOVERY', policyVersion: this.policyVersion },
      select: { policyVersion: true, grantedAt: true },
    })

    await this.prisma.auditLog.create({
      data: {
        actorId: userId,
        action: 'contacts.consent.granted',
        subjectType: 'user',
        subjectId: userId,
        metadata: { policyVersion: consent.policyVersion },
      },
    })

    return {
      policyVersion: consent.policyVersion,
      grantedAt: consent.grantedAt.toISOString(),
    }
  }

  /**
   * Revokes discovery and deletes the uploaded match data.
   *
   * §6.1 acceptance criteria require both: revoking is not merely a flag, it removes what was
   * uploaded. The returned count is what the test asserts against.
   */
  async revokeConsent(userId: string): Promise<{ deletedContacts: number }> {
    const now = new Date()

    const [, deleted] = await this.prisma.$transaction([
      this.prisma.contactMatchConsent.updateMany({
        where: { userId, scope: 'CONTACT_DISCOVERY', revokedAt: null },
        data: { revokedAt: now },
      }),
      this.prisma.contact.deleteMany({ where: { ownerId: userId } }),
    ])

    await this.prisma.auditLog.create({
      data: {
        actorId: userId,
        action: 'contacts.consent.revoked',
        subjectType: 'user',
        subjectId: userId,
        metadata: { deletedContacts: deleted.count },
      },
    })

    this.logger.log(`Discovery revoked for ${userId}; ${deleted.count} contact rows deleted`)

    return { deletedContacts: deleted.count }
  }

  async hasActiveConsent(userId: string): Promise<boolean> {
    const consent = await this.prisma.contactMatchConsent.findFirst({
      where: {
        userId,
        scope: 'CONTACT_DISCOVERY',
        revokedAt: null,
        // Consent is bound to the policy text it was given under. New text, new prompt.
        policyVersion: this.policyVersion,
      },
      select: { id: true },
    })
    return consent !== null
  }

  /**
   * One dimension of the matching limit: a one-hour window, and a refusal that says how long to
   * wait. Which dimension ran out is not echoed to the client — the wait is what a client can act
   * on, and naming the dimension would tell a prober which of its budgets is not yet spent.
   */
  private async meter(key: string, limit: number): Promise<void> {
    const result = await this.rateLimit.consume(key, limit, 3_600)

    if (!result.allowed) {
      throw Errors.rateLimited(result.retryAfterSeconds)
    }
  }

  /**
   * Normalises an Express `req.ip` value into a stable rate-limit bucket key: trims whitespace,
   * lowercases IPv6 hex digits, and strips the IPv4-mapped IPv6 prefix (`::ffff:`) so dual-stack
   * sockets cannot split one IPv4 caller across two buckets.
   */
  private normalizeClientIp(raw?: string): string | undefined {
    if (!raw) return undefined
    const trimmed = raw.trim().toLowerCase()
    if (!trimmed) return undefined
    return trimmed.startsWith('::ffff:') ? trimmed.slice('::ffff:'.length) : trimmed
  }

  /**
   * Replaces the caller's contact set with the uploaded batch and returns the matches.
   *
   * A full replace rather than a merge, because a contact deleted on the phone must disappear
   * here too; a merge would make the server's copy grow forever.
   */
  async match(
    userId: string,
    input: ContactSyncInput,
    installationId: string,
    clientIp?: string,
  ): Promise<ContactMatch[]> {
    if (!(await this.hasActiveConsent(userId))) {
      throw Errors.consentRequired()
    }

    // Metered after consent, not before: the thing being limited is looking, and a caller who
    // cannot look yet gets the honest CONSENT_REQUIRED rather than a limit they never used.
    //
    // All three dimensions ADR-0005 names are enforced here — account, device, and client IP
    // (DEC-011 / #57). They are additive rather than alternatives: signing in again escapes the
    // account budget, reinstalling escapes the device budget, and the IP bucket bounds both
    // across every account and installation sharing a client address (resolved via `TRUST_PROXY_HOPS`).
    // A request refused by an earlier dimension never reaches later ones, so a refusal is never
    // cheaper than an accepted call.
    //
    // The account key keeps its original shape: renaming it would start a second counter beside
    // the live one, quietly doubling the account budget for the first hour after a deploy.
    await this.meter(`discovery:${userId}`, env().RATE_LIMIT_DISCOVERY_PER_HOUR)
    await this.meter(
      `discovery:device:${installationId}`,
      env().RATE_LIMIT_DISCOVERY_PER_DEVICE_PER_HOUR,
    )

    const normalizedIp = this.normalizeClientIp(clientIp)
    if (normalizedIp) {
      await this.meter(`discovery:ip:${normalizedIp}`, env().RATE_LIMIT_DISCOVERY_PER_IP_PER_HOUR)
    }

    const hashes = [...new Set(input.contacts.map((c) => c.phoneHash))]

    const registered = await this.prisma.userPhone.findMany({
      where: {
        lookupHash: { in: hashes },
        user: discoverableTo(userId),
      },
      select: {
        lookupHash: true,
        user: { select: discoveredUserSelect },
      },
    })

    const localNameByHash = new Map(
      input.contacts.map((c) => [c.phoneHash, c.localName ?? null]),
    )
    const matchedByHash = new Map(registered.map((row) => [row.lookupHash, row.user]))
    const savedBySubject = await this.savedBy(userId, registered.map((row) => row.user.id))

    await this.prisma.$transaction([
      this.prisma.contact.deleteMany({
        where: { ownerId: userId, phoneHash: { notIn: hashes } },
      }),
      ...[...localNameByHash].map(([phoneHash, localName]) =>
        this.prisma.contact.upsert({
          where: { ownerId_phoneHash: { ownerId: userId, phoneHash } },
          create: {
            ownerId: userId,
            phoneHash,
            localName,
            matchedUserId: matchedByHash.get(phoneHash)?.id ?? null,
          },
          update: {
            localName,
            matchedUserId: matchedByHash.get(phoneHash)?.id ?? null,
            syncedAt: new Date(),
          },
        }),
      ),
    ])

    // Counts only — never the digests themselves, and never a number (§13.3).
    this.logger.log(
      `Contact match for ${userId}: ${hashes.length} uploaded, ${registered.length} matched`,
    )

    return registered.map((row) => ({
      phoneHash: row.lookupHash,
      localName: localNameByHash.get(row.lookupHash) ?? null,
      user: toPublicUser(row.user, permissionsFor(row.user.privacy, savedBySubject.has(row.user.id))),
    }))
  }

  /**
   * The caller's contacts who are on Willow, ready to message.
   *
   * The subject's own settings decide who is listed, exactly as they decide who is matched: this
   * reads rows written by an earlier upload, so a filter that only ran on upload would keep
   * returning somebody who has since turned discovery off, or since blocked the caller.
   */
  async listMatched(userId: string): Promise<ContactMatch[]> {
    const contacts = await this.prisma.contact.findMany({
      where: {
        ownerId: userId,
        matchedUserId: { not: null },
        matchedUser: { is: discoverableTo(userId) },
      },
      select: {
        phoneHash: true,
        localName: true,
        matchedUser: { select: discoveredUserSelect },
      },
      orderBy: { localName: 'asc' },
    })

    const savedBySubject = await this.savedBy(
      userId,
      contacts.map((contact) => contact.matchedUser?.id).filter((id): id is string => id !== undefined),
    )

    return contacts.flatMap((contact) => {
      const user = contact.matchedUser
      if (!user) return []
      return [
        {
          phoneHash: contact.phoneHash,
          localName: contact.localName,
          user: toPublicUser(user, permissionsFor(user.privacy, savedBySubject.has(user.id))),
        },
      ]
    })
  }

  /**
   * Which of `subjectIds` have `viewerId` saved in their address book.
   *
   * The same row the profile route reads one at a time as `isContact`: privacy set to CONTACTS
   * means the people who already have your number, which is the viewer's relationship to the
   * subject, not the other way round.
   */
  private async savedBy(viewerId: string, subjectIds: string[]): Promise<Set<string>> {
    if (subjectIds.length === 0) return new Set()

    const rows = await this.prisma.contact.findMany({
      where: { ownerId: { in: subjectIds }, matchedUserId: viewerId },
      select: { ownerId: true },
    })

    return new Set(rows.map((row) => row.ownerId))
  }

  /**
   * The id comes from the caller, and `blocked_users.blocked_id` is a foreign key, so the row it
   * names has to exist before the insert. Without this the constraint answered first and the
   * caller was told `Internal server error` — a crash where the honest answer is that there is no
   * such person. A soft-deleted account is not a person to block either.
   *
   * The refusals are deliberately the same 404 the personal-conversation path already gives for a
   * blocked person: a caller must not be able to tell "no such account" from "that account has
   * blocked you" by watching which one comes back.
   */
  async block(blockerId: string, blockedId: string): Promise<void> {
    if (blockedId === blockerId) throw Errors.cannotBlockYourself()

    const person = await this.prisma.user.findFirst({
      where: { id: blockedId, deletedAt: null },
      select: { id: true },
    })

    if (!person) throw Errors.notFound('That person')

    await this.prisma.blockedUser.upsert({
      where: { blockerId_blockedId: { blockerId, blockedId } },
      create: { blockerId, blockedId },
      update: {},
    })
  }

  async unblock(blockerId: string, blockedId: string): Promise<void> {
    await this.prisma.blockedUser.deleteMany({ where: { blockerId, blockedId } })
  }
}
