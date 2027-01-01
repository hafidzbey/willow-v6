import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common'
import { env } from '@willow/config'
import type { Request } from 'express'

/**
 * Guards admin endpoints against a shared secret.
 *
 * The secret is carried as a header or query parameter so the dashboard page can make
 * authenticated XHR without cookies. The secret itself must come from a runbook or secrets
 * manager — never hardcoded.
 */
export function guardAdmin(request: Pick<Request, 'headers' | 'query'>): void {
  const configured = (env() as Record<string, unknown>).ADMIN_SECRET as string | undefined
  if (!configured) {
    throw new ServiceUnavailableException('ADMIN_SECRET is not configured')
  }

  const provided =
    (request.headers['x-admin-secret'] as string | undefined) ??
    (request.query.secret as string | undefined)

  if (!provided || provided !== configured) {
    throw new UnauthorizedException('Unauthorized — provide X-Admin-Secret header or ?secret=')
  }
}