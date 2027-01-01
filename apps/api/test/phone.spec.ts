import { describe, expect, it } from 'vitest'
import { maskPhone, normalisePhone } from '../src/common/phone'
import { lookupHash, type LookupKey } from '../src/common/phone-crypto'

const CANONICAL = '+6281234567890'
const key: LookupKey = { key: 'k'.repeat(48), version: 1 }

/**
 * Founder amendment 2026-08-28 — the required test vectors.
 *
 * Every form an Indonesian user might type must reach the same canonical E.164 *and* the same
 * HMAC digest. If they diverge, one person becomes two accounts, or a contact silently never
 * matches.
 */
describe('Indonesian input formats converge on one identity', () => {
  const forms = [
    '0812 3456 7890',
    '0812-3456-7890',
    '081234567890',
    '81234567890',
    '6281234567890',
    '+6281234567890',
    '+62 812 3456 7890',
    '(0812) 3456-7890',
    '0812.3456.7890',
  ]

  it.each(forms)('%s → +6281234567890', (input) => {
    const result = normalisePhone(input, 'ID')
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value.e164).toBe(CANONICAL)
  })

  it('the four required forms produce an identical HMAC digest', () => {
    const required = ['081234567890', '81234567890', '6281234567890', '+6281234567890']

    const digests = required.map((input) => {
      const result = normalisePhone(input, 'ID')
      if (!result.ok) throw new Error(`${input} failed to normalise: ${result.error.code}`)
      return lookupHash(result.value.e164, key).hash
    })

    expect(new Set(digests).size).toBe(1)
    expect(digests[0]).toMatch(/^[a-f0-9]{64}$/)
  })

  it('returns a national format suitable for display', () => {
    const result = normalisePhone('081234567890', 'ID')
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value.national).toContain('0812')
  })
})

describe('rejections carry a specific Indonesian message', () => {
  it('rejects an empty value', () => {
    const result = normalisePhone('   ', 'ID')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.code).toBe('EMPTY')
      expect(result.error.message).toBe('Nomor telepon belum diisi.')
    }
  })

  it('rejects disallowed characters', () => {
    const result = normalisePhone('0812abc4567', 'ID')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.code).toBe('DISALLOWED_CHARACTERS')
      expect(result.error.message).toMatch(/hanya boleh berisi angka/)
    }
  })

  it('rejects a number that is too short', () => {
    const result = normalisePhone('0812', 'ID')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.code).toBe('TOO_SHORT')
      expect(result.error.message).toMatch(/terlalu pendek/)
    }
  })

  it('rejects a number that is too long', () => {
    const result = normalisePhone('0812345678901234567', 'ID')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.code).toBe('TOO_LONG')
      expect(result.error.message).toMatch(/terlalu panjang/)
    }
  })

  it('rejects 620812… with its own explanation', () => {
    // Without this guard libphonenumber absorbs the stray 0 and returns +628123456789 — a
    // different, one-digit-shorter number — with no error at all.
    const result = normalisePhone('6208123456789', 'ID')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.code).toBe('TRUNK_PREFIX_AFTER_COUNTRY_CODE')
      expect(result.error.message).toMatch(/Hapus angka 0 setelah kode negara/)
    }
  })

  it('rejects +620812… as well', () => {
    const result = normalisePhone('+6208123456789', 'ID')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('TRUNK_PREFIX_AFTER_COUNTRY_CODE')
  })

  it('rejects a prefix that belongs to another country', () => {
    const result = normalisePhone('+14155552671', 'ID')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('WRONG_COUNTRY_PREFIX')
  })

  it('rejects a number the library considers invalid', () => {
    // Correct length for Indonesia, but not an assigned number.
    const result = normalisePhone('0819999999999999', 'ID')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('INVALID')
  })

  it('rejects an all-zero number', () => {
    const result = normalisePhone('0000000000', 'ID')
    expect(result.ok).toBe(false)
  })
})

describe('other countries still work', () => {
  it('normalises a Singapore number when Singapore is selected', () => {
    const result = normalisePhone('8123 4567', 'SG')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.e164).toBe('+6581234567')
      expect(result.value.country).toBe('SG')
    }
  })

  it('accepts a fully qualified international number for its own country', () => {
    const result = normalisePhone('+14155552671', 'US')
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value.e164).toBe('+14155552671')
  })
})

describe('maskPhone', () => {
  it('keeps the country prefix and last four digits only', () => {
    expect(maskPhone(CANONICAL)).toBe('+62·······7890')
  })

  it('fully masks a short string', () => {
    expect(maskPhone('+62')).toBe('···')
  })
})
