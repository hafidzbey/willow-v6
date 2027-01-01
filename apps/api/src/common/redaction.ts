/**
 * Log redaction (§13.3).
 *
 * "Logging must never include OTP codes, tokens, raw message bodies, raw files, or full phone
 * numbers." Two mechanisms, because one is not enough:
 *
 *   1. **This function**, a last line of defence over everything written to a log. It catches
 *      the classes that are recognisable by shape — tokens, digests, phone numbers, codes.
 *   2. **Not logging them in the first place.** Message bodies and file contents have no shape
 *      to match; nothing can scrub them after the fact. The rule is that they never reach a
 *      logger, and the review that enforces it is a person reading the call site.
 *
 * A scrubber is a safety net, not a licence to log freely.
 */

/** JWT: three base64url segments. Catches access tokens pasted into a message or a header dump. */
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g

/** Opaque refresh tokens and OTP handles — long base64url runs with no word structure. */
const OPAQUE_TOKEN = /\b[A-Za-z0-9_-]{32,}\b/g

/**
 * A UUID is 36 characters of `[A-Za-z0-9-]`, so the opaque-token rule swallows it.
 *
 * That would be a bad trade: identifiers are the whole reason a log is worth keeping, and a
 * line reading "conversation [redacted:token]" tells an operator nothing at all.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** SHA-256 output: contact digests, refresh-token hashes, checksums. */
const HEX_DIGEST = /\b[a-f0-9]{64}\b/gi

/** E.164 phone numbers, anywhere in a string. */
const E164 = /\+[1-9]\d{7,14}\b/g

/**
 * A line that mentions a verification code at all.
 *
 * Matched on the *line*, not on the digits adjacent to the label: real log lines read
 * "OTP for +62… is 424242", where the label and the code are several words apart. Requiring
 * adjacency is how a scrubber passes its own test and leaks in production.
 */
const MENTIONS_CODE = /\b(code|kode|otp|pin)\b/i

/** Standalone 4–8 digit runs, redacted only on a line that mentions a code. */
const BARE_DIGITS = /(?<![\d.-])\d{4,8}(?![\d.-])/g

/** Field names whose values are never safe to print, whatever they contain. */
const FORBIDDEN_KEYS = new Set([
  'password', 'token', 'accessToken', 'refreshToken', 'otpToken', 'code', 'devCode',
  'codeHash', 'refreshTokenHash', 'jwt', 'authorization', 'secret', 'apiKey',
  'phone', 'phoneE164', 'phoneHash', 'lookupHash', 'phoneCiphertext',
  'body', 'messageBody', 'content', 'excerpt', 'extractedText',
  'CONTACT_LOOKUP_KEY', 'PHONE_ENCRYPTION_KEY', 'JWT_SECRET',
])

function maskPhone(e164: string): string {
  if (e164.length <= 7) return '·'.repeat(e164.length)
  return `${e164.slice(0, 3)}${'·'.repeat(e164.length - 7)}${e164.slice(-4)}`
}

/** Scrubs a string. Order matters: the most specific pattern runs first. */
export function redactString(input: string): string {
  let output = input
    .replace(JWT, '[redacted:jwt]')
    .replace(HEX_DIGEST, '[redacted:digest]')
    .replace(E164, (match) => maskPhone(match))

  // Only on a line that is talking about a code, so ordinary counts and sequence numbers
  // elsewhere stay readable.
  if (MENTIONS_CODE.test(output)) {
    output = output.replace(BARE_DIGITS, '[redacted:code]')
  }

  return output.replace(OPAQUE_TOKEN, (match) =>
    UUID.test(match) ? match : '[redacted:token]',
  )
}

/**
 * Scrubs a value of any shape.
 *
 * Forbidden keys are replaced wholesale rather than pattern-matched: a message body has no
 * recognisable shape, so the only safe rule is that the field never prints at all.
 */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[redacted:too-deep]'
  if (typeof value === 'string') return redactString(value)
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) return value
  if (value === undefined) return undefined
  if (value instanceof Date) return value.toISOString()
  if (value instanceof Error) return { name: value.name, message: redactString(value.message) }
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1))

  if (typeof value === 'object') {
    const output: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      output[key] = FORBIDDEN_KEYS.has(key) ? '[redacted]' : redact(item, depth + 1)
    }
    return output
  }

  return '[redacted:unknown]'
}
