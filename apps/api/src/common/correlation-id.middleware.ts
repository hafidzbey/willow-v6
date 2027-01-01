import type { Request, Response, NextFunction } from 'express'
import { randomUUID } from 'node:crypto'
import { correlationIdStore } from './request-context'

/**
 * Correlation ID middleware (§51 observability).
 *
 * Every request receives a unique traceable identifier, propagated from the client when present
 * (via `X-Correlation-Id` header), generated otherwise. The ID appears in both the response
 * header (`X-Correlation-Id`) and in every log line written during that request via
 * `AsyncLocalStorage` — the `RedactingLogger` reads it automatically.
 *
 * Downstream services that receive a correlation ID from a Willow client return it so that a
 * single support ticket can be traced end-to-end across services. A client that does not send
 * one still receives one, because a support request of "trace request abc-123" beats "around
 * 14:30, I think".
 *
 * Implemented as a plain express middleware (not a Nest @Injectable) so that it runs before the
 * middleware pipeline Nest assembles — every downstream middleware and guard sees the ID.
 */
export function CorrelationIdMiddleware(request: Request, response: Response, next: NextFunction): void {
  const correlationId =
    (request.headers['x-correlation-id'] as string | undefined) ?? randomUUID()

  // Attach to the response so the client can correlate.
  response.setHeader('X-Correlation-Id', correlationId)

  // Make it accessible from the request object so controllers can use it directly.
  ;(request as Request & { correlationId: string }).correlationId = correlationId

  // AsyncLocalStorage propagates the ID to the RedactingLogger without manual threading.
  correlationIdStore.run(correlationId, next)
}

export interface RequestWithCorrelationId extends Request {
  correlationId: string
}