import { Controller, Get } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { RateLimitService } from '../auth/rate-limit.service'

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rateLimit: RateLimitService,
  ) {}

  /** Liveness — the process is up. Deliberately touches nothing else. */
  @Get()
  live(): { status: 'ok' } {
    return { status: 'ok' }
  }

  /**
   * Readiness — the process can actually serve traffic.
   *
   * Reports per-dependency status rather than a bare boolean, so an operator sees *which*
   * dependency is down without reading logs (§51).
   */
  @Get('ready')
  async ready(): Promise<{ status: 'ok' | 'degraded'; checks: Record<string, string> }> {
    const checks: Record<string, string> = {}

    try {
      await this.prisma.$queryRaw`SELECT 1`
      checks.database = 'ok'
    } catch (error) {
      checks.database = `failed: ${(error as Error).message}`
    }

    // Redis failing open is a degradation, not an outage — rate limiting stops being enforced
    // but sign-in still works. Reporting it distinctly is what lets an operator tell the
    // difference (§10.3).
    checks.rateLimiting = this.rateLimit.isEnforcing ? 'ok' : 'degraded: redis unavailable'

    const status = checks.database === 'ok' ? 'ok' : 'degraded'
    return { status, checks }
  }
}
