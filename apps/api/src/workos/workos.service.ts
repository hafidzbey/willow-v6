import { Injectable, Logger } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import { AuthzService, type Actor } from '../authz/authz.service'
import { Errors } from '../common/errors'
import type {
  CreatePageInput,
  UpdatePageInput,
  UpdatePageBlocksInput,
  CreatePageVersionInput,
  ListPagesQuery,
  CreateApprovalInput,
  DecideApprovalInput,
  ListApprovalsQuery,
  DocumentBlock,
} from './dto'

export interface WorkOSPage {
  id: string
  workspaceId: string
  parentId: string | null
  title: string
  icon: string | null
  coverUrl: string | null
  isTemplate: boolean
  isArchived: boolean
  createdById: string
  lastEditedById: string
  createdAt: string
  updatedAt: string
  blocks: DocumentBlock[]
}

export interface PageVersion {
  id: string
  pageId: string
  title: string
  description: string | null
  versionNumber: number
  blocks: DocumentBlock[]
  createdById: string
  createdAt: string
}

export interface ApprovalStep {
  id: string
  approvalId: string
  approverId: string
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
  note: string | null
  decidedAt: string | null
}

export interface TeamApproval {
  id: string
  workspaceId: string
  applicantId: string
  type: 'LEAVE' | 'EXPENSE' | 'ATTENDANCE' | 'GENERAL'
  title: string
  reason: string
  startDate: string | null
  endDate: string | null
  amount: number | null
  currency: string
  attachments: string[]
  details: Record<string, unknown>
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'
  steps: ApprovalStep[]
  createdAt: string
  updatedAt: string
}

export interface ApprovalSummary {
  pendingCount: number
  approvedCount: number
  rejectedCount: number
  byType: {
    leave: number
    expense: number
    attendance: number
    general: number
  }
}

@Injectable()
export class WorkOSService {
  private readonly logger = new Logger(WorkOSService.name)

  // In-memory repositories for Work OS Pages, Block Editor documents, versions, and Team Approvals
  private readonly pages = new Map<string, WorkOSPage>()
  private readonly pageVersions = new Map<string, PageVersion[]>() // pageId -> versions
  private readonly approvals = new Map<string, TeamApproval>()

  constructor(private readonly authz: AuthzService) {
    this.seedTemplates()
  }

  private seedTemplates() {
    const templateId = 'tpl-meeting-notes'
    const defaultWorkspaceId = '00000000-0000-0000-0000-000000000000'
    const systemUserId = '00000000-0000-0000-0000-000000000001'

    const meetingTemplate: WorkOSPage = {
      id: templateId,
      workspaceId: defaultWorkspaceId,
      parentId: null,
      title: 'Template: Notula Rapat Tim (Meeting Notes)',
      icon: '📝',
      coverUrl: null,
      isTemplate: true,
      isArchived: false,
      createdById: systemUserId,
      lastEditedById: systemUserId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      blocks: [
        {
          id: randomUUID(),
          type: 'heading_1',
          content: 'Notula Rapat Tim',
          order: 0,
        },
        {
          id: randomUUID(),
          type: 'callout',
          content: 'Agenda rapat, peserta hadir, keputusan, dan tindak lanjut (Action Items).',
          order: 1,
        },
        {
          id: randomUUID(),
          type: 'heading_2',
          content: 'Daftar Hadir & Waktu',
          order: 2,
        },
        {
          id: randomUUID(),
          type: 'bullet_list',
          content: 'Peserta: Tim Engineering, Product Manager, Designer',
          order: 3,
        },
        {
          id: randomUUID(),
          type: 'heading_2',
          content: 'Keputusan Utama',
          order: 4,
        },
        {
          id: randomUUID(),
          type: 'bullet_list',
          content: 'Fitur Work OS dirilis pada iterasi P4.',
          order: 5,
        },
        {
          id: randomUUID(),
          type: 'heading_2',
          content: 'Action Items (Tugas Lanjutan)',
          order: 6,
        },
        {
          id: randomUUID(),
          type: 'todo_list',
          content: 'Implementasi API Work OS Pages & Approvals',
          checked: true,
          order: 7,
        },
        {
          id: randomUUID(),
          type: 'todo_list',
          content: 'Verifikasi unit tests dan integrasi mobile client',
          checked: false,
          order: 8,
        },
      ],
    }

    this.pages.set(templateId, meetingTemplate)
  }

  // ── Pages & Block Editor Service Methods ─────────────────────────────

  async createPage(actor: Actor, input: CreatePageInput): Promise<WorkOSPage> {
    await this.authz.require(actor, 'workspace.read', {
      kind: 'workspace',
      workspaceId: input.workspaceId,
    })

    // Validate parentPage if supplied
    if (input.parentId) {
      const parent = this.pages.get(input.parentId)
      if (!parent || parent.workspaceId !== input.workspaceId || parent.isArchived) {
        throw Errors.notFound('Induk halaman')
      }
    }

    let initialBlocks: DocumentBlock[] = []

    if (input.templateId) {
      const template = this.pages.get(input.templateId)
      if (template) {
        initialBlocks = template.blocks.map((b, idx) => ({
          ...b,
          id: randomUUID(),
          order: idx,
        }))
      }
    } else if (input.blocks && input.blocks.length > 0) {
      initialBlocks = input.blocks.map((b, idx) => ({
        ...b,
        id: b.id || randomUUID(),
        order: b.order !== undefined ? b.order : idx,
      }))
    } else {
      // Default block
      initialBlocks = [
        {
          id: randomUUID(),
          type: 'paragraph',
          content: '',
          order: 0,
        },
      ]
    }

    const now = new Date().toISOString()
    const pageId = randomUUID()

    const newPage: WorkOSPage = {
      id: pageId,
      workspaceId: input.workspaceId,
      parentId: input.parentId ?? null,
      title: input.title,
      icon: input.icon ?? null,
      coverUrl: input.coverUrl ?? null,
      isTemplate: input.isTemplate ?? false,
      isArchived: false,
      createdById: actor.userId,
      lastEditedById: actor.userId,
      createdAt: now,
      updatedAt: now,
      blocks: initialBlocks,
    }

    this.pages.set(pageId, newPage)
    this.logger.log(`Work OS Page created: ${pageId} (${newPage.title}) in workspace ${newPage.workspaceId}`)

    return newPage
  }

  async listPages(actor: Actor, query: ListPagesQuery): Promise<WorkOSPage[]> {
    await this.authz.require(actor, 'workspace.read', {
      kind: 'workspace',
      workspaceId: query.workspaceId,
    })

    const includeArchived = query.includeArchived === 'true'
    const results: WorkOSPage[] = []

    for (const page of this.pages.values()) {
      if (page.workspaceId !== query.workspaceId) continue
      if (!includeArchived && page.isArchived) continue

      if (query.parentId !== undefined) {
        if (page.parentId !== query.parentId) continue
      }

      if (query.search) {
        const needle = query.search.toLowerCase()
        const titleMatch = page.title.toLowerCase().includes(needle)
        const blockMatch = page.blocks.some((b) => b.content.toLowerCase().includes(needle))
        if (!titleMatch && !blockMatch) continue
      }

      results.push(page)
    }

    return results.sort((a, b) => (a.createdAt > b.createdAt ? 1 : -1))
  }

  async getPage(actor: Actor, pageId: string): Promise<WorkOSPage> {
    const page = this.pages.get(pageId)
    if (!page) {
      throw Errors.notFound('Halaman')
    }

    await this.authz.require(actor, 'workspace.read', {
      kind: 'workspace',
      workspaceId: page.workspaceId,
    })

    return page
  }

  async updatePage(actor: Actor, pageId: string, input: UpdatePageInput): Promise<WorkOSPage> {
    const page = await this.getPage(actor, pageId)

    if (input.parentId !== undefined) {
      if (input.parentId === pageId) {
        throw Errors.actionNotAvailable('page.nest.self')
      }
      if (input.parentId !== null) {
        const parent = this.pages.get(input.parentId)
        if (!parent || parent.workspaceId !== page.workspaceId) {
          throw Errors.notFound('Induk halaman')
        }
      }
      page.parentId = input.parentId
    }

    if (input.title !== undefined) page.title = input.title
    if (input.icon !== undefined) page.icon = input.icon
    if (input.coverUrl !== undefined) page.coverUrl = input.coverUrl
    if (input.isArchived !== undefined) page.isArchived = input.isArchived
    if (input.isTemplate !== undefined) page.isTemplate = input.isTemplate

    page.lastEditedById = actor.userId
    page.updatedAt = new Date().toISOString()

    this.pages.set(pageId, page)
    return page
  }

  async updatePageBlocks(actor: Actor, pageId: string, input: UpdatePageBlocksInput): Promise<WorkOSPage> {
    const page = await this.getPage(actor, pageId)

    // Save previous snapshot version before updating if has blocks
    if (page.blocks.length > 0) {
      const versions = this.pageVersions.get(pageId) || []
      const versionNumber = versions.length + 1
      const versionSnapshot: PageVersion = {
        id: randomUUID(),
        pageId,
        title: `Versi ${versionNumber}`,
        description: `Auto snapshot sebelum edit oleh pengguna`,
        versionNumber,
        blocks: JSON.parse(JSON.stringify(page.blocks)),
        createdById: page.lastEditedById,
        createdAt: page.updatedAt,
      }
      versions.push(versionSnapshot)
      this.pageVersions.set(pageId, versions)
    }

    page.blocks = input.blocks.map((b, idx) => ({
      ...b,
      id: b.id || randomUUID(),
      order: b.order !== undefined ? b.order : idx,
    }))

    page.lastEditedById = actor.userId
    page.updatedAt = new Date().toISOString()

    this.pages.set(pageId, page)
    return page
  }

  async createVersion(actor: Actor, pageId: string, input: CreatePageVersionInput): Promise<PageVersion> {
    const page = await this.getPage(actor, pageId)
    const versions = this.pageVersions.get(pageId) || []
    const versionNumber = versions.length + 1

    const version: PageVersion = {
      id: randomUUID(),
      pageId,
      title: input.title || `Versi ${versionNumber}`,
      description: input.description ?? null,
      versionNumber,
      blocks: JSON.parse(JSON.stringify(page.blocks)),
      createdById: actor.userId,
      createdAt: new Date().toISOString(),
    }

    versions.push(version)
    this.pageVersions.set(pageId, versions)
    return version
  }

  async listVersions(actor: Actor, pageId: string): Promise<PageVersion[]> {
    await this.getPage(actor, pageId)
    return this.pageVersions.get(pageId) || []
  }

  async restoreVersion(actor: Actor, pageId: string, versionId: string): Promise<WorkOSPage> {
    const page = await this.getPage(actor, pageId)
    const versions = this.pageVersions.get(pageId) || []
    const targetVersion = versions.find((v) => v.id === versionId)

    if (!targetVersion) {
      throw Errors.notFound('Versi dokumen')
    }

    page.blocks = JSON.parse(JSON.stringify(targetVersion.blocks))
    page.lastEditedById = actor.userId
    page.updatedAt = new Date().toISOString()

    this.pages.set(pageId, page)
    return page
  }

  async deletePage(actor: Actor, pageId: string): Promise<{ success: boolean }> {
    const page = await this.getPage(actor, pageId)
    page.isArchived = true
    page.updatedAt = new Date().toISOString()
    this.pages.set(pageId, page)
    return { success: true }
  }

  // ── Team Approvals Service Methods ───────────────────────────────────

  async createApproval(actor: Actor, input: CreateApprovalInput): Promise<TeamApproval> {
    await this.authz.require(actor, 'workspace.read', {
      kind: 'workspace',
      workspaceId: input.workspaceId,
    })

    const approvalId = randomUUID()
    const now = new Date().toISOString()

    const steps: ApprovalStep[] = input.approverIds.map((approverId) => ({
      id: randomUUID(),
      approvalId,
      approverId,
      status: 'PENDING',
      note: null,
      decidedAt: null,
    }))

    const approval: TeamApproval = {
      id: approvalId,
      workspaceId: input.workspaceId,
      applicantId: actor.userId,
      type: input.type,
      title: input.title,
      reason: input.reason,
      startDate: input.startDate ?? null,
      endDate: input.endDate ?? null,
      amount: input.amount ?? null,
      currency: input.currency ?? 'IDR',
      attachments: input.attachments ?? [],
      details: input.details ?? {},
      status: 'PENDING',
      steps,
      createdAt: now,
      updatedAt: now,
    }

    this.approvals.set(approvalId, approval)
    this.logger.log(`Team approval request created: ${approvalId} [${approval.type}] by ${actor.userId}`)

    return approval
  }

  async listApprovals(actor: Actor, query: ListApprovalsQuery): Promise<{ items: TeamApproval[]; total: number }> {
    if (query.workspaceId) {
      await this.authz.require(actor, 'workspace.read', {
        kind: 'workspace',
        workspaceId: query.workspaceId,
      })
    }

    const filtered: TeamApproval[] = []

    for (const item of this.approvals.values()) {
      if (query.workspaceId && item.workspaceId !== query.workspaceId) continue
      if (query.type && item.type !== query.type) continue
      if (query.status && item.status !== query.status) continue
      if (query.applicantId && item.applicantId !== query.applicantId) continue
      if (query.approverId && !item.steps.some((s) => s.approverId === query.approverId)) continue

      filtered.push(item)
    }

    filtered.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))

    const offset = query.offset || 0
    const limit = query.limit || 50
    const paged = filtered.slice(offset, offset + limit)

    return {
      items: paged,
      total: filtered.length,
    }
  }

  async getApproval(actor: Actor, id: string): Promise<TeamApproval> {
    const item = this.approvals.get(id)
    if (!item) {
      throw Errors.notFound('Pengajuan persetujuan')
    }

    await this.authz.require(actor, 'workspace.read', {
      kind: 'workspace',
      workspaceId: item.workspaceId,
    })

    return item
  }

  async decideApproval(actor: Actor, id: string, input: DecideApprovalInput): Promise<TeamApproval> {
    const approval = await this.getApproval(actor, id)

    if (approval.status !== 'PENDING') {
      throw Errors.actionNotAvailable('approval.alreadyDecided')
    }

    // Find step for this actor
    const userStep = approval.steps.find((s) => s.approverId === actor.userId)

    // Check if actor has permission to decide approval
    const decisionAuth = await this.authz.check(actor, 'approval.decide', {
      kind: 'workspace',
      workspaceId: approval.workspaceId,
    })

    if (!userStep && !decisionAuth.allowed) {
      throw Errors.forbidden()
    }

    const now = new Date().toISOString()

    if (userStep) {
      userStep.status = input.decision
      userStep.note = input.note ?? null
      userStep.decidedAt = now
    }

    // Evaluate overall status: if any rejected -> REJECTED; if all approved -> APPROVED
    if (input.decision === 'REJECTED') {
      approval.status = 'REJECTED'
    } else {
      const allApproved = approval.steps.every((s) => s.status === 'APPROVED')
      if (allApproved || decisionAuth.allowed) {
        approval.status = 'APPROVED'
      }
    }

    approval.updatedAt = now
    this.approvals.set(id, approval)
    this.logger.log(`Team approval ${id} decided: ${input.decision} by ${actor.userId}`)

    return approval
  }

  async cancelApproval(actor: Actor, id: string): Promise<TeamApproval> {
    const approval = await this.getApproval(actor, id)

    if (approval.applicantId !== actor.userId) {
      throw Errors.forbidden()
    }

    if (approval.status !== 'PENDING') {
      throw Errors.actionNotAvailable('approval.cannotCancel')
    }

    approval.status = 'CANCELLED'
    approval.updatedAt = new Date().toISOString()
    this.approvals.set(id, approval)

    return approval
  }

  async getApprovalSummary(actor: Actor, workspaceId: string): Promise<ApprovalSummary> {
    await this.authz.require(actor, 'workspace.read', {
      kind: 'workspace',
      workspaceId,
    })

    let pendingCount = 0
    let approvedCount = 0
    let rejectedCount = 0
    const byType = {
      leave: 0,
      expense: 0,
      attendance: 0,
      general: 0,
    }

    for (const item of this.approvals.values()) {
      if (item.workspaceId !== workspaceId) continue

      if (item.status === 'PENDING') pendingCount++
      if (item.status === 'APPROVED') approvedCount++
      if (item.status === 'REJECTED') rejectedCount++

      if (item.type === 'LEAVE') byType.leave++
      if (item.type === 'EXPENSE') byType.expense++
      if (item.type === 'ATTENDANCE') byType.attendance++
      if (item.type === 'GENERAL') byType.general++
    }

    return {
      pendingCount,
      approvedCount,
      rejectedCount,
      byType,
    }
  }
}
