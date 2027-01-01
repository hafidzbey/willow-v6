import { Injectable, Logger } from '@nestjs/common'
import { env } from '@willow/config'
import { Prisma } from '@willow/database'
import type { ReportCreateInput } from '@willow/types'
import { PrismaService } from '../prisma/prisma.service'
import { Errors } from '../common/errors'

/**
 * Reporting (ADR-0013, §5.1).
 *
 * A report is a **user-initiated disclosure**, and it is the only way content becomes visible to the
 * service. Three properties follow from that, and they are enforced here rather than described:
 *
 *   1. **The server stores what the reporter sent, and nothing else.** `disclosedItems` is never
 *      queried, never widened, and never copied into the audit log — an audit entry carrying the
 *      evidence would survive the withdrawal that is supposed to remove it.
 *   2. **Withdrawal destroys the evidence**, not merely the state. A revocation that left the
 *      content in place would be a flag.
 *   3. **The retention period comes from policy.** A client able to choose it could keep evidence
 *      indefinitely, or discard it before moderation ever saw it.
 *
 * This is why reporting could be built before the E2EE decision, rather than after: the evidence
 * arrives from the device that holds the key. Nothing in this file reads a conversation to produce a
 * report, and no future message can arrive through this path.
 */
@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name)

  constructor(private readonly prisma: PrismaService) {}

  private get retentionDays(): number {
    return env().REPORT_RETENTION_DAYS
  }

  async create(reporterId: string, input: ReportCreateInput) {
    // A report has to point at something. Checked here rather than in the Zod schema so the refusal
    // carries a code a client can act on.
    if (!input.conversationId && !input.subjectUserId) throw Errors.reportTargetRequired()

    // A report may only name a room the reporter is actually in, and the refusal is deliberately the
    // same shape as the room not existing. Anything more specific turns the endpoint into a way to
    // probe which conversation ids are real (§13.2, IDOR/BOLA).
    if (input.conversationId) {
      const membership = await this.prisma.conversationMember.findFirst({
        where: { conversationId: input.conversationId, userId: reporterId },
        select: { id: true },
      })
      if (!membership) throw Errors.notFound('That conversation')
    }

    const receivedAt = new Date()
    const retentionExpiresAt = new Date(receivedAt.getTime() + this.retentionDays * 86_400_000)

    const report = await this.prisma.report.create({
      data: {
        reporterId,
        conversationId: input.conversationId ?? null,
        subjectUserId: input.subjectUserId ?? null,
        reason: input.reason,
        note: input.note ?? null,
        disclosedItems: input.disclosedItems as unknown as Prisma.InputJsonValue,
        itemCount: input.disclosedItems.length,
        receivedAt,
        retentionExpiresAt,
      },
      select: { id: true, state: true, itemCount: true, receivedAt: true, retentionExpiresAt: true },
    })

    // The count and the reason, never the items. An audit trail is not a second copy of the evidence,
    // and it is precisely the copy that a withdrawal could not reach.
    await this.record(reporterId, 'reports.filed', report.id, {
      reason: input.reason,
      itemCount: report.itemCount,
      conversationId: input.conversationId ?? null,
    })

    this.logger.log(
      `Report ${report.id} filed by ${reporterId}: ${input.reason}, ${report.itemCount} item(s)`,
    )

    return {
      id: report.id,
      state: report.state,
      itemCount: report.itemCount,
      receivedAt: report.receivedAt.toISOString(),
      retentionExpiresAt: report.retentionExpiresAt.toISOString(),
    }
  }

  /**
   * The reporter's own reports.
   *
   * Someone else's is neither listed nor reachable by id: `withdraw` scopes on the reporter, so a
   * report belonging to another account is indistinguishable from one that does not exist.
   */
  async listMine(reporterId: string) {
    const reports = await this.prisma.report.findMany({
      where: { reporterId },
      orderBy: { receivedAt: 'desc' },
      // `disclosedItems` is deliberately absent. A list has no use for the evidence, and returning it
      // would spread the disclosure to every screen that renders the list.
      select: {
        id: true,
        reason: true,
        state: true,
        itemCount: true,
        conversationId: true,
        subjectUserId: true,
        receivedAt: true,
        withdrawnAt: true,
        retentionExpiresAt: true,
      },
    })

    return reports.map((report) => ({
      ...report,
      receivedAt: report.receivedAt.toISOString(),
      withdrawnAt: report.withdrawnAt?.toISOString() ?? null,
      retentionExpiresAt: report.retentionExpiresAt.toISOString(),
    }))
  }

  /**
   * Withdraws a report and destroys what was disclosed with it.
   *
   * The case survives as `WITHDRAWN` so that the fact a report was filed stays auditable. That is
   * what makes withdrawal a revocation rather than a deletion that hides that anything happened.
   *
   * Idempotent, like revoking contact consent: withdrawing twice clears a field that is already
   * clear, and reports the same answer.
   */
  async withdraw(reporterId: string, reportId: string) {
    const report = await this.prisma.report.findFirst({
      where: { id: reportId, reporterId },
      select: { id: true, itemCount: true },
    })
    if (!report) throw Errors.notFound('That report')

    const withdrawnAt = new Date()
    await this.prisma.report.update({
      where: { id: report.id },
      data: {
        state: 'WITHDRAWN',
        withdrawnAt,
        // `DbNull` rather than an empty array: the row must hold no evidence at all, so that no
        // later query can find a fragment of what was disclosed.
        disclosedItems: Prisma.DbNull,
        itemCount: 0,
      },
    })

    await this.record(reporterId, 'reports.withdrawn', report.id, { clearedItems: report.itemCount })

    this.logger.log(`Report ${report.id} withdrawn by ${reporterId}; ${report.itemCount} item(s) destroyed`)

    return { id: report.id, state: 'WITHDRAWN' as const, withdrawnAt: withdrawnAt.toISOString() }
  }

  private async record(
    actorId: string,
    action: string,
    reportId: string,
    metadata: Prisma.InputJsonValue,
  ): Promise<void> {
    await this.prisma.auditLog.create({
      data: { actorId, action, subjectType: 'report', subjectId: reportId, metadata },
    })
  }
}
