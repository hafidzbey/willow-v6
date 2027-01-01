import { describe, expect, it } from 'vitest'
import { createHmac, randomBytes } from 'node:crypto'
import {
  assertE164,
  decryptPhone,
  encryptPhone,
  lookupHash,
  lookupHashEquals,
  type EncryptionKey,
  type LookupKey,
} from '../src/common/phone-crypto'

const keyA: LookupKey = { key: 'a'.repeat(48), version: 1 }
const keyB: LookupKey = { key: 'b'.repeat(48), version: 2 }
const encKey: EncryptionKey = { key: randomBytes(32).toString('base64'), version: 1 }
const encKey2: EncryptionKey = { key: randomBytes(32).toString('base64'), version: 2 }

const PHONE = '+6281100000001'

/** ADR-0005 amendment — one test per binding requirement. */
describe('ADR-0005 requirement 1 — input must already be E.164', () => {
  it('accepts a normalised number', () => {
    expect(() => assertE164(PHONE)).not.toThrow()
  })

  it('rejects a national-format number', () => {
    expect(() => lookupHash('0812-3456-7890', keyA)).toThrow(/E\.164/)
  })

  it('rejects a number with spaces', () => {
    expect(() => lookupHash('+62 811 0000 0001', keyA)).toThrow(/E\.164/)
  })

  it('rejects encryption of an unnormalised number too', () => {
    expect(() => encryptPhone('081234567890', encKey)).toThrow(/E\.164/)
  })
})

describe('ADR-0005 requirement 2 — separate key per environment', () => {
  it('produces a different digest under a different key', () => {
    expect(lookupHash(PHONE, keyA).hash).not.toBe(lookupHash(PHONE, keyB).hash)
  })
})

describe('ADR-0005 requirement 4 — key_version travels with the digest', () => {
  it('returns the version that produced the hash', () => {
    expect(lookupHash(PHONE, keyA).version).toBe(1)
    expect(lookupHash(PHONE, keyB).version).toBe(2)
  })

  it('refuses to decrypt a record written under a different key version', () => {
    const record = encryptPhone(PHONE, encKey)
    expect(() => decryptPhone(record, encKey2)).toThrow(/key version/)
  })
})

describe('ADR-0005 requirement 5 — domain separation', () => {
  it('does not equal a bare HMAC of the number under the same key', () => {
    // The same key used without the domain prefix must not produce the discovery digest.
    // If these ever matched, the key would be valid in two contexts at once.
    const bare = createHmac('sha256', keyA.key).update(PHONE, 'utf8').digest('hex')
    expect(lookupHash(PHONE, keyA).hash).not.toBe(bare)
  })

  it('does not equal a digest computed under a different domain', () => {
    const other = createHmac('sha256', keyA.key)
      .update(`willow:other-purpose:v1:${PHONE}`, 'utf8')
      .digest('hex')
    expect(lookupHash(PHONE, keyA).hash).not.toBe(other)
  })
})

describe('lookup hash properties', () => {
  it('is deterministic', () => {
    expect(lookupHash(PHONE, keyA).hash).toBe(lookupHash(PHONE, keyA).hash)
  })

  it('is a 64-character hex digest', () => {
    expect(lookupHash(PHONE, keyA).hash).toMatch(/^[a-f0-9]{64}$/)
  })

  it('does not collide across adjacent numbers', () => {
    expect(lookupHash('+6281100000001', keyA).hash).not.toBe(
      lookupHash('+6281100000002', keyA).hash,
    )
  })
})

describe('lookupHashEquals', () => {
  it('matches identical digests', () => {
    const { hash } = lookupHash(PHONE, keyA)
    expect(lookupHashEquals(hash, hash)).toBe(true)
  })

  it('rejects different digests', () => {
    expect(lookupHashEquals(lookupHash(PHONE, keyA).hash, lookupHash(PHONE, keyB).hash)).toBe(false)
  })

  it('rejects malformed input rather than throwing', () => {
    expect(lookupHashEquals('zz', 'zz')).toBe(false)
    expect(lookupHashEquals('', '')).toBe(false)
  })
})

describe('phone encryption', () => {
  it('round-trips', () => {
    expect(decryptPhone(encryptPhone(PHONE, encKey), encKey)).toBe(PHONE)
  })

  it('is non-deterministic — the same number encrypts differently each time', () => {
    // This is what stops the ciphertext column from being usable as a search index, which is
    // precisely what the lookup hash is for.
    expect(encryptPhone(PHONE, encKey).ciphertext).not.toBe(encryptPhone(PHONE, encKey).ciphertext)
  })

  it('detects tampering with the ciphertext', () => {
    const record = encryptPhone(PHONE, encKey)
    const bytes = Buffer.from(record.ciphertext, 'base64')
    bytes.writeUInt8(bytes.readUInt8(0) ^ 0xff, 0)
    expect(() =>
      decryptPhone({ ...record, ciphertext: bytes.toString('base64') }, encKey),
    ).toThrow()
  })

  it('detects tampering with the auth tag', () => {
    const record = encryptPhone(PHONE, encKey)
    const tag = Buffer.from(record.authTag, 'base64')
    tag.writeUInt8(tag.readUInt8(0) ^ 0xff, 0)
    expect(() => decryptPhone({ ...record, authTag: tag.toString('base64') }, encKey)).toThrow()
  })

  it('rejects a key that is not 32 bytes', () => {
    expect(() => encryptPhone(PHONE, { key: 'c2hvcnQ=', version: 1 })).toThrow(/32 bytes/)
  })
})
