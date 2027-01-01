import { Body, Controller, Delete, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common'
import { reportCreateSchema, type ReportCreateInput } from '@willow/types'
import { ReportsService } from './reports.service'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { ZodValidationPipe } from '../common/zod-validation.pipe'

/**
 * Reporting (ADR-0013).
 *
 * Three routes, and the shape is the point: there is no route that reads a conversation, and no
 * route that lets anyone see a report they did not file. Moderation tooling is a separate surface
 * (`P-08`), and it is not this controller.
 */
@Controller('reports')
@UseGuards(AuthGuard)
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  /**
   * Files a report.
   *
   * The body carries what the reporter chose to disclose and nothing more. The client is responsible
   * for showing that disclosure in full before sending it; the server's part is to store exactly
   * what it was given, and to refuse to accept more.
   */
  @Post()
  create(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(reportCreateSchema)) body: ReportCreateInput,
  ) {
    return this.reports.create(auth.userId, body)
  }

  /** The caller's own reports, without the disclosed evidence. */
  @Get()
  listMine(@CurrentUser() auth: AuthContext) {
    return this.reports.listMine(auth.userId)
  }

  /** Withdraws a report and destroys what was disclosed with it. */
  @Delete(':id')
  @HttpCode(200)
  withdraw(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.reports.withdraw(auth.userId, id)
  }
}
