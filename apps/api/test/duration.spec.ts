import { describe, expect, it } from 'vitest'
import { addDuration, parseDuration } from '../src/common/duration'

describe('parseDuration', () => {
  it('converts each supported unit to milliseconds', () => {
    expect(parseDuration('30s')).toBe(30_000)
    expect(parseDuration('15m')).toBe(900_000)
    expect(parseDuration('24h')).toBe(86_400_000)
    expect(parseDuration('30d')).toBe(2_592_000_000)
  })

  it('rejects malformed values instead of guessing', () => {
    // A silent fallback here is how JWT_ACCESS_TTL=15m becomes 15 milliseconds in production.
    expect(() => parseDuration('15')).toThrow(/Invalid duration/)
    expect(() => parseDuration('15y')).toThrow(/Invalid duration/)
    expect(() => parseDuration('m15')).toThrow(/Invalid duration/)
    expect(() => parseDuration('')).toThrow(/Invalid duration/)
  })
})

describe('addDuration', () => {
  it('advances a date by the parsed duration', () => {
    const start = new Date('2026-08-26T10:00:00.000Z')
    expect(addDuration(start, '15m').toISOString()).toBe('2026-08-26T10:15:00.000Z')
    expect(addDuration(start, '30d').toISOString()).toBe('2026-09-25T10:00:00.000Z')
  })

  it('does not mutate the input date', () => {
    const start = new Date('2026-08-26T10:00:00.000Z')
    addDuration(start, '1h')
    expect(start.toISOString()).toBe('2026-08-26T10:00:00.000Z')
  })
})
