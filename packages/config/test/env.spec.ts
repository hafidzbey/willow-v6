import { describe, expect, it } from 'vitest'
import { parseEnv } from '../src/env'

const valid: NodeJS.ProcessEnv = {
  NODE_ENV: 'development',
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

describe('parseEnv', () => {
  it('accepts a complete configuration and applies defaults', () => {
    const env = parseEnv(valid)
    expect(env.API_PORT).toBe(4000)
    expect(env.JWT_ACCESS_TTL).toBe('15m')
    expect(env.OTP_PROVIDER).toBe('console')
    expect(env.AI_DAILY_BUDGET_USD).toBe(25)
  })

  it('coerces numeric strings', () => {
    expect(parseEnv({ ...valid, API_PORT: '8080' }).API_PORT).toBe(8080)
  })

  it('coerces the boolean-shaped S3 flag', () => {
    expect(parseEnv({ ...valid, S3_FORCE_PATH_STYLE: 'false' }).S3_FORCE_PATH_STYLE).toBe(false)
    expect(parseEnv({ ...valid, S3_FORCE_PATH_STYLE: 'true' }).S3_FORCE_PATH_STYLE).toBe(true)
  })

  it('rejects a short JWT secret', () => {
    expect(() => parseEnv({ ...valid, JWT_SECRET: 'too-short' })).toThrow(/JWT_SECRET/)
  })

  it('rejects a short contact lookup key', () => {
    expect(() => parseEnv({ ...valid, CONTACT_LOOKUP_KEY: 'short' })).toThrow(
      /CONTACT_LOOKUP_KEY/,
    )
  })

  it('rejects an encryption key that is too short to be 32 base64 bytes', () => {
    expect(() => parseEnv({ ...valid, PHONE_ENCRYPTION_KEY: 'short' })).toThrow(
      /PHONE_ENCRYPTION_KEY/,
    )
  })

  it('defaults the key versions to 1', () => {
    const env = parseEnv(valid)
    expect(env.CONTACT_LOOKUP_KEY_VERSION).toBe(1)
    expect(env.PHONE_ENCRYPTION_KEY_VERSION).toBe(1)
  })

  it('carries a consent policy version', () => {
    expect(parseEnv(valid).CONSENT_POLICY_VERSION).toMatch(/\d{4}-\d{2}-\d{2}/)
  })

  it('rejects a malformed duration', () => {
    expect(() => parseEnv({ ...valid, JWT_ACCESS_TTL: '15 minutes' })).toThrow(/15m/)
  })

  it('reports every problem at once rather than one per restart', () => {
    let message = ''
    try {
      parseEnv({ ...valid, JWT_SECRET: 'short', CONTACT_LOOKUP_KEY: 'short' })
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toContain('JWT_SECRET')
    expect(message).toContain('CONTACT_LOOKUP_KEY')
  })

  it('requires Twilio credentials when the Twilio driver is selected', () => {
    expect(() => parseEnv({ ...valid, OTP_PROVIDER: 'twilio' })).toThrow(
      /OTP_TWILIO_ACCOUNT_SID/,
    )
  })

  it('refuses to print OTP codes to the log in production', () => {
    // The console driver is a development convenience; shipping it would mean every code
    // lands in a log aggregator.
    expect(() =>
      parseEnv({ ...valid, NODE_ENV: 'production', OTP_PROVIDER: 'console' }),
    ).toThrow(/must not run in production/)
  })

  it('requires the selected AI provider key in production', () => {
    expect(() =>
      parseEnv({
        ...valid,
        NODE_ENV: 'production',
        OTP_PROVIDER: 'twilio',
        OTP_TWILIO_ACCOUNT_SID: 'sid',
        OTP_TWILIO_AUTH_TOKEN: 'token',
        OTP_TWILIO_FROM: '+15550000000',
        AI_PROVIDER: 'openai',
      }),
    ).toThrow(/OPENAI_API_KEY/)
  })

  it('rejects development placeholder keys in production (ADR-0005 requirement 2)', () => {
    expect(() =>
      parseEnv({
        ...valid,
        NODE_ENV: 'production',
        OTP_PROVIDER: 'twilio',
        OTP_TWILIO_ACCOUNT_SID: 'sid',
        OTP_TWILIO_AUTH_TOKEN: 'token',
        OTP_TWILIO_FROM: '+15550000000',
        AI_PROVIDER: 'local',
        CONTACT_LOOKUP_KEY: 'dev-only-key-replace-me-before-production-use',
      }),
    ).toThrow(/development placeholder/)
  })

  it('rejects one key reused for both purposes in production (ADR-0005)', () => {
    const shared = 'q'.repeat(48)
    expect(() =>
      parseEnv({
        ...valid,
        NODE_ENV: 'production',
        OTP_PROVIDER: 'twilio',
        OTP_TWILIO_ACCOUNT_SID: 'sid',
        OTP_TWILIO_AUTH_TOKEN: 'token',
        OTP_TWILIO_FROM: '+15550000000',
        AI_PROVIDER: 'local',
        CONTACT_LOOKUP_KEY: shared,
        PHONE_ENCRYPTION_KEY: shared,
      }),
    ).toThrow(/must differ from CONTACT_LOOKUP_KEY/)
  })

  it('does not require an AI key for the local provider', () => {
    const env = parseEnv({ ...valid, AI_PROVIDER: 'local' })
    expect(env.AI_PROVIDER).toBe('local')
  })

  it('rejects a non-URL database string', () => {
    expect(() => parseEnv({ ...valid, DATABASE_URL: 'not-a-url' })).toThrow(/DATABASE_URL/)
  })

  it('defaults TRUST_PROXY_HOPS to 1 and RATE_LIMIT_DISCOVERY_PER_IP_PER_HOUR to 60 (#57)', () => {
    const env = parseEnv(valid)
    expect(env.TRUST_PROXY_HOPS).toBe(1)
    expect(env.RATE_LIMIT_DISCOVERY_PER_IP_PER_HOUR).toBe(60)
  })

  it('coerces valid TRUST_PROXY_HOPS values from 0 through 10 and rejects out-of-range values', () => {
    expect(parseEnv({ ...valid, TRUST_PROXY_HOPS: '0' }).TRUST_PROXY_HOPS).toBe(0)
    expect(parseEnv({ ...valid, TRUST_PROXY_HOPS: '2' }).TRUST_PROXY_HOPS).toBe(2)
    expect(parseEnv({ ...valid, TRUST_PROXY_HOPS: '10' }).TRUST_PROXY_HOPS).toBe(10)
    expect(() => parseEnv({ ...valid, TRUST_PROXY_HOPS: '-1' })).toThrow(/TRUST_PROXY_HOPS/)
    expect(() => parseEnv({ ...valid, TRUST_PROXY_HOPS: '11' })).toThrow(/TRUST_PROXY_HOPS/)
    expect(() => parseEnv({ ...valid, TRUST_PROXY_HOPS: '1.5' })).toThrow(/TRUST_PROXY_HOPS/)
  })

  it('coerces RATE_LIMIT_DISCOVERY_PER_IP_PER_HOUR and rejects non-positive values', () => {
    expect(
      parseEnv({ ...valid, RATE_LIMIT_DISCOVERY_PER_IP_PER_HOUR: '120' })
        .RATE_LIMIT_DISCOVERY_PER_IP_PER_HOUR,
    ).toBe(120)
    expect(() => parseEnv({ ...valid, RATE_LIMIT_DISCOVERY_PER_IP_PER_HOUR: '0' })).toThrow(
      /RATE_LIMIT_DISCOVERY_PER_IP_PER_HOUR/,
    )
    expect(() => parseEnv({ ...valid, RATE_LIMIT_DISCOVERY_PER_IP_PER_HOUR: '-5' })).toThrow(
      /RATE_LIMIT_DISCOVERY_PER_IP_PER_HOUR/,
    )
  })
})
