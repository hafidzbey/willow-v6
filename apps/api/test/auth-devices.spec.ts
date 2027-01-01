import { afterAll, describe, expect, it } from 'vitest'
import { JwtService } from '@nestjs/jwt'
import { env } from '@willow/config'
import { AuthService } from '../src/auth/auth.service'
import { TokenService } from '../src/auth/token.service'
import type { OtpService } from '../src/auth/otp.service'
import type { PhoneService } from '../src/auth/phone.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import { createUser, prisma, resetDatabase } from './fixtures'

/**
 * §6.1 P0 — signing out a device, as opposed to signing out one session.
 *
 * Reproduced over HTTP before any of this existed: two sign-ins on one installation (the app was
 * killed without signing out, then signed in again) leave two live sessions. `DELETE
 * /auth/sessions/{id}` revokes the session it names, so the phone stayed signed in, and
 * `GET /auth/sessions` returned two rows that were indistinguishable — `platform`, `model` and
 * `appVersion` were all the same, and `null` for a web handset. A person who lost a phone could
 * neither recognise the device nor reliably end it.
 *
 * These assertions are about rows: which sessions a device revocation reaches, and which it must
 * not. That the tokens themselves stop working is a different claim, and it is asserted over the
 * wire in `test/e2e/session-revocation.e2e.mjs`, where a real server, a real gateway and real
 * tokens are involved.
 */
describe('§6.1 P0 — a device revocation reaches every session that installation holds', () => {
  const prismaService = prisma as unknown as PrismaService

  const tokenService = new TokenService(
    prismaService,
    new JwtService({
      secret: env().JWT_SECRET,
      signOptions: { issuer: 'willow', audience: 'willow-app' },
      verifyOptions: { issuer: 'willow', audience: 'willow-app' },
    }),
  )

  // `revokeDevice` and `listSessions` touch neither the OTP flow nor phone normalisation; a spec
  // that needed Redis and a phone parser to prove this would be proving something else.
  const auth = new AuthService(
    prismaService,
    {} as OtpService,
    tokenService,
    {} as PhoneService,
  )

  /** A live session for `userId` on an installation, the way a sign-in leaves one. */
  async function openSession(userId: string, installationId: string, expiresInMs = 86_400_000) {
    const device = await prisma.device.upsert({
      where: { userId_installationId: { userId, installationId } },
      create: { userId, installationId, platform: 'web' },
      update: {},
      select: { id: true },
    })

    const session = await prisma.session.create({
      data: {
        userId,
        deviceId: device.id,
        refreshTokenHash: crypto.randomUUID().replace(/-/g, '').padEnd(64, '0'),
        expiresAt: new Date(Date.now() + expiresInMs),
      },
      select: { id: true },
    })

    return { deviceId: device.id, sessionId: session.id }
  }

  const revokedAtOf = async (sessionId: string) =>
    (await prisma.session.findUnique({ where: { id: sessionId }, select: { revokedAt: true } }))
      ?.revokedAt ?? null

  afterAll(async () => {
    await resetDatabase()
    await prisma.$disconnect()
  })

  it('ends both sessions of the device, and leaves the same person\'s other device signed in', async () => {
    const userId = await createUser('DeviceRevoker')
    const phone = await openSession(userId, crypto.randomUUID())
    const second = await openSession(userId, await installationOf(phone.deviceId))
    const tablet = await openSession(userId, crypto.randomUUID())

    await auth.revokeDevice(userId, phone.deviceId)

    expect(await revokedAtOf(phone.sessionId)).not.toBeNull()
    expect(await revokedAtOf(second.sessionId)).not.toBeNull()
    expect(await revokedAtOf(tablet.sessionId)).toBeNull()
  })

  it('leaves a session of that device that ended on its own alone', async () => {
    const userId = await createUser('DeviceExpiry')
    const device = await openSession(userId, crypto.randomUUID())
    const expired = await openSession(userId, await installationOf(device.deviceId), -1000)

    await auth.revokeDevice(userId, device.deviceId)

    // Revocation is not expiry. An already-expired row was never a way back in, and stamping it
    // revoked would report a session as ended by this action that this action never ended.
    expect(await revokedAtOf(device.sessionId)).not.toBeNull()
    expect(await revokedAtOf(expired.sessionId)).toBeNull()
  })

  it('records the count in the audit log, so the number is not a guess afterwards', async () => {
    const userId = await createUser('DeviceAuditor')
    const device = await openSession(userId, crypto.randomUUID())
    await openSession(userId, await installationOf(device.deviceId))

    await auth.revokeDevice(userId, device.deviceId)

    // The count is only worth recording if it is the count of what happened.
    expect(await revokedAtOf(device.sessionId)).not.toBeNull()

    const entry = await prisma.auditLog.findFirst({
      where: { actorId: userId, action: 'auth.device.revoked' },
      select: { subjectId: true, metadata: true },
    })

    expect(entry?.subjectId).toBe(device.deviceId)
    expect(entry?.metadata).toEqual({ sessionsRevoked: 2 })
  })

  it('refuses a device that belongs to someone else, and revokes nothing on the way', async () => {
    const owner = await createUser('DeviceOwner')
    const stranger = await createUser('DeviceStranger')
    const mine = await openSession(stranger, crypto.randomUUID())
    const theirs = await openSession(owner, crypto.randomUUID())

    await expect(auth.revokeDevice(stranger, theirs.deviceId)).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' })

    // The refusal must come before the revocation, not after it.
    expect(await revokedAtOf(theirs.sessionId)).toBeNull()

    // And a device id that does not exist is the same refusal, not a crash.
    await expect(auth.revokeDevice(stranger, crypto.randomUUID())).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' })
    expect(await revokedAtOf(mine.sessionId)).toBeNull()
  })

  it('groups the session list by installation, which is what makes a device recognisable', async () => {
    const userId = await createUser('DeviceLister')
    const device = await openSession(userId, crypto.randomUUID())
    await openSession(userId, await installationOf(device.deviceId))
    const other = await openSession(userId, crypto.randomUUID())

    const sessions = await auth.listSessions(userId, device.sessionId)

    expect(sessions).toHaveLength(3)
    const grouped = new Set(sessions.map((s) => s.deviceId))
    expect(grouped.size).toBe(2)
    expect(sessions.filter((s) => s.deviceId === device.deviceId)).toHaveLength(2)
    expect(sessions.filter((s) => s.deviceId === other.deviceId)).toHaveLength(1)
  })
})

/** The installation string behind a device row — a second session is opened on the same install. */
async function installationOf(deviceId: string): Promise<string> {
  const device = await prisma.device.findUniqueOrThrow({
    where: { id: deviceId },
    select: { installationId: true },
  })
  return device.installationId
}
