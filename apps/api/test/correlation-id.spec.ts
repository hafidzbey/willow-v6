import { describe, expect, it, vi } from 'vitest'
import {
  CorrelationIdMiddleware,
  type RequestWithCorrelationId,
} from '../src/common/correlation-id.middleware'
import { correlationIdStore } from '../src/common/request-context'
import type { Response, NextFunction } from 'express'
import { randomUUID } from 'node:crypto'

/**
 * §51 — Correlation ID propagation tests.
 *
 * The correlation ID middleware must:
 *   1. Generate one when the client sends none.
 *   2. Propagate the client-provided X-Correlation-Id.
 *   3. Echo the ID back in the response header.
 *   4. Make the ID available via AsyncLocalStorage so the RedactingLogger picks it up.
 */

function mockReqRes(header?: string): {
  req: RequestWithCorrelationId
  res: Response
  next: NextFunction
} {
  const headers: Record<string, string> = {}
  if (header) headers['x-correlation-id'] = header

  const req = {
    headers,
    correlationId: undefined,
  } as unknown as RequestWithCorrelationId

  const setHeader = vi.fn()
  const res = { setHeader, locals: {} } as unknown as Response
  const next = vi.fn() as NextFunction

  return { req, res, next }
}

describe('CorrelationIdMiddleware', () => {
  it('generates a UUID when no header is present', () => {
    const { req, res, next } = mockReqRes()
    CorrelationIdMiddleware(req, res, next)

    expect(req.correlationId).toBeDefined()
    expect(req.correlationId.length).toBeGreaterThan(0)
    expect(res.setHeader).toHaveBeenCalledWith('X-Correlation-Id', req.correlationId)
    expect(next).toHaveBeenCalledOnce()
  })

  it('propagates a client-provided correlation ID', () => {
    const provided = 'client-req-42'
    const { req, res, next } = mockReqRes(provided)
    CorrelationIdMiddleware(req, res, next)

    expect(req.correlationId).toBe(provided)
    expect(res.setHeader).toHaveBeenCalledWith('X-Correlation-Id', provided)
  })

  it('makes the ID available via AsyncLocalStorage', () => {
    const provided = 'als-test-id'
    const { req, res } = mockReqRes(provided)

    let stored: string | undefined
    const wrappedNext = (() => {
      stored = correlationIdStore.getStore()
    }) as NextFunction

    CorrelationIdMiddleware(req, res, wrappedNext)
    expect(stored).toBe(provided)
  })

  it('generates a valid UUID format', () => {
    const { req, res, next } = mockReqRes()
    CorrelationIdMiddleware(req, res, next)

    // UUID v4 pattern
    expect(req.correlationId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    )
  })
})

/**
 * The wiring test the per-module suites above cannot perform.
 *
 * Each of the two modules used to declare its own `AsyncLocalStorage`, so both suites passed —
 * each against its own instance — while the middleware wrote to one store and the logger read
 * another. Every log line lost its correlation ID in production and nothing failed.
 *
 * This test asserts only on the production path: the middleware opens the context, the logger
 * reads it. A second store anywhere along that path fails here.
 */
describe('correlation ID reaching the logger', () => {
  it('annotates a log line written inside the request context', async () => {
    const { RedactingLogger } = await import('../src/common/redacting-logger')
    const { req, res } = mockReqRes('cid-wiring-42')

    const written: string[] = []
    const original = process.stdout.write.bind(process.stdout)
    const stdout = process.stdout as unknown as { write: (chunk: string) => boolean }
    stdout.write = (chunk) => {
      written.push(String(chunk))
      return true
    }

    try {
      const logger = new RedactingLogger()
      const logInsideRequest = (() => {
        logger.log('looking up account', 'AuthService')
      }) as NextFunction

      CorrelationIdMiddleware(req, res, logInsideRequest)
    } finally {
      stdout.write = original
    }

    const output = written.join('')
    expect(output).toContain('[cid-wiring-42]')
    expect(output).toContain('looking up account')
  })
})

describe('correlationIdStore', () => {
  it('returns undefined outside of a request context', () => {
    expect(correlationIdStore.getStore()).toBeUndefined()
  })

  it('returns the value within a run context', () => {
    const id = randomUUID()
    correlationIdStore.run(id, () => {
      expect(correlationIdStore.getStore()).toBe(id)
    })
  })

  it('nests correctly', () => {
    correlationIdStore.run('outer', () => {
      correlationIdStore.run('inner', () => {
        expect(correlationIdStore.getStore()).toBe('inner')
      })
      expect(correlationIdStore.getStore()).toBe('outer')
    })
  })
})