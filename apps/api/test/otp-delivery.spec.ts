import { afterAll, describe, expect, it } from 'vitest'
import { OtpService } from '../src/auth/otp.service'
import type { OtpProvider } from '../src/auth/otp-provider'
import type { RateLimitService } from '../src/auth/rate-limit.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import { prisma, resetDatabase } from './fixtures'

/**
 * What happens when the SMS provider refuses.
 *
 * Found by running the API in production mode against a real database and requesting a code: the
 * provider threw, nothing caught it, and the client received `500 Internal server error`. A 500
 * says the server has a defect; the truth is that a dependency is down and a retry will work. It is
 * also the one answer a person cannot act on.
 *
 * These run against a real database because half of the behaviour is a row: an undelivered code
 * must not stay in the table pretending to be a live one.
 */

const prismaService = prisma as unknown as PrismaService

/** Redis is not needed to answer "was the row cleaned up", and stubbing it keeps this focused. */
const rateLimit = {
  consume: async () => ({ allowed: true, remaining: 5, retryAfterSeconds: 0 }),
} as unknown as RateLimitService

/** Unique per run, so a leftover row from an earlier run cannot make this pass or fail. */
const phone = `+62891${String(Date.now()).slice(-7)}`

function serviceWith(provider: OtpProvider): OtpService {
  const service = new OtpService(prismaService, rateLimit)

  // `provider` is built from the environment inside the constructor, so there is no injection point
  // to use. TypeScript's `private` does not exist at runtime, which makes this the least invasive
  // way to exercise a failing provider without making the constructor's dependencies optional for
  // every caller in production.
  ;(service as unknown as { provider: OtpProvider }).provider = provider

  return service
}

const workingProvider: OtpProvider = {
  name: 'test-delivering',
  send: async () => ({}),
}

const failingProvider: OtpProvider = {
  name: 'test-failing',
  send: async () => {
    throw new Error('OTP delivery failed (HTTP 401, Twilio code 20003)')
  },
}

async function liveCodeCount(): Promise<number> {
  return prisma.otpCode.count({ where: { phoneE164: phone, consumedAt: null } })
}

afterAll(async () => {
  await prisma.otpCode.deleteMany({ where: { phoneE164: phone } })
  await resetDatabase()
  await prisma.$disconnect()
})

describe('OTP delivery', () => {
  it('answers with an actionable error when the provider refuses', async () => {
    const service = serviceWith(failingProvider)

    await expect(service.request(phone)).rejects.toMatchObject({
      code: 'OTP_DELIVERY_FAILED',
      status: 503,
    })
  })

  it('does not leave the undelivered code behind', async () => {
    const service = serviceWith(failingProvider)

    await service.request(phone).catch(() => undefined)

    // A code nobody received is not a live code. Left in place it would hold the "one live code per
    // number" slot, invalidate nothing, and still count toward the rate limit a real retry spends.
    expect(await liveCodeCount()).toBe(0)
  })

  it('issues normally once the provider works, and returns no code', async () => {
    const service = serviceWith(workingProvider)

    const result = await service.request(phone)

    expect(result.otpToken).toBeTruthy()
    // `devCode` is how a development driver avoids needing a handset. A production driver must not
    // produce one, and the API passes it straight through to the response when it exists.
    expect(result.devCode).toBeUndefined()
    expect(await liveCodeCount()).toBe(1)
  })

  it('keeps one live code per number when a new one is requested', async () => {
    const service = serviceWith(workingProvider)

    await service.request(phone)
    await service.request(phone)

    expect(await liveCodeCount()).toBe(1)
  })
})
