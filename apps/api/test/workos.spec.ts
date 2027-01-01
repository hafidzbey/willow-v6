import { describe, it, expect, beforeAll } from 'vitest'
import { WorkOSController } from '../src/workos/workos.controller'
import { WorkOSService } from '../src/workos/workos.service'
import { AuthzService } from '../src/authz/authz.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import { createTenant, prisma, resetDatabase, type TenantFixture } from './fixtures'

describe('Work OS (Pages, Block Editor, and Team Approvals)', () => {
  const db = prisma as unknown as PrismaService
  const authz = new AuthzService(db)
  const service = new WorkOSService(authz)
  const controller = new WorkOSController(service)

  let tenant: TenantFixture
  let ownerAuth: { userId: string; sessionId: string; installationId: string }
  let memberAuth: { userId: string; sessionId: string; installationId: string }
  let otherAuth: { userId: string; sessionId: string; installationId: string }

  let workspaceId: string

  beforeAll(async () => {
    await resetDatabase()
    tenant = await createTenant('WorkOSTenant')
    ownerAuth = { userId: tenant.ownerId, sessionId: 's-owner', installationId: 'install-s-owner' }
    memberAuth = { userId: tenant.memberId, sessionId: 's-member', installationId: 'install-s-member' }
    otherAuth = { userId: tenant.outsiderId, sessionId: 's-other', installationId: 'install-s-other' }
    workspaceId = tenant.workspaceId
  })

  // ── 1. Block Editor & Pages ──────────────────────────────────────────

  describe('Pages & Block Editor Documents', () => {
    let createdPageId: string

    it('creates a page with initial document blocks', async () => {
      const page = await controller.createPage(ownerAuth, {
        workspaceId,
        title: 'Project Roadmap 2026',
        icon: '🚀',
        blocks: [
          {
            id: '11111111-1111-4111-8111-111111111111',
            type: 'heading_1',
            content: 'Willow Super-App Q3 Roadmap',
            order: 0,
          },
          {
            id: '22222222-2222-4222-8222-222222222222',
            type: 'paragraph',
            content: 'Dokumen perencanaan arsitektur modul Work OS dan kolaborasi tim.',
            order: 1,
          },
          {
            id: '33333333-3333-4333-8333-333333333333',
            type: 'todo_list',
            content: 'Implementasi Block Editor backend',
            checked: true,
            order: 2,
          },
        ],
      })

      expect(page.id).toBeDefined()
      expect(page.title).toBe('Project Roadmap 2026')
      expect(page.icon).toBe('🚀')
      expect(page.workspaceId).toBe(workspaceId)
      expect(page.blocks).toHaveLength(3)
      expect(page.blocks[0]!.type).toBe('heading_1')
      expect(page.blocks[2]!.checked).toBe(true)

      createdPageId = page.id
    })

    it('creates a page from an existing template (meeting notes)', async () => {
      const templatePage = await controller.createPage(ownerAuth, {
        workspaceId,
        title: 'Weekly Standup Engineering - 17 Sept 2026',
        templateId: 'tpl-meeting-notes',
      })

      expect(templatePage.id).toBeDefined()
      expect(templatePage.title).toBe('Weekly Standup Engineering - 17 Sept 2026')
      expect(templatePage.blocks.length).toBeGreaterThan(3)
      expect(templatePage.blocks.some((b) => b.content.includes('Notula Rapat Tim'))).toBe(true)
    })

    it('lists workspace pages and supports keyword search', async () => {
      const allPages = await controller.listPages(ownerAuth, { workspaceId })
      expect(allPages.length).toBeGreaterThanOrEqual(2)

      const searchResults = await controller.listPages(ownerAuth, {
        workspaceId,
        search: 'Roadmap',
      })
      expect(searchResults.length).toBe(1)
      expect(searchResults[0]!.title).toBe('Project Roadmap 2026')
    })

    it('gets a page by ID', async () => {
      const page = await controller.getPage(memberAuth, createdPageId)
      expect(page.id).toBe(createdPageId)
      expect(page.title).toBe('Project Roadmap 2026')
    })

    it('updates page metadata (title, icon, cover)', async () => {
      const updated = await controller.updatePage(memberAuth, createdPageId, {
        title: 'Project Roadmap 2026 (Updated)',
        icon: '⭐',
      })

      expect(updated.title).toBe('Project Roadmap 2026 (Updated)')
      expect(updated.icon).toBe('⭐')
    })

    it('updates page blocks and captures version history snapshot', async () => {
      const updated = await controller.updatePageBlocks(memberAuth, createdPageId, {
        blocks: [
          {
            id: '11111111-1111-4111-8111-111111111111',
            type: 'heading_1',
            content: 'Willow Super-App Q3 Roadmap - Final',
            order: 0,
          },
          {
            id: '44444444-4444-4444-8444-444444444444',
            type: 'callout',
            content: 'Status: Rilis Produksi',
            order: 1,
          },
        ],
      })

      expect(updated.blocks).toHaveLength(2)
      expect(updated.blocks[1]!.type).toBe('callout')

      const versions = await controller.listVersions(ownerAuth, createdPageId)
      expect(versions.length).toBeGreaterThanOrEqual(1)
      expect(versions[0]!.blocks.length).toBeGreaterThanOrEqual(2)
    })

    it('creates manual named snapshot version and restores it', async () => {
      const newVersion = await controller.createVersion(ownerAuth, createdPageId, {
        title: 'Snapshot Sebelum Review Direksi',
        description: 'Arsip versi dokumen sebelum presentasi.',
      })

      expect(newVersion.id).toBeDefined()
      expect(newVersion.title).toBe('Snapshot Sebelum Review Direksi')

      // Modify current blocks
      await controller.updatePageBlocks(ownerAuth, createdPageId, {
        blocks: [
          {
            id: '55555555-5555-4555-8555-555555555555',
            type: 'paragraph',
            content: 'Draf baru sementara',
            order: 0,
          },
        ],
      })

      // Restore to earlier snapshot
      const restored = await controller.restoreVersion(ownerAuth, createdPageId, newVersion.id)
      expect(restored.blocks).toEqual(newVersion.blocks)
    })

    it('supports hierarchical parent-child page nesting', async () => {
      const childPage = await controller.createPage(ownerAuth, {
        workspaceId,
        parentId: createdPageId,
        title: 'Sub-page: Frontend Specs',
      })

      expect(childPage.parentId).toBe(createdPageId)

      const tree = await controller.listPages(ownerAuth, {
        workspaceId,
        parentId: createdPageId,
      })

      expect(tree.some((p) => p.id === childPage.id)).toBe(true)
    })

    it('rejects access from non-workspace members', async () => {
      await expect(controller.getPage(otherAuth, createdPageId)).rejects.toThrow()
    })
  })

  // ── 2. Team Approvals (Leave, Expense, Attendance, General) ───────────

  describe('Team Approvals (WeCom-style workflow)', () => {
    let leaveApprovalId: string
    let expenseApprovalId: string

    it('submits a leave approval request', async () => {
      const leave = await controller.createApproval(memberAuth, {
        workspaceId,
        type: 'LEAVE',
        title: 'Pengajuan Cuti Tahunan',
        reason: 'Acara keluarga di Bandung.',
        startDate: '2026-10-01T08:00:00Z',
        endDate: '2026-10-03T17:00:00Z',
        approverIds: [tenant.ownerId],
      })

      expect(leave.id).toBeDefined()
      expect(leave.type).toBe('LEAVE')
      expect(leave.status).toBe('PENDING')
      expect(leave.steps).toHaveLength(1)
      expect(leave.steps[0]!.approverId).toBe(tenant.ownerId)
      expect(leave.steps[0]!.status).toBe('PENDING')

      leaveApprovalId = leave.id
    })

    it('submits an expense reimbursement approval request with attachments', async () => {
      const expense = await controller.createApproval(memberAuth, {
        workspaceId,
        type: 'EXPENSE',
        title: 'Reimbursement Pembelian Server & Hosting AWS',
        reason: 'Pembayaran tagihan cloud infrastructure development cluster.',
        amount: 2500000,
        currency: 'IDR',
        attachments: ['https://cdn.willow.app/receipts/aws-inv-202609.pdf'],
        approverIds: [tenant.ownerId],
      })

      expect(expense.id).toBeDefined()
      expect(expense.type).toBe('EXPENSE')
      expect(expense.amount).toBe(2500000)
      expect(expense.currency).toBe('IDR')
      expect(expense.attachments).toHaveLength(1)

      expenseApprovalId = expense.id
    })

    it('lists approvals with filters (type, status, approver)', async () => {
      const list = await controller.listApprovals(ownerAuth, {
        workspaceId,
        status: 'PENDING',
        limit: 50,
        offset: 0,
      })

      expect(list.total).toBeGreaterThanOrEqual(2)
      expect(list.items.some((i) => i.id === leaveApprovalId)).toBe(true)

      const leaveOnly = await controller.listApprovals(ownerAuth, {
        workspaceId,
        type: 'LEAVE',
        limit: 50,
        offset: 0,
      })
      expect(leaveOnly.items.every((i) => i.type === 'LEAVE')).toBe(true)
    })

    it('approves a request by designated approver', async () => {
      const decided = await controller.decideApproval(ownerAuth, leaveApprovalId, {
        decision: 'APPROVED',
        note: 'Disetujui, selamat berlibur.',
      })

      expect(decided.status).toBe('APPROVED')
      expect(decided.steps[0]!.status).toBe('APPROVED')
      expect(decided.steps[0]!.note).toBe('Disetujui, selamat berlibur.')
      expect(decided.steps[0]!.decidedAt).toBeDefined()
    })

    it('rejects an expense approval request', async () => {
      const decided = await controller.decideApproval(ownerAuth, expenseApprovalId, {
        decision: 'REJECTED',
        note: 'Mohon lampirkan faktur pajak resmi perusahaan.',
      })

      expect(decided.status).toBe('REJECTED')
      expect(decided.steps[0]!.status).toBe('REJECTED')
      expect(decided.steps[0]!.note).toContain('faktur pajak')
    })

    it('allows applicant to cancel their own pending approval', async () => {
      const attendance = await controller.createApproval(memberAuth, {
        workspaceId,
        type: 'ATTENDANCE',
        title: 'Koreksi Absensi Lupa Clock-out',
        reason: 'Lembur di kantor sampai jam 21:00.',
        approverIds: [tenant.ownerId],
      })

      const cancelled = await controller.cancelApproval(memberAuth, attendance.id)
      expect(cancelled.status).toBe('CANCELLED')
    })

    it('returns workspace approval summary metrics', async () => {
      const summary = await controller.getApprovalSummary(ownerAuth, workspaceId)
      expect(summary).toBeDefined()
      expect(summary.approvedCount).toBeGreaterThanOrEqual(1)
      expect(summary.rejectedCount).toBeGreaterThanOrEqual(1)
      expect(summary.byType.leave).toBeGreaterThanOrEqual(1)
      expect(summary.byType.expense).toBeGreaterThanOrEqual(1)
    })
  })
})
