import { Controller, Get, Req, Res } from '@nestjs/common'
import type { Request, Response } from 'express'
import { guardAdmin } from './admin-auth'
import { AdminService } from './admin.service'

/**
 * Admin/observability controller (§51).
 *
 * Serves a single-page dashboard and JSON endpoints for the dashboard's live-updating widgets.
 * Every endpoint is guarded by a shared ADMIN_SECRET — no user session required so operators
 * can reach it during an outage.
 */
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  /** The main dashboard page. */
  @Get()
  dashboard(@Req() req: Request, @Res() res: Response): void {
    guardAdmin(req)
    res.type('text/html').send(this.admin.dashboardHtml())
  }

  /** Outbox event status counts. */
  @Get('outbox')
  async outbox(@Req() req: Request, @Res() res: Response): Promise<void> {
    guardAdmin(req)
    const counts = await this.admin.outboxCounts()
    res.json({ counts })
  }

  /** Recent trace spans. */
  @Get('traces')
  traces(@Req() req: Request, @Res() res: Response): void {
    guardAdmin(req)
    const spans = this.admin.recentSpans()
    res.json({ spans })
  }

  /** System stats: connections, memory, uptime. */
  @Get('stats')
  async stats(@Req() req: Request, @Res() res: Response): Promise<void> {
    guardAdmin(req)
    const stats = await this.admin.systemStats()
    res.json(stats)
  }
}