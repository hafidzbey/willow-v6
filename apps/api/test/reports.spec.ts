import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { env } from '@willow/config'
import { ReportsService } from '../src/reports/reports.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import { createTenant, createUser, prisma, resetDatabase, type TenantFixture } from './fixtures'

/**
 * `I-10` — reporting. **HIGH**, M3, and until this file it was `NONE`: no model, no route.
 *
 * ADR-0013 is the specification, and it defines a report as a **user-initiated disclosure** — the
 * only path by which content reaches the service. Three of its promises are the ones that would fail
 * silently, so they are what these tests assert:
 *
 *   1. The server holds **what the reporter chose to send, and nothing else**.
 *   2. Withdrawal **destroys the evidence**. A revocation leaving the content in place is a flag.
 *   3. The **audit trail is not a second copy** of the evidence — otherwise withdrawal cannot reach
 *      it, and a "revoked" disclosure survives in the log forever.
 *
 * The third is the one nobody writes a test for until it matters, so the test for it searches the
 * whole audit table for the disclosed string rather than checking a field.
 *
 * This is the surface that makes moderation compatible with end-to-end encryption, which is why it
 * could be built before the protocol decision: the evidence arrives from the device holding the key.
 */

const service = new ReportsService(prisma as unknown as PrismaService)

/** Distinctive enough that finding it anywhere is unambiguous. */
const DISCLOSED_SECRET = 'the-quarrelling-couple-text-that-must-not-survive-withdrawal'

const disclosed = (payload = DISCLOSED_SECRET) => [
  { kind: 'MESSAGE' as const, payload, messageId: '00000000-0000-4000-8000-000000000001' },
]

let tenant: TenantFixture

/**
 * A user who is a member of the tenant's conversation.
 *
 * Reporting inside a room requires being in it, and the first draft of this file forgot that: new
 * users were handed the tenant's conversation id and the service refused them, correctly. The helper
 * exists so the fixture and the requirement cannot drift apart again.
 */
async function createMember(name: string): Promise<string> {
  const userId = await createUser(name)
  await prisma.conversationMember.create({
    data: { conversationId: tenant.conversationId, userId },
  })
  return userId
}

beforeAll(async () => {
  await resetDatabase()
  tenant = await createTenant('Report')
})

afterAll(async () => {
  await resetDatabase()
  await prisma.$disconnect()
})

describe('I-10 — filing a report', () => {
  it('files one, and sets the retention period from policy rather than from the caller', async () => {
    const filed = await service.create(tenant.memberId, {
      reason: 'HARASSMENT',
      note: 'Repeated unwanted messages',
      conversationId: tenant.conversationId,
      disclosedItems: disclosed(),
    })

    expect(filed.state).toBe('OPEN')
    expect(filed.itemCount).toBe(1)

    // Policy, not input. A caller able to choose this could keep evidence indefinitely, or discard
    // it before moderation saw it.
    const expected = new Date(filed.receivedAt).getTime() + env().REPORT_RETENTION_DAYS * 86_400_000
    expect(new Date(filed.retentionExpiresAt).getTime()).toBe(expected)
  })

  it('refuses a report that names neither a conversation nor an account', async () => {
    await expect(
      service.create(tenant.memberId, { reason: 'SPAM', disclosedItems: disclosed() }),
    ).rejects.toMatchObject({ code: 'REPORT_TARGET_REQUIRED' })
  })

  it('accepts a report about an account with no conversation', async () => {
    const subject = await createUser('Subject')

    const filed = await service.create(tenant.memberId, {
      reason: 'IMPERSONATION',
      subjectUserId: subject,
      disclosedItems: disclosed(),
    })

    expect(filed.state).toBe('OPEN')
  })

  it('refuses a room the reporter is not in, indistinguishably from a room that does not exist', async () => {
    // The outsider is in no conversation in this tenant. The refusal must be the same shape as the
    // room being unknown, or the endpoint becomes a way to probe which ids are real (§13.2 IDOR).
    const notAMember = await service
      .create(tenant.outsiderId, {
        reason: 'SPAM',
        conversationId: tenant.conversationId,
        disclosedItems: disclosed(),
      })
      .catch((error: { code: string }) => error)

    const doesNotExist = await service
      .create(tenant.memberId, {
        reason: 'SPAM',
        conversationId: '00000000-0000-4000-8000-0000000000ff',
        disclosedItems: disclosed(),
      })
      .catch((error: { code: string }) => error)

    expect((notAMember as { code: string }).code).toBe('NOT_FOUND')
    expect((doesNotExist as { code: string }).code).toBe('NOT_FOUND')
  })
})

describe('I-10 — a reporter sees their own reports, and nobody else’s', () => {
  it('lists the caller’s reports and omits the disclosed evidence', async () => {
    const reporter = await createMember('Lister')
    await service.create(reporter, {
      reason: 'SCAM',
      conversationId: tenant.conversationId,
      disclosedItems: disclosed(),
    })

    const mine = await service.listMine(reporter)

    expect(mine).toHaveLength(1)
    expect(mine[0]?.reason).toBe('SCAM')
    // A list has no use for the evidence, and returning it would spread the disclosure to every
    // screen that renders the list.
    expect(mine[0]).not.toHaveProperty('disclosedItems')
  })

  it('does not list another account’s reports', async () => {
    const reporter = await createMember('OnlyMine')
    const bystander = await createUser('Bystander')
    await service.create(reporter, {
      reason: 'VIOLENCE',
      conversationId: tenant.conversationId,
      disclosedItems: disclosed(),
    })

    expect(await service.listMine(bystander)).toEqual([])
  })

  it('does not let another account withdraw a report, and leaves it intact', async () => {
    const reporter = await createMember('Owner')
    const other = await createUser('Other')
    const filed = await service.create(reporter, {
      reason: 'HARASSMENT',
      conversationId: tenant.conversationId,
      disclosedItems: disclosed(),
    })

    await expect(service.withdraw(other, filed.id)).rejects.toMatchObject({ code: 'NOT_FOUND' })

    const row = await prisma.report.findUnique({ where: { id: filed.id } })
    expect(row?.state).toBe('OPEN')
    expect(row?.disclosedItems).not.toBeNull()
  })
})

describe('I-10 — withdrawal destroys the evidence', () => {
  it('removes the disclosed items, not just the state', async () => {
    const reporter = await createMember('Withdrawer')
    const filed = await service.create(reporter, {
      reason: 'SEXUAL_CONTENT',
      conversationId: tenant.conversationId,
      disclosedItems: disclosed(),
    })

    const withdrawn = await service.withdraw(reporter, filed.id)
    expect(withdrawn.state).toBe('WITHDRAWN')

    const row = await prisma.report.findUnique({
      where: { id: filed.id },
      select: { state: true, disclosedItems: true, itemCount: true, withdrawnAt: true },
    })

    // `null` in the column, not an empty array: the row must hold no evidence at all, so that no
    // later query can find a fragment of what was disclosed.
    expect(row?.state).toBe('WITHDRAWN')
    expect(row?.disclosedItems).toBeNull()
    expect(row?.itemCount).toBe(0)
    expect(row?.withdrawnAt).not.toBeNull()
  })

  it('keeps the fact that a report was filed, so the withdrawal stays auditable', async () => {
    const reporter = await createMember('AuditedWithdrawal')
    const filed = await service.create(reporter, {
      reason: 'SPAM',
      conversationId: tenant.conversationId,
      disclosedItems: disclosed(),
    })
    await service.withdraw(reporter, filed.id)

    const filedEntry = await prisma.auditLog.findMany({
      where: { actorId: reporter, action: 'reports.filed', subjectId: filed.id },
    })
    const withdrawnEntry = await prisma.auditLog.findMany({
      where: { actorId: reporter, action: 'reports.withdrawn', subjectId: filed.id },
    })

    expect(filedEntry).toHaveLength(1)
    expect(withdrawnEntry).toHaveLength(1)
    // The row survives as WITHDRAWN, which is what makes this a revocation rather than a deletion
    // that hides that anything happened.
    expect(await prisma.report.count({ where: { id: filed.id } })).toBe(1)
  })

  it('is idempotent, like revoking contact consent', async () => {
    const reporter = await createMember('DoubleWithdraw')
    const filed = await service.create(reporter, {
      reason: 'SPAM',
      conversationId: tenant.conversationId,
      disclosedItems: disclosed(),
    })

    const first = await service.withdraw(reporter, filed.id)
    const second = await service.withdraw(reporter, filed.id)

    expect(first.state).toBe('WITHDRAWN')
    expect(second.state).toBe('WITHDRAWN')
  })
})

describe('I-10 — the audit trail is not a second copy of the evidence', () => {
  it('never writes the disclosed payload into the audit log', async () => {
    const reporter = await createMember('AuditLeak')
    const filed = await service.create(reporter, {
      reason: 'SCAM',
      conversationId: tenant.conversationId,
      disclosedItems: disclosed(),
    })
    await service.withdraw(reporter, filed.id)

    // Searched across the whole table rather than field by field, because the failure this guards
    // against is someone adding the items to a metadata blob for "context". An audit entry carrying
    // the evidence would survive the withdrawal that is supposed to remove it.
    const allEntries = await prisma.auditLog.findMany({ where: { actorId: reporter } })
    const serialised = JSON.stringify(allEntries)

    expect(allEntries.length).toBeGreaterThan(0)
    expect(serialised).not.toContain(DISCLOSED_SECRET)
    expect(serialised).not.toContain('payload')

    // The count, which is what an audit trail is for, is present.
    const withdrawnEntry = allEntries.find((entry) => entry.action === 'reports.withdrawn')
    expect(withdrawnEntry?.metadata).toMatchObject({ clearedItems: 1 })
  })
})
