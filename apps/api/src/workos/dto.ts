import { z } from 'zod'

// ── Block Editor Document Types ──────────────────────────────────────
export const blockTypeSchema = z.enum([
  'paragraph',
  'heading_1',
  'heading_2',
  'heading_3',
  'bullet_list',
  'numbered_list',
  'todo_list',
  'code_block',
  'quote',
  'callout',
  'table',
  'divider',
  'image',
  'file',
])

export type BlockType = z.infer<typeof blockTypeSchema>

export const documentBlockSchema = z.object({
  id: z.string().uuid(),
  type: blockTypeSchema,
  content: z.string().default(''),
  properties: z.record(z.unknown()).optional(),
  checked: z.boolean().optional(),
  order: z.number().int().default(0),
})

export type DocumentBlock = z.infer<typeof documentBlockSchema>

// ── Pages DTOs ───────────────────────────────────────────────────────
export const createPageSchema = z.object({
  workspaceId: z.string().uuid(),
  parentId: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(255),
  icon: z.string().max(32).optional(),
  coverUrl: z.string().url().optional(),
  blocks: z.array(documentBlockSchema).optional(),
  templateId: z.string().optional(),
  isTemplate: z.boolean().optional(),
})

export type CreatePageInput = z.infer<typeof createPageSchema>

export const updatePageSchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    icon: z.string().max(32).nullable().optional(),
    coverUrl: z.string().url().nullable().optional(),
    parentId: z.string().uuid().nullable().optional(),
    isArchived: z.boolean().optional(),
    isTemplate: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Setidaknya satu kolom harus diubah',
  })

export type UpdatePageInput = z.infer<typeof updatePageSchema>

export const updatePageBlocksSchema = z.object({
  blocks: z.array(documentBlockSchema),
})

export type UpdatePageBlocksInput = z.infer<typeof updatePageBlocksSchema>

export const createPageVersionSchema = z.object({
  title: z.string().trim().min(1).max(100).optional(),
  description: z.string().max(255).optional(),
})

export type CreatePageVersionInput = z.infer<typeof createPageVersionSchema>

export const listPagesQuerySchema = z.object({
  workspaceId: z.string().uuid(),
  parentId: z.string().uuid().optional(),
  search: z.string().optional(),
  includeArchived: z.enum(['true', 'false']).optional(),
})

export type ListPagesQuery = z.infer<typeof listPagesQuerySchema>

// ── Team Approval Types & DTOs ───────────────────────────────────────
export const approvalTypeSchema = z.enum([
  'LEAVE',
  'EXPENSE',
  'ATTENDANCE',
  'GENERAL',
])

export type ApprovalType = z.infer<typeof approvalTypeSchema>

export const approvalStatusSchema = z.enum([
  'PENDING',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
])

export type ApprovalStatus = z.infer<typeof approvalStatusSchema>

export const createApprovalSchema = z.object({
  workspaceId: z.string().uuid(),
  type: approvalTypeSchema,
  title: z.string().trim().min(2).max(255),
  reason: z.string().trim().min(1).max(2000),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  amount: z.number().positive().optional(),
  currency: z.string().length(3).default('IDR').optional(),
  attachments: z.array(z.string().url()).optional(),
  approverIds: z.array(z.string().uuid()).min(1).max(10),
  details: z.record(z.unknown()).optional(),
})

export type CreateApprovalInput = z.infer<typeof createApprovalSchema>

export const decideApprovalSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  note: z.string().max(1000).optional(),
})

export type DecideApprovalInput = z.infer<typeof decideApprovalSchema>

export const listApprovalsQuerySchema = z.object({
  workspaceId: z.string().uuid().optional(),
  type: approvalTypeSchema.optional(),
  status: approvalStatusSchema.optional(),
  applicantId: z.string().uuid().optional(),
  approverId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
})

export type ListApprovalsQuery = z.infer<typeof listApprovalsQuerySchema>
