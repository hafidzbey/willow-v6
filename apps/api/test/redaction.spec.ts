import { describe, expect, it } from 'vitest'
import { redact, redactString } from '../src/common/redaction'

/**
 * §13.3 — the five classes that must never appear in a log.
 *
 * Each has its own case, because a single "nothing sensitive leaks" assertion passes for the
 * wrong reason the moment one pattern stops matching.
 */
describe('§13.3 — the five forbidden classes', () => {
  it('1. OTP codes', () => {
    expect(redactString('OTP for +6281234567890 is 424242')).not.toContain('424242')
    expect(redactString('kode 918273')).not.toContain('918273')
    expect(redactString('code: 4242')).not.toContain('4242')
    expect(redact({ devCode: '424242' })).toEqual({ devCode: '[redacted]' })
  })

  it('2. tokens', () => {
    const jwt =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJhYmMiLCJzaWQiOiJkZWYifQ.c2lnbmF0dXJlX2hlcmU'
    expect(redactString(`Authorization: Bearer ${jwt}`)).not.toContain('eyJ')
    expect(redactString('refresh 36g8oWgRoPJswY2JcuoFkOsjy32icZ8vRrZKL3cxc')).not.toContain('36g8oWgR')
    expect(redact({ accessToken: jwt, refreshToken: 'abc' })).toEqual({
      accessToken: '[redacted]',
      refreshToken: '[redacted]',
    })
  })

  it('3. raw message bodies', () => {
    // No shape to match, so the field never prints. This is the case a scrubber cannot save.
    expect(redact({ messageId: 'm1', body: 'Saya setujui anggaran Rp145.000/kg' })).toEqual({
      messageId: 'm1',
      body: '[redacted]',
    })
    expect(redact({ excerpt: 'rahasia' })).toEqual({ excerpt: '[redacted]' })
    expect(redact({ extractedText: 'isi dokumen' })).toEqual({ extractedText: '[redacted]' })
  })

  it('4. raw file content', () => {
    expect(redact({ fileId: 'f1', content: 'binary blob' })).toEqual({
      fileId: 'f1',
      content: '[redacted]',
    })
  })

  it('5. full phone numbers', () => {
    const redacted = redactString('Matched +6281234567890 to an account')
    expect(redacted).not.toContain('+6281234567890')
    expect(redacted).toContain('+62')
    expect(redacted).toContain('7890')
    expect(redact({ phoneE164: '+6281234567890' })).toEqual({ phoneE164: '[redacted]' })
  })
})

describe('digests and secrets', () => {
  it('redacts a SHA-256 digest', () => {
    const digest = 'a'.repeat(64)
    expect(redactString(`lookup ${digest}`)).not.toContain(digest)
  })

  it('redacts configured key material by name', () => {
    expect(redact({ CONTACT_LOOKUP_KEY: 'x'.repeat(48), JWT_SECRET: 'y'.repeat(48) })).toEqual({
      CONTACT_LOOKUP_KEY: '[redacted]',
      JWT_SECRET: '[redacted]',
    })
  })
})

describe('it stays useful', () => {
  it('leaves identifiers and counts alone — a log nobody can read is a log nobody keeps', () => {
    const entry = redact({
      conversationId: '9f1c2d4e-0000-4000-8000-000000000001',
      seq: 42,
      matched: 3,
      grounded: true,
      action: 'ai.killSwitch.engaged',
    })

    expect(entry).toEqual({
      conversationId: '9f1c2d4e-0000-4000-8000-000000000001',
      seq: 42,
      matched: 3,
      grounded: true,
      action: 'ai.killSwitch.engaged',
    })
  })

  it('keeps a UUID readable', () => {
    const id = '9f1c2d4e-0000-4000-8000-000000000001'
    expect(redactString(`conversation ${id}`)).toContain(id)
  })

  it('handles nested structures and arrays', () => {
    expect(
      redact({ users: [{ id: 'u1', phoneE164: '+6281234567890' }], meta: { token: 'abc' } }),
    ).toEqual({ users: [{ id: 'u1', phoneE164: '[redacted]' }], meta: { token: '[redacted]' } })
  })

  it('does not recurse forever on a cyclic-looking structure', () => {
    const deep = { a: { b: { c: { d: { e: { f: { g: { h: 'bottom' } } } } } } } }
    expect(() => redact(deep)).not.toThrow()
  })

  it('scrubs an Error message without losing the error', () => {
    const result = redact(new Error('failed for +6281234567890')) as { name: string; message: string }
    expect(result.name).toBe('Error')
    expect(result.message).not.toContain('+6281234567890')
  })
})

describe('the logger actually applies it', () => {
  it('scrubs a real log line end to end', async () => {
    const { RedactingLogger } = await import('../src/common/redacting-logger')
    const logger = new RedactingLogger()

    const written: string[] = []
    // ConsoleLogger writes through process.stdout; capture it rather than trusting a spy on a
    // method the base class may not call.
    const original = process.stdout.write.bind(process.stdout)
    const stdout = process.stdout as unknown as { write: (chunk: string) => boolean }
    stdout.write = (chunk) => {
      written.push(String(chunk))
      return true
    }

    try {
      logger.log('OTP for +6281234567890 is 424242', 'OtpService')
      logger.log({ conversationId: '9f1c2d4e-0000-4000-8000-000000000001', body: 'rahasia' })
    } finally {
      stdout.write = original
    }

    const output = written.join('')

    expect(output).not.toContain('424242')
    expect(output).not.toContain('+6281234567890')
    expect(output).not.toContain('rahasia')
    // Still useful: the context and the identifier survive.
    expect(output).toContain('OtpService')
    expect(output).toContain('9f1c2d4e-0000-4000-8000-000000000001')
  })

  it('includes a correlation ID when AsyncLocalStorage has one', async () => {
    const { RedactingLogger } = await import('../src/common/redacting-logger')
    const { correlationIdStore } = await import('../src/common/request-context')
    const logger = new RedactingLogger()

    const written: string[] = []
    const original = process.stdout.write.bind(process.stdout)
    const stdout = process.stdout as unknown as { write: (chunk: string) => boolean }
    stdout.write = (chunk) => {
      written.push(String(chunk))
      return true
    }

    try {
      correlationIdStore.run('cid-abc-123', () => {
        logger.log('looking up account', 'AuthService')
      })
    } finally {
      stdout.write = original
    }

    const output = written.join('')
    expect(output).toContain('[cid-abc-123]')
    expect(output).toContain('looking up account')
    expect(output).toContain('AuthService')
  })

  it('does not bracket log lines when no correlation ID is set', async () => {
    const { RedactingLogger } = await import('../src/common/redacting-logger')
    const logger = new RedactingLogger()

    const written: string[] = []
    const original = process.stdout.write.bind(process.stdout)
    const stdout = process.stdout as unknown as { write: (chunk: string) => boolean }
    stdout.write = (chunk) => {
      written.push(String(chunk))
      return true
    }

    try {
      logger.log('startup complete', 'Bootstrap')
    } finally {
      stdout.write = original
    }

    const output = written.join('')
    expect(output).not.toContain('[cid-')
    expect(output).toContain('startup complete')
  })
})
