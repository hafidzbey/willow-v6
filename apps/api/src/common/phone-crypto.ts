import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

/**
 * Phone number protection (ADR-0005).
 *
 * Two independent primitives with two independent keys:
 *
 *   - `lookupHash` — HMAC-SHA256, used for matching. Deterministic, so it can be indexed.
 *   - `encryptPhone` — AES-256-GCM, used for storage. Non-deterministic, so it cannot be
 *     matched, which is the point: the ciphertext is never searched.
 *
 * Requirement 5 of the amendment is the reason `DOMAIN` exists. Without domain separation, a
 * digest produced for contact discovery would also be a valid digest anywhere else the same key
 * is used. Prefixing the message with a fixed, versioned domain string confines a key to one
 * purpose.
 */

/** Requirement 5: domain separation. Versioned, so the domain itself can be rotated. */
const DOMAIN = 'willow:contact-discovery:v1'

export interface LookupKey {
  key: string
  version: number
}

export interface EncryptionKey {
  /** Base64-encoded 32 bytes. */
  key: string
  version: number
}

export interface EncryptedPhone {
  ciphertext: string
  iv: string
  authTag: string
  keyVersion: number
}

/**
 * Requirement 1: the input must already be normalised to E.164.
 *
 * This is asserted rather than assumed. A digest computed over `0812-3456-7890` and one computed
 * over `+6281234567890` are different values for the same person, and the resulting bug — a
 * contact who silently never matches — is close to undiagnosable in production.
 */
const E164 = /^\+[1-9]\d{7,14}$/

export function assertE164(phone: string): void {
  if (!E164.test(phone)) {
    throw new Error(
      'Phone number must already be normalised to E.164 before hashing or encryption (ADR-0005 requirement 1)',
    )
  }
}

/**
 * Requirement 4 and 5: HMAC-SHA256 over the domain-separated E.164 number, returned with the
 * key version that produced it so rotation never needs a flag day.
 */
export function lookupHash(phoneE164: string, key: LookupKey): { hash: string; version: number } {
  assertE164(phoneE164)

  const hash = createHmac('sha256', key.key).update(`${DOMAIN}:${phoneE164}`, 'utf8').digest('hex')

  return { hash, version: key.version }
}

/** Constant-time comparison of two lookup digests. */
export function lookupHashEquals(a: string, b: string): boolean {
  if (a.length !== b.length || a.length !== 64) return false
  if (!/^[0-9a-f]+$/i.test(a) || !/^[0-9a-f]+$/i.test(b)) return false
  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'))
}

function keyBytes(key: EncryptionKey): Buffer {
  const bytes = Buffer.from(key.key, 'base64')
  if (bytes.length !== 32) {
    throw new Error('PHONE_ENCRYPTION_KEY must decode to exactly 32 bytes for AES-256-GCM')
  }
  return bytes
}

/**
 * AES-256-GCM. A fresh 12-byte IV per record, and the authentication tag stored alongside —
 * GCM needs both to decrypt, and without the tag the ciphertext is malleable.
 */
export function encryptPhone(phoneE164: string, key: EncryptionKey): EncryptedPhone {
  assertE164(phoneE164)

  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keyBytes(key), iv)

  const ciphertext = Buffer.concat([cipher.update(phoneE164, 'utf8'), cipher.final()])

  return {
    ciphertext: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
    keyVersion: key.version,
  }
}

export function decryptPhone(record: EncryptedPhone, key: EncryptionKey): string {
  if (record.keyVersion !== key.version) {
    throw new Error(
      `Cannot decrypt: record was written with key version ${record.keyVersion}, ` +
        `current key is version ${key.version}. Supply the historical key to rotate.`,
    )
  }

  const decipher = createDecipheriv('aes-256-gcm', keyBytes(key), Buffer.from(record.iv, 'base64'))
  decipher.setAuthTag(Buffer.from(record.authTag, 'base64'))

  return Buffer.concat([
    decipher.update(Buffer.from(record.ciphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8')
}
