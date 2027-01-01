import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common'
import Redis from 'ioredis'
import { env } from '@willow/config'

export interface RateLimitResult {
  allowed: boolean
  remaining: number
  retryAfterSeconds: number
}

/**
 * Fixed-window rate limiting in Redis (§41: Redis for rate limiting; §49 anti-spam).
 *
 * A fixed window is chosen over a sliding log because the limits here are small (5 OTP
 * requests per hour) and the failure mode of a fixed window — allowing up to 2× the limit
 * across a window boundary — is harmless at that scale, while costing one round trip instead
 * of a sorted-set scan.
 */
@Injectable()
export class RateLimitService implements OnModuleDestroy {
  private readonly logger = new Logger(RateLimitService.name)
  private readonly redis: Redis

  /**
   * Connection errors are logged once, then counted.
   *
   * ioredis retries continuously, so an unreachable Redis produces an error every few hundred
   * milliseconds. Logging each one buries every other message in the process — the log becomes
   * unreadable exactly when something is wrong. One line on the first failure, one line per
   * minute after that, and a line when it recovers.
   */
  private suppressedErrors = 0
  private lastReportedAt = 0
  private connected = false

  /** Keys already reported as having no usable limit, so the warning appears once per key. */
  private readonly reportedMissingLimits = new Set<string>()

  constructor() {
    this.redis = new Redis(env().REDIS_URL, {
      maxRetriesPerRequest: 2,
      lazyConnect: false,
    })

    this.redis.on('error', (error) => this.reportError(error))

    this.redis.on('ready', () => {
      this.connected = true
      this.suppressedErrors = 0
      this.logger.log('Redis connected — rate limiting is enforced')
    })
  }

  private reportError(error: Error): void {
    const now = Date.now()
    const message = error.message || 'connection failed'

    if (this.lastReportedAt === 0) {
      this.logger.warn(
        `Redis unavailable (${message}). Rate limiting is failing open until it returns; ` +
          'further connection errors are summarised once a minute.',
      )
      this.lastReportedAt = now
      this.connected = false
      return
    }

    this.suppressedErrors += 1

    if (now - this.lastReportedAt >= 60_000) {
      this.logger.warn(
        `Redis still unavailable (${message}); ${this.suppressedErrors} further errors suppressed.`,
      )
      this.suppressedErrors = 0
      this.lastReportedAt = now
    }
  }

  /** Operational visibility: whether limits are actually being enforced right now. */
  get isEnforcing(): boolean {
    return this.connected
  }

  /**
   * Consumes one unit from `key`'s window.
   *
   * If Redis is unreachable the request is **allowed**. Rate limiting is a protection, not an
   * authorization check — failing closed here would turn a cache outage into a total sign-in
   * outage, which is a worse failure than briefly unmetered OTP requests (§73).
   */
  async consume(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    if (!Number.isFinite(limit) || limit <= 0) {
      // A limit that is missing or nonsense is a configuration defect, not a busy client.
      //
      // Refusing here would take an endpoint down over a typo; counting against an undefined
      // boundary does neither, and silently behaves as if there were no limit at all — which is
      // how three declared limits came to be unenforced (#55). So: shout once, then allow, so an
      // operator has something to find instead of a control that quietly does nothing.
      if (!this.reportedMissingLimits.has(key)) {
        this.reportedMissingLimits.add(key)
        this.logger.warn(
          `No usable limit for '${key}' (limit=${String(limit)}); these requests are not rate ` +
            'limited. Check the RATE_LIMIT_* variables, and rebuild @willow/config afterwards.',
        )
      }
      return { allowed: true, remaining: 0, retryAfterSeconds: 0 }
    }

    try {
      const redisKey = `ratelimit:${key}`
      const count = await this.redis.incr(redisKey)

      if (count === 1) {
        await this.redis.expire(redisKey, windowSeconds)
      }

      if (count > limit) {
        const ttl = await this.redis.ttl(redisKey)
        return { allowed: false, remaining: 0, retryAfterSeconds: ttl > 0 ? ttl : windowSeconds }
      }

      return { allowed: true, remaining: limit - count, retryAfterSeconds: 0 }
    } catch (error) {
      // Same suppression as the connection listener: an unreachable Redis produces one of these
      // per request, and logging each one hides everything else.
      this.reportError(error as Error)
      return { allowed: true, remaining: limit, retryAfterSeconds: 0 }
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.redis.quit()
  }
}
