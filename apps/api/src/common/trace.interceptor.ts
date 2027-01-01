import {
  Injectable,
  type NestInterceptor,
  type ExecutionContext,
  type CallHandler,
} from '@nestjs/common'
import { Observable } from 'rxjs'
import { tap } from 'rxjs/operators'
import { AdminService } from '../admin/admin.service'

/**
 * HTTP trace interceptor (§51).
 *
 * Records each request as a span in the admin dashboard's ring buffer: method, path, duration,
 * and status. Backed by `AdminService.recordSpan`, which feeds the `/admin/traces` endpoint.
 *
 * This is *not* a replacement for OpenTelemetry distributed tracing — it is a lightweight
 * in-process ring buffer so the admin dashboard has something to show without an external
 * trace backend. When OTLP is configured, the full trace goes to the collector; this just
 * captures a summary for quick operational visibility.
 */
@Injectable()
export class TraceInterceptor implements NestInterceptor {
  constructor(private readonly admin: AdminService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<{ method: string; path?: string }>()
    const start = Date.now()
    const name = `${request.method} ${request.path ?? ''}`

    return next.handle().pipe(
      tap({
        next: () => {
          const duration = Date.now() - start
          this.admin.recordSpan(name, duration, 'ok')
        },
        error: () => {
          const duration = Date.now() - start
          this.admin.recordSpan(name, duration, 'error')
        },
      }),
    )
  }
}