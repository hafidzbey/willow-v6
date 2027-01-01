import { Injectable, Logger } from '@nestjs/common'
import { env } from '@willow/config'
import type { OtpRequestResult } from '@willow/types'
import { PrismaService } from '../prisma/prisma.service'
import { RateLimitService } from './rate-limit.service'
import { createOtpProvider, type OtpProvider } from './otp-provider'
import { generateOpaqueToken, generateOtpCode, safeEqualHex, sha256 } from '../common/crypto'
import { maskPhone } from '../common/phone'
import { Errors } from '../common/errors'

/**
 * OTP issue and verification (§3 authentication).
 *
 * Codes are stored hashed, attempt-counted, and hard-deleted once consumed (§78). The raw code
 * never appears in a log line outside the console development driver.
 */
@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name)
  private readonly provider: OtpProvider

  constructor(
    private readonly prisma: PrismaService,
    private readonly rateLimit: RateLimitService,
  ) {
    this.provider = createOtpProvider(env().OTP_PROVIDER)
  }

  async request(phoneE164: string): Promise<OtpRequestResult> {
    const config = env()

    const limit = await this.rateLimit.consume(
      `otp:${phoneE164}`,
      config.RATE_LIMIT_OTP_PER_HOUR,
      3_600,
    )

    if (!limit.allowed) {
      throw Errors.rateLimited(limit.retryAfterSeconds)
    }

    // Any earlier unconsumed code for this number becomes invalid the moment a new one is
    // issued, so a user who taps "resend" can only ever have one live code.
    await this.prisma.otpCode.deleteMany({
      where: { phoneE164, consumedAt: null },
    })

    const code = generateOtpCode(config.OTP_CODE_LENGTH)
    const token = generateOpaqueToken(24)
    const expiresAt = new Date(Date.now() + config.OTP_TTL_SECONDS * 1_000)

    await this.prisma.otpCode.create({
      data: { token, phoneE164, codeHash: sha256(code), expiresAt },
    })

    let devCode: string | undefined

    try {
      // A leading semicolon is not needed here: this is the first statement in the block, so there
      // is no previous line for automatic semicolon insertion to get wrong.
      ({ devCode } = await this.provider.send(phoneE164, code))
    } catch (error) {      // The row goes, because a code nobody received is not a live code. Leaving it would be worse
      // than useless: it would occupy the "one live code per number" slot, invalidate nothing, and
      // count toward the rate limit that a legitimate retry then has to spend.
      await this.prisma.otpCode.deleteMany({ where: { phoneE164, token } })

      // The provider has already logged what it knows, including Twilio's own error code. This
      // adds which number it was, masked, and answers with an error the client can act on instead
      // of an unhandled exception.
      this.logger.error(
        `OTP delivery failed via ${this.provider.name} for ${maskPhone(phoneE164)}: ${(error as Error).message}`,
      )

      throw Errors.otpDeliveryFailed()
    }

    this.logger.log(`OTP issued for ${maskPhone(phoneE164)} via ${this.provider.name}`)

    return {
      otpToken: token,
      expiresAt: expiresAt.toISOString(),
      ...(devCode === undefined ? {} : { devCode }),
    }
  }

  /**
   * Verifies a code and consumes it. Returns the phone number the token was issued for —
   * the caller never has to trust a client-supplied number at this point.
   */
  async verify(otpToken: string, code: string): Promise<string> {
    const config = env()

    const record = await this.prisma.otpCode.findUnique({
      where: { token: otpToken },
    })

    if (!record || record.consumedAt !== null) throw Errors.otpNotFound()

    if (record.expiresAt.getTime() <= Date.now()) {
      await this.prisma.otpCode.delete({ where: { id: record.id } })
      throw Errors.otpExpired()
    }

    if (record.attempts >= config.OTP_MAX_ATTEMPTS) {
      await this.prisma.otpCode.delete({ where: { id: record.id } })
      throw Errors.otpTooManyAttempts()
    }

    if (!safeEqualHex(record.codeHash, sha256(code))) {
      const updated = await this.prisma.otpCode.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
        select: { attempts: true },
      })

      const attemptsLeft = Math.max(0, config.OTP_MAX_ATTEMPTS - updated.attempts)

      if (attemptsLeft === 0) {
        await this.prisma.otpCode.delete({ where: { id: record.id } })
        throw Errors.otpTooManyAttempts()
      }

      throw Errors.otpIncorrect(attemptsLeft)
    }

    // Correct. The code is single-use, so it is destroyed rather than marked (§78).
    await this.prisma.otpCode.delete({ where: { id: record.id } })

    return record.phoneE164
  }
}
