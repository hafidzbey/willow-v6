import { describe, expect, it } from 'vitest'
import {
  contactSyncSchema,
  e164,
  otpRequestSchema,
  otpVerifySchema,
  updateProfileSchema,
} from '@willow/types'

describe('e164 schema', () => {
  // Still used for stored/canonical values. The OTP request endpoint no longer uses it — the
  // client sends what the user typed and the backend normalises (founder amendment 2026-08-28).
  it('accepts well-formed international numbers', () => {
    expect(e164.safeParse('+6281234567890').success).toBe(true)
    expect(e164.safeParse('+14155552671').success).toBe(true)
  })

  it('rejects anything not already normalised', () => {
    expect(e164.safeParse('081234567890').success).toBe(false)
    expect(e164.safeParse('+0812345678').success).toBe(false)
    expect(e164.safeParse('+62 812 3456 7890').success).toBe(false)
  })
})

describe('otpRequestSchema accepts what a person actually types', () => {
  it('accepts an Indonesian national format', () => {
    expect(otpRequestSchema.safeParse({ phone: '0812 3456 7890', country: 'ID' }).success).toBe(true)
  })

  it('accepts a bare national number', () => {
    expect(otpRequestSchema.safeParse({ phone: '81234567890', country: 'ID' }).success).toBe(true)
  })

  it('defaults the country when it is omitted', () => {
    const result = otpRequestSchema.safeParse({ phone: '081234567890' })
    expect(result.success).toBe(true)
    if (result.success) expect(result.data.country).toBeUndefined()
  })

  it('uppercases the country code', () => {
    const result = otpRequestSchema.safeParse({ phone: '081234567890', country: 'id' })
    expect(result.success).toBe(true)
    if (result.success) expect(result.data.country).toBe('ID')
  })

  it('rejects an empty phone', () => {
    expect(otpRequestSchema.safeParse({ phone: '   ' }).success).toBe(false)
  })
})

describe('otpVerifySchema', () => {
  const valid = {
    otpToken: 'tok_abc',
    code: '123456',
    device: { installationId: '5f9d0b1e-1111-4111-8111-111111111111', platform: 'ios' as const },
  }

  it('accepts a minimal valid payload', () => {
    expect(otpVerifySchema.safeParse(valid).success).toBe(true)
  })

  it('rejects a non-numeric code', () => {
    expect(otpVerifySchema.safeParse({ ...valid, code: 'abcdef' }).success).toBe(false)
  })

  it('rejects an installation id that is not a uuid', () => {
    const result = otpVerifySchema.safeParse({
      ...valid,
      device: { ...valid.device, installationId: 'device-1' },
    })
    expect(result.success).toBe(false)
  })

  it('rejects an unknown platform', () => {
    const result = otpVerifySchema.safeParse({
      ...valid,
      device: { ...valid.device, platform: 'windows' },
    })
    expect(result.success).toBe(false)
  })
})

describe('contactSyncSchema', () => {
  const hash = 'a'.repeat(64)

  it('accepts a batch of hex digests', () => {
    expect(contactSyncSchema.safeParse({ contacts: [{ phoneHash: hash }] }).success).toBe(true)
  })

  it('rejects a raw phone number in place of a digest', () => {
    // The contract is what stops a client from ever uploading an address book (§4 step 6).
    const result = contactSyncSchema.safeParse({
      contacts: [{ phoneHash: '+6281234567890' }],
    })
    expect(result.success).toBe(false)
  })

  it('rejects an empty batch', () => {
    expect(contactSyncSchema.safeParse({ contacts: [] }).success).toBe(false)
  })

  it('rejects a batch above the sync limit', () => {
    const contacts = Array.from({ length: 2_001 }, () => ({ phoneHash: hash }))
    expect(contactSyncSchema.safeParse({ contacts }).success).toBe(false)
  })
})

describe('updateProfileSchema', () => {
  it('rejects a username with disallowed characters', () => {
    expect(updateProfileSchema.safeParse({ username: 'al ya' }).success).toBe(false)
    expect(updateProfileSchema.safeParse({ username: 'alya!' }).success).toBe(false)
  })

  it('accepts a username with letters, digits, underscore and dot', () => {
    expect(updateProfileSchema.safeParse({ username: 'alya_p.01' }).success).toBe(true)
  })

  it('rejects a display name longer than the column allows', () => {
    expect(updateProfileSchema.safeParse({ displayName: 'x'.repeat(65) }).success).toBe(false)
  })

  it('rejects an unsupported language', () => {
    expect(updateProfileSchema.safeParse({ language: 'fr' }).success).toBe(false)
    expect(updateProfileSchema.safeParse({ language: 'id' }).success).toBe(true)
  })
})
