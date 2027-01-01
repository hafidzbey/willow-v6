import { describe, expect, it } from 'vitest'
import {
  generateOpaqueToken,
  generateOtpCode,
  hashPhone,
  safeEqualHex,
  sha256,
} from '../src/common/crypto'

describe('sha256', () => {
  it('produces a stable 64-character hex digest', () => {
    const digest = sha256('willow')
    expect(digest).toMatch(/^[a-f0-9]{64}$/)
    expect(sha256('willow')).toBe(digest)
  })

  it('produces different digests for different inputs', () => {
    expect(sha256('a')).not.toBe(sha256('b'))
  })
})

describe('hashPhone', () => {
  const phone = '+6281234567890'

  it('is deterministic for the same pepper', () => {
    expect(hashPhone(phone, 'pepper-one')).toBe(hashPhone(phone, 'pepper-one'))
  })

  it('produces a different digest under a different pepper', () => {
    // This is the property that makes a leaked contacts table useless without the server
    // secret — an unpeppered hash of a phone number is trivially reversible.
    expect(hashPhone(phone, 'pepper-one')).not.toBe(hashPhone(phone, 'pepper-two'))
  })

  it('does not collide across different numbers', () => {
    expect(hashPhone('+6281234567890', 'p')).not.toBe(hashPhone('+6281234567891', 'p'))
  })
})

describe('generateOtpCode', () => {
  it('returns exactly the requested number of digits', () => {
    for (const length of [4, 6, 8]) {
      expect(generateOtpCode(length)).toMatch(new RegExp(`^\\d{${length}}$`))
    }
  })

  it('zero-pads small values rather than shortening the code', () => {
    // 500 samples is enough that a broken implementation dropping leading zeros shows up.
    const codes = Array.from({ length: 500 }, () => generateOtpCode(6))
    expect(codes.every((code) => code.length === 6)).toBe(true)
  })
})

describe('generateOpaqueToken', () => {
  it('is URL-safe', () => {
    expect(generateOpaqueToken()).toMatch(/^[A-Za-z0-9_-]+$/)
  })

  it('does not repeat', () => {
    const tokens = new Set(Array.from({ length: 1_000 }, () => generateOpaqueToken()))
    expect(tokens.size).toBe(1_000)
  })
})

describe('safeEqualHex', () => {
  it('matches identical digests', () => {
    const digest = sha256('same')
    expect(safeEqualHex(digest, digest)).toBe(true)
  })

  it('rejects different digests', () => {
    expect(safeEqualHex(sha256('a'), sha256('b'))).toBe(false)
  })

  it('returns false rather than throwing on a length mismatch', () => {
    expect(safeEqualHex('abcd', sha256('a'))).toBe(false)
  })

  it('returns false rather than throwing on non-hex input', () => {
    expect(safeEqualHex('zz', 'zz')).toBe(false)
  })
})
