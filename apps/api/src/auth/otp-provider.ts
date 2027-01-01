import { Logger } from '@nestjs/common'
import { env } from '@willow/config'
import { maskPhone } from '../common/phone'

/**
 * OTP delivery abstraction.
 *
 * Applies §42's provider-abstraction principle to OTP: swapping Twilio for another SMS vendor
 * is a new driver and a config change, not a rewrite of the auth flow.
 */
export interface OtpProvider {
  readonly name: string
  /**
   * Delivers a code. Resolves to the code when the provider is a development driver that
   * cannot actually reach a phone, so local development doesn't need a real handset.
   */
  send(phoneE164: string, code: string): Promise<{ devCode?: string }>
}

/**
 * Local development driver. Prints the code to the server log and returns it to the caller.
 *
 * Two hard guards keep it out of production, and both are tested:
 *
 *   1. `packages/config` refuses to boot when `OTP_PROVIDER=console` and `NODE_ENV=production`.
 *      The process exits at startup rather than serving a single request.
 *   2. `createOtpProvider` refuses to construct it under `NODE_ENV=production` regardless of
 *      configuration, so no code path can reach it even by mistake.
 *
 * This is a driver behind the `OtpProvider` interface, not a bypass. There is no universal
 * password and no hidden code — the real verification flow runs, and only the delivery channel
 * is local.
 */
export class LocalDevelopmentOtpProvider implements OtpProvider {
  readonly name = 'local-development'
  private readonly logger = new Logger(LocalDevelopmentOtpProvider.name)

  async send(phoneE164: string, code: string): Promise<{ devCode?: string }> {
    this.logger.warn(`[dev] OTP for ${maskPhone(phoneE164)} is ${code}`)
    return { devCode: code }
  }
}

/**
 * Twilio driver.
 *
 * Implemented against the Messages API with `fetch`, so no SDK and no new dependency. Until this
 * existed, `OTP_PROVIDER=twilio` passed environment validation and then threw on the first
 * sign-in attempt: production could be deployed, would answer `/health` with `ok`, and no user
 * could log in. Environment validation still refuses to boot without the three credentials, so a
 * misconfiguration surfaces at startup rather than at someone's first attempt.
 *
 * Two things it must never do:
 *
 *   1. **Return a code.** `LocalDevelopmentOtpProvider` returns one so a developer without a
 *      handset can sign in; production returning one would make the OTP decorative.
 *   2. **Put the code in an error.** A rejected send is logged and thrown, and a thrown message
 *      travels to the client — so the code stays out of both, and so does Twilio's response body,
 *      which echoes the recipient's number.
 */
export interface TwilioCredentials {
  accountSid: string
  authToken: string
  from: string
}

export class TwilioOtpProvider implements OtpProvider {
  readonly name = 'twilio'
  private readonly logger = new Logger(TwilioOtpProvider.name)

  /**
   * Both arguments are injectable, and both have production defaults.
   *
   * `fetch` is injected so a test can assert what would be sent without a network call, and
   * `readCredentials` is a function rather than a value so constructing this driver has no side
   * effects — the existing guard test constructs it with no environment at all.
   */
  constructor(
    private readonly fetcher: typeof fetch = fetch,
    private readonly readCredentials: () => TwilioCredentials = () => {
      const config = env()
      return {
        accountSid: config.OTP_TWILIO_ACCOUNT_SID ?? '',
        authToken: config.OTP_TWILIO_AUTH_TOKEN ?? '',
        from: config.OTP_TWILIO_FROM ?? '',
      }
    },
  ) {}

  async send(phoneE164: string, code: string): Promise<{ devCode?: string }> {
    const { accountSid, authToken, from } = this.readCredentials()

    const missing: string[] = []
    if (accountSid.length === 0) missing.push('OTP_TWILIO_ACCOUNT_SID')
    if (authToken.length === 0) missing.push('OTP_TWILIO_AUTH_TOKEN')
    if (from.length === 0) missing.push('OTP_TWILIO_FROM')

    if (missing.length > 0) {
      // Never reached in a validated deployment: `parseEnv` already refuses to start when these
      // are absent and OTP_PROVIDER=twilio. It is here because a provider is also constructed in
      // tests and in one-off scripts, where that validation has not run.
      throw new Error(`OTP_PROVIDER=twilio is missing ${missing.join(', ')}`)
    }

    const response = await this.fetcher(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          To: phoneE164,
          From: from,
          // Indonesian, matching the rest of the user-facing copy: the one sentence a person
          // reads before deciding whether to trust the code.
          Body: `${code} adalah kode masuk Willow Anda. Jangan bagikan kode ini kepada siapa pun.`,
        }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      },
    )

    if (!response.ok) {
      // Read the body to find Twilio's own error code, which is what an operator looks up. The
      // body itself is logged through the installed redacting logger — it echoes the recipient's
      // number, which §13.3 puts in the forbidden set — and is deliberately absent from the
      // thrown message, which reaches the client.
      const body = await response.text().catch(() => '')
      this.logger.error(`Twilio rejected an OTP send (HTTP ${response.status}): ${body.slice(0, 300)}`)

      const twilioCode = readTwilioErrorCode(body)
      throw new Error(
        `OTP delivery failed (HTTP ${response.status}${twilioCode ? `, Twilio code ${twilioCode}` : ''})`,
      )
    }

    // Twilio answers 201 with the message resource. Swallowed on purpose: the response names the
    // recipient and the body, and nothing here needs either.
    await response.text().catch(() => '')

    // No `devCode` — that field is how a development driver avoids needing a handset, and it is
    // what the API turns into a `devCode` in the response.
    return {}
  }
}

const SEND_TIMEOUT_MS = 10_000

/** Twilio's error payload is JSON with a numeric `code`; anything else is not worth parsing. */
function readTwilioErrorCode(body: string): number | null {
  try {
    const parsed = JSON.parse(body) as { code?: unknown }
    return typeof parsed.code === 'number' ? parsed.code : null
  } catch {
    return null
  }
}

export function createOtpProvider(
  kind: 'console' | 'twilio',
  nodeEnv: string = process.env.NODE_ENV ?? 'development',
): OtpProvider {
  if (kind === 'twilio') return new TwilioOtpProvider()

  // Second guard, independent of environment validation. A misconfigured deployment must not
  // be able to construct a driver that returns verification codes in an API response.
  if (nodeEnv === 'production') {
    throw new Error(
      'LocalDevelopmentOtpProvider must never run in production. Set OTP_PROVIDER to a real provider.',
    )
  }

  return new LocalDevelopmentOtpProvider()
}
