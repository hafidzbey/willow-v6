import { AsyncLocalStorage } from 'node:async_hooks'

/**
 * The single async context for the current request's correlation ID (§51 observability).
 *
 * This module exists to be the *one* definition of the store. It is deliberately not declared
 * inside either of its two consumers:
 *
 * - `CorrelationIdMiddleware` writes to it, once per request.
 * - `RedactingLogger` reads from it, once per log line.
 *
 * Declaring it in both places instead produces two independent `AsyncLocalStorage` instances.
 * Each one works perfectly in isolation and the pair silently stops working together: the
 * middleware writes to one, the logger reads the other, and every log line loses its
 * correlation ID while the response header still looks correct. Unit tests that import the
 * store from the module they happen to be testing cannot see this.
 *
 * So the dependency points here, not between the two consumers, and both sides import it.
 */
export const correlationIdStore = new AsyncLocalStorage<string>()

/**
 * The correlation ID for the current request, or `undefined` outside a request context.
 *
 * Prefer this over reaching for the store directly: it keeps the "read the current ID" gesture
 * in one place, so changing how the context is stored is a change to this file only.
 */
export function currentCorrelationId(): string | undefined {
  return correlationIdStore.getStore()
}
