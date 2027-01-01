import { Injectable, Logger } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import { env } from '@willow/config'
import type {
  AuthResult,
  AuthTokens,
  DeviceInfoInput,
  OtpRequestResult,
  PublicUser,
  SessionSummary,
} from '@willow/types'
import { PrismaService } from '../prisma/prisma.service'
import { OtpService } from './otp.service'
import { TokenService } from './token.service'
import { generateOpaqueToken, sha256 } from '../common/crypto'
import { PhoneService } from './phone.service'
import { DEFAULT_COUNTRY, normalisePhone } from '../common/phone'
import type { CountryCode } from 'libphonenumber-js'
import { addDuration } from '../common/duration'
import { Errors } from '../common/errors'
import { toPublicUser, type UserForPublicView } from '../users/user.mapper'

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly tokens: TokenService,
    private readonly phones: PhoneService,
  ) {}

  async requestOtp(phone: string, country?: string): Promise<OtpRequestResult> {
    // The normaliser returns a specific reason — too short, wrong country prefix, a stray 0
    // after the country code. Passing that through means the user is told what to fix rather
    // than being handed a generic rejection.
    const result = normalisePhone(phone, (country as CountryCode | undefined) ?? DEFAULT_COUNTRY)

    if (!result.ok) throw Errors.invalidPhone(result.error.code, result.error.message)

    return this.otp.request(result.value.e164)
  }

  /**
   * Verifies the code, then finds or creates the account and opens a session for this device.
   *
   * Registration and sign-in are the same operation by design (§3): there is no password, so
   * proving control of the number *is* the account. A first-time number gets an account; a
   * returning number gets its existing one.
   */
  async verifyOtp(
    otpToken: string,
    code: string,
    device: DeviceInfoInput,
    context: { ip?: string; userAgent?: string },
  ): Promise<AuthResult> {
    const phoneE164 = await this.otp.verify(otpToken, code)

    // The number is never searched directly — only its HMAC digest is (ADR-0005).
    const { hash: phoneLookupHash } = this.phones.hash(phoneE164)

    const existingPhone = await this.prisma.userPhone.findUnique({
      where: { lookupHash: phoneLookupHash },
      select: { user: { select: publicUserSelect } },
    })

    const existing = existingPhone?.user ?? null

    const isNewUser = existing === null

    const user =
      existing ??
      (await this.prisma.user.create({
        data: {
          // A placeholder the user replaces during profile setup. Deliberately not a fake
          // name — the client routes new users straight to the "what should people call you"
          // screen, and an empty string would violate the column's own contract.
          displayName: 'New member',
          privacy: { create: {} },
          phone: {
            create: {
              ...this.phones.toUserPhoneFields(phoneE164),
              verificationState: 'VERIFIED',
              verifiedAt: new Date(),
            },
          },
        },
        select: publicUserSelect,
      }))

    if (isNewUser) {
      this.logger.log(`New account created (${user.id})`)
    }

    const tokens = await this.openSession(user.id, device, context)

    // Any contact rows that were waiting for this number now resolve to a real account,
    // so an existing user's address book surfaces them immediately (§4 step 8).
    if (isNewUser) {
      await this.linkPendingContacts(user.id, phoneLookupHash)
    }

    return { ...tokens, user: toPublicUser(user, { canSeeLastSeen: true }), isNewUser }
  }

  /** Registers (or refreshes) the device row and opens a session bound to it. */
  private async openSession(
    userId: string,
    device: DeviceInfoInput,
    context: { ip?: string; userAgent?: string },
  ): Promise<AuthTokens> {
    const deviceRow = await this.prisma.device.upsert({
      where: {
        userId_installationId: { userId, installationId: device.installationId },
      },
      create: {
        userId,
        installationId: device.installationId,
        platform: device.platform,
        model: device.model ?? null,
        osVersion: device.osVersion ?? null,
        appVersion: device.appVersion ?? null,
        pushToken: device.pushToken ?? null,
      },
      update: {
        platform: device.platform,
        model: device.model ?? null,
        osVersion: device.osVersion ?? null,
        appVersion: device.appVersion ?? null,
        // Only overwrite a stored push token when the client actually supplied one —
        // a sign-in before the push permission prompt must not erase a working token.
        ...(device.pushToken ? { pushToken: device.pushToken } : {}),
        lastActiveAt: new Date(),
      },
      select: { id: true },
    })

    const session = await this.prisma.session.create({
      data: {
        userId,
        deviceId: deviceRow.id,
        // Replaced immediately by issue(); the column is NOT NULL and unique, so it needs a
        // distinct value at insert time.
        refreshTokenHash: sha256(generateOpaqueToken()),
        expiresAt: addDuration(new Date(), env().JWT_REFRESH_TTL),
        ip: context.ip ?? null,
        userAgent: context.userAgent?.slice(0, 400) ?? null,
      },
      select: { id: true },
    })

    await this.prisma.auditLog.create({
      data: {
        actorId: userId,
        action: 'auth.session.opened',
        subjectType: 'session',
        subjectId: session.id,
        ip: context.ip ?? null,
        metadata: { platform: device.platform },
      },
    })

    return this.tokens.issue(userId, session.id)
  }

  /**
   * Resolves contact rows that were stored before this person had an account.
   *
   * Matching is by peppered hash, so this never needs — and never sees — anyone's raw
   * address book (§4 step 6).
   */
  private async linkPendingContacts(userId: string, phoneLookupHash: string): Promise<void> {
    const { count } = await this.prisma.contact.updateMany({
      where: { phoneHash: phoneLookupHash, matchedUserId: null },
      data: { matchedUserId: userId },
    })

    if (count > 0) {
      this.logger.log(`Linked ${count} pending contact row(s) to new account ${userId}`)
    }
  }

  /** Opens a new linked device session for an existing user after explicit QR approval. */
  async openSessionForQr(
    userId: string,
    deviceLabel: string,
    context: { ip?: string; userAgent?: string },
  ): Promise<AuthResult> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: publicUserSelect,
    })
    if (!user) throw Errors.notFound('That account')

    const tokens = await this.openSession(
      user.id,
      {
        installationId: randomUUID(),
        platform: 'web',
        model: deviceLabel.slice(0, 80),
        appVersion: '6.0.0',
      },
      context,
    )

    return { ...tokens, user: toPublicUser(user, { canSeeLastSeen: true }), isNewUser: false }
  }

  async refresh(refreshToken: string): Promise<AuthTokens> {
    const { tokens } = await this.tokens.rotate(refreshToken)
    return tokens
  }

  async logout(refreshToken: string, actorId: string, ip?: string): Promise<void> {
    await this.tokens.revokeByRefreshToken(refreshToken)
    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: 'auth.session.logout',
        subjectType: 'session',
        ip: ip ?? null,
      },
    })
  }

  /**
   * Every live session, newest activity first. `deviceId` is carried so a client can group these
   * into the devices they belong to; a person thinks in devices, and one device can hold several.
   */
  async listSessions(userId: string, currentSessionId: string): Promise<SessionSummary[]> {
    const sessions = await this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastActiveAt: 'desc' },
      select: {
        id: true,
        deviceId: true,
        lastActiveAt: true,
        createdAt: true,
        device: { select: { platform: true, model: true, appVersion: true } },
      },
    })

    return sessions.map((session) => ({
      id: session.id,
      deviceId: session.deviceId,
      platform: session.device.platform,
      model: session.device.model,
      appVersion: session.device.appVersion,
      lastActiveAt: session.lastActiveAt.toISOString(),
      createdAt: session.createdAt.toISOString(),
      isCurrent: session.id === currentSessionId,
    }))
  }

  /** Remote logout. A user may only revoke their own sessions (§46: never trust the client). */
  async revokeSession(userId: string, sessionId: string): Promise<void> {
    const session = await this.prisma.session.findUnique({
      where: { id: sessionId },
      select: { userId: true },
    })

    if (!session || session.userId !== userId) throw Errors.notFound('That session')

    await this.tokens.revokeChain(sessionId)

    await this.prisma.auditLog.create({
      data: {
        actorId: userId,
        action: 'auth.session.revoked',
        subjectType: 'session',
        subjectId: sessionId,
      },
    })
  }

  /**
   * Remote logout for a whole device: every live session that installation holds (§6.1 P0).
   *
   * A session route is not a device route. Signing in twice on one phone leaves two live sessions —
   * the app was killed and signed in again, or a token pair was rotated — and the sessions route
   * revokes the one it is named after. The other keeps working, which is the opposite of what
   * someone means when they sign out of the phone they lost.
   *
   * The device id is the installation, so `Session.deviceId` groups every session it holds, and
   * rotation preserves it (`TokenService.rotate`): a chain never leaves the device it started on.
   */
  async revokeDevice(userId: string, deviceId: string): Promise<void> {
    const device = await this.prisma.device.findUnique({
      where: { id: deviceId },
      select: { userId: true },
    })

    if (!device || device.userId !== userId) throw Errors.notFound('That device')

    const live = await this.prisma.session.findMany({
      where: { userId, deviceId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true },
    })

    for (const session of live) await this.tokens.revokeChain(session.id)

    await this.prisma.auditLog.create({
      data: {
        actorId: userId,
        action: 'auth.device.revoked',
        subjectType: 'device',
        subjectId: deviceId,
        metadata: { sessionsRevoked: live.length },
      },
    })
  }
}

export const publicUserSelect = {
  id: true,
  displayName: true,
  username: true,
  photoUrl: true,
  bio: true,
  lastSeenAt: true,
  isOnline: true,
} satisfies Record<keyof UserForPublicView, true>

export type { PublicUser }
