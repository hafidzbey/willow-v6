import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'

/**
 * Hashing and token generation.
 *
 * Two rules hold across this file:
 *   1. Nothing that authenticates a request is ever stored in its raw form.
 *   2. Every comparison of a secret is constant-time.
 */

/** SHA-256 hex digest. Used for refresh tokens and OTP codes — both high-entropy already. */
export function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

/**
 * Peppered hash of an E.164 phone number (§4).
 *
 * The pepper is a server-side secret, so a leaked contacts table cannot be reversed with a
 * rainbow table of every phone number on earth — which an unpeppered SHA-256 of a 12-digit
 * number absolutely can be.
 */
export function hashPhone(phoneE164: string, pepper: string): string {
  return createHash('sha256').update(`${pepper}:${phoneE164}`, 'utf8').digest('hex')
}

/** URL-safe opaque token. 32 bytes = 256 bits of entropy. */
export function generateOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url')
}

/** Numeric OTP code, uniformly distributed and zero-padded. Uses the CSPRNG, not Math.random. */
export function generateOtpCode(length: number): string {
  const max = 10 ** length
  return String(randomInt(0, max)).padStart(length, '0')
}

const HEX = /^[0-9a-f]+$/i

/**
 * Constant-time comparison of two hex digests.
 *
 * Returns false for length mismatches and for malformed input rather than throwing, so callers
 * can treat it as a plain predicate.
 *
 * The explicit hex check is not decoration. `Buffer.from('zz', 'hex')` does not throw — Node
 * silently stops at the first invalid pair and returns an empty buffer, so comparing two
 * different pieces of non-hex garbage would otherwise succeed. Every caller here passes an
 * internally generated digest, so this is unreachable today; it is guarded because the day
 * someone passes user input to it, a permissive comparison is an authentication bypass.
 */
export function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  if (a.length === 0 || a.length % 2 !== 0) return false
  if (!HEX.test(a) || !HEX.test(b)) return false

  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'))
}
