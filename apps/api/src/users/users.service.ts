import { Injectable } from '@nestjs/common'
import type { PrivacySettingsInput, PublicUser, UpdateProfileInput } from '@willow/types'
import { Prisma } from '@willow/database'
import { PrismaService } from '../prisma/prisma.service'
import { Errors } from '../common/errors'
import { toPublicUser } from './user.mapper'
import { permissionsFor } from './visibility'
import { PhoneService } from '../auth/phone.service'

const publicSelect = {
  id: true,
  displayName: true,
  username: true,
  photoUrl: true,
  bio: true,
  lastSeenAt: true,
  isOnline: true,
} as const

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly phones: PhoneService,
  ) {}

  /** The requesting user's own profile — no privacy filtering applies to yourself. */
  async getMe(userId: string): Promise<PublicUser & { phoneE164: string; language: string; timezone: string }> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { ...publicSelect, phone: true, language: true, timezone: true },
    })

    if (!user) throw Errors.notFound('That account')

    // Decrypted only for the account's own owner, and only at this boundary.
    const phoneE164 = user.phone ? this.phones.fromUserPhoneFields(user.phone) : ''

    return {
      ...toPublicUser(user, { canSeeLastSeen: true }),
      phoneE164,
      language: user.language,
      timezone: user.timezone,
    }
  }

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<PublicUser> {
    try {
      const user = await this.prisma.user.update({
        where: { id: userId },
        data: {
          ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
          ...(input.username !== undefined ? { username: input.username } : {}),
          ...(input.bio !== undefined ? { bio: input.bio } : {}),
          ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
          ...(input.language !== undefined ? { language: input.language } : {}),
        },
        select: publicSelect,
      })

      return toPublicUser(user, { canSeeLastSeen: true })
    } catch (error) {
      // P2002 is Prisma's unique-constraint violation. The only unique field reachable here is
      // `username`, so this maps to a clear, actionable message instead of a 500.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw Errors.usernameTaken()
      }
      throw error
    }
  }

  async getPrivacySettings(userId: string) {
    const settings = await this.prisma.userPrivacySettings.upsert({
      where: { userId },
      create: { userId },
      update: {},
    })

    return {
      lastSeenVisibility: settings.lastSeenVisibility,
      photoVisibility: settings.photoVisibility,
      readReceiptsEnabled: settings.readReceiptsEnabled,
      discoverableByContacts: settings.discoverableByContacts,
    }
  }

  async updatePrivacySettings(userId: string, input: PrivacySettingsInput) {
    await this.prisma.userPrivacySettings.upsert({
      where: { userId },
      create: { userId, ...input },
      update: input,
    })

    return this.getPrivacySettings(userId)
  }

  /**
   * Views another user's profile.
   *
   * Visibility is resolved server-side from the subject's settings and the viewer's
   * relationship to them (§46: never trust the client to hide anything).
   */
  async getProfile(viewerId: string, subjectId: string): Promise<PublicUser> {
    const subject = await this.prisma.user.findFirst({
      where: { id: subjectId, deletedAt: null },
      select: { ...publicSelect, privacy: true },
    })

    if (!subject) throw Errors.notFound('That account')

    if (viewerId === subjectId) {
      return toPublicUser(subject, { canSeeLastSeen: true })
    }

    const blocked = await this.prisma.blockedUser.findFirst({
      where: {
        OR: [
          { blockerId: subjectId, blockedId: viewerId },
          { blockerId: viewerId, blockedId: subjectId },
        ],
      },
      select: { id: true },
    })

    if (blocked) throw Errors.notFound('That account')

    const isContact = await this.isContact(subjectId, viewerId)

    return toPublicUser(subject, permissionsFor(subject.privacy, isContact))
  }

  /** Searches active non-blocked users by displayName or username for starting new chats. */
  async searchUsers(viewerId: string, rawQuery: string): Promise<PublicUser[]> {
    const q = rawQuery.trim().replace(/^@/, '')
    if (q.length < 1) return []

    const blocks = await this.prisma.blockedUser.findMany({
      where: {
        OR: [{ blockerId: viewerId }, { blockedId: viewerId }],
      },
      select: { blockerId: true, blockedId: true },
    })
    const excludedIds = new Set<string>([viewerId])
    for (const b of blocks) {
      excludedIds.add(b.blockerId)
      excludedIds.add(b.blockedId)
    }

    const users = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        id: { notIn: Array.from(excludedIds) },
        OR: [
          { displayName: { contains: q, mode: 'insensitive' } },
          { username: { contains: q, mode: 'insensitive' } },
        ],
      },
      orderBy: { displayName: 'asc' },
      take: 20,
      select: { ...publicSelect, privacy: true },
    })

    return users.map((u) => toPublicUser(u, permissionsFor(u.privacy, false)))
  }

  /** True when `subjectId` has `viewerId` saved in their contacts. */
  private async isContact(subjectId: string, viewerId: string): Promise<boolean> {
    const contact = await this.prisma.contact.findFirst({
      where: { ownerId: subjectId, matchedUserId: viewerId },
      select: { id: true },
    })
    return contact !== null
  }
}
