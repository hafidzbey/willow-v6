import { ConsoleLogger, type LogLevel } from '@nestjs/common'
import { redact, redactString } from './redaction'
import { currentCorrelationId } from './request-context'

/**
 * The application logger, with §13.3 redaction applied at the boundary.
 *
 * Installed as the Nest logger so that *every* `Logger` call in the codebase passes through it,
 * including the ones inside Nest itself and inside libraries. Scrubbing at each call site would
 * mean remembering at each call site, and the one that gets forgotten is the one that leaks.
 *
 * This is a safety net over a rule, not a replacement for it: message bodies and file contents
 * have no recognisable shape, so they are redacted only when they arrive under a known field
 * name. They must not be handed to a logger at all.
 */
export class RedactingLogger extends ConsoleLogger {
  private correlationId(): string | undefined {
    return currentCorrelationId()
  }

  /**
   * Applies redaction, then marks the line with the correlation ID when a request is in flight.
   *
   * The return type is `unknown` rather than `string`, and that is the point. `ConsoleLogger`
   * renders a non-string message as indented JSON; coercing to a string here ran *before* the
   * base class ever saw the value, so every structured payload was printed as the literal text
   * `[object Object]` — the identifiers that make a log line worth keeping included.
   */
  private annotate(message: unknown): unknown {
    const cid = this.correlationId()
    const scrubbed = this.scrub(message)

    if (typeof scrubbed === 'string') {
      return cid === undefined ? scrubbed : `[${cid}] ${scrubbed}`
    }

    // A string prefix cannot be attached to an object without destroying it, so the ID becomes a
    // field instead. `null` and arrays pass through untouched: spreading them either drops the
    // ID or changes the payload's shape for no operational benefit.
    if (cid === undefined || scrubbed === null || Array.isArray(scrubbed)) return scrubbed
    return { correlationId: cid, ...(scrubbed as Record<string, unknown>) }
  }

  private scrub(message: unknown): unknown {
    return typeof message === 'string' ? redactString(message) : redact(message)
  }

  private scrubAll(rest: unknown[]): unknown[] {
    return rest.map((item) =>
      // The last argument of a Nest log call is conventionally the context name, and a context
      // is never sensitive — scrubbing it would turn "AuthService" into noise if it happened to
      // look like a token.
      typeof item === 'string' && /^[A-Z][A-Za-z0-9]{1,40}$/.test(item) ? item : this.scrub(item),
    )
  }

  override log(message: unknown, ...rest: unknown[]): void {
    super.log(this.annotate(message), ...this.scrubAll(rest))
  }

  override error(message: unknown, ...rest: unknown[]): void {
    super.error(this.annotate(message), ...this.scrubAll(rest))
  }

  override warn(message: unknown, ...rest: unknown[]): void {
    super.warn(this.annotate(message), ...this.scrubAll(rest))
  }

  override debug(message: unknown, ...rest: unknown[]): void {
    super.debug(this.annotate(message), ...this.scrubAll(rest))
  }

  override verbose(message: unknown, ...rest: unknown[]): void {
    super.verbose(this.annotate(message), ...this.scrubAll(rest))
  }

  static forEnvironment(nodeEnv: string): RedactingLogger {
    const levels: LogLevel[] =
      nodeEnv === 'production'
        ? ['error', 'warn', 'log']
        : ['error', 'warn', 'log', 'debug']

    const logger = new RedactingLogger()
    logger.setLogLevels(levels)
    return logger
  }
}
