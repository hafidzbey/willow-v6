import { describe, expect, it } from 'vitest'
import { createOtpProvider, LocalDevelopmentOtpProvider, TwilioOtpProvider } from '../src/auth/otp-provider'
import { parseEnv } from '@willow/config'

const baseEnv: NodeJS.ProcessEnv = {
  DATABASE_URL: 'postgresql://localhost:5432/willow',
  REDIS_URL: 'redis://localhost:6379',
  API_PUBLIC_URL: 'http://localhost:4000',
  WEB_PUBLIC_URL: 'http://localhost:3000',
  JWT_SECRET: 'x'.repeat(48),
  CONTACT_LOOKUP_KEY: 'y'.repeat(48),
  PHONE_ENCRYPTION_KEY: 'z'.repeat(44),
  S3_ENDPOINT: 'http://localhost:9000',
  S3_BUCKET: 'willow-media',
  S3_ACCESS_KEY: 'willow',
  S3_SECRET_KEY: 'willow-secret',
}

/**
 * Founder amendment 2026-08-28, item 6 — the local OTP provider must be impossible to run in
 * production, and CI must prove it. Two independent guards, one test each.
 */
describe('local OTP provider guards', () => {
  it('guard 1 — the process refuses to start in production with the local provider', () => {
    expect(() => parseEnv({ ...baseEnv, NODE_ENV: 'production', OTP_PROVIDER: 'console' })).toThrow(
      /must not run in production/,
    )
  })

  it('guard 2 — the factory refuses to construct it in production', () => {
    expect(() => createOtpProvider('console', 'production')).toThrow(/never run in production/)
  })

  it('constructs in development', () => {
    expect(createOtpProvider('console', 'development')).toBeInstanceOf(LocalDevelopmentOtpProvider)
  })

  it('constructs in test', () => {
    expect(createOtpProvider('console', 'test')).toBeInstanceOf(LocalDevelopmentOtpProvider)
  })

  it('the production driver is selectable in production', () => {
    expect(createOtpProvider('twilio', 'production')).toBeInstanceOf(TwilioOtpProvider)
  })

  it('there is no bypass — the local driver still returns a generated code, not a fixed one', async () => {
    const provider = createOtpProvider('console', 'test')
    const a = await provider.send('+6281234567890', '123456')
    const b = await provider.send('+6281234567890', '654321')
    // The driver delivers whatever code the OTP service generated; it does not invent or fix one.
    expect(a.devCode).toBe('123456')
    expect(b.devCode).toBe('654321')
  })
})
