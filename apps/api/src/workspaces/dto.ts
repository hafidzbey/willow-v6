import { z } from 'zod'

export const createWorkspaceSchema = z.object({
  organizationId: z.string().uuid(),
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(500).optional(),
  /**
   * Defaults to false. An AI Workspace is turned on deliberately, having read what it means —
   * not arrived at because that was the convenient default (§6.3).
   */
  aiEnabled: z.boolean().default(false),
})

export const updatePolicySchema = z
  .object({
    aiEnabled: z.boolean().optional(),
    onlyAdminsCanPost: z.boolean().optional(),
    readReceiptsEnabled: z.boolean().optional(),
    guestsSeeHistory: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Tidak ada yang diubah' })

export const addWorkspaceMemberSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(['ADMIN', 'MEMBER']).default('MEMBER'),
})

export const addWorkspaceGuestSchema = z.object({
  userId: z.string().uuid(),
  conversationIds: z.array(z.string().uuid()).max(100).default([]),
})

export const workspaceGuestSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  organizationId: z.string().uuid(),
  userId: z.string().uuid(),
  invitedById: z.string().uuid(),
  historyFromSeq: z.number().int().min(0).nullable(),
  conversationIds: z.array(z.string().uuid()),
  displayName: z.string(),
  username: z.string().nullable(),
  photoUrl: z.string().nullable(),
  createdAt: z.string(),
})

export const listWorkspaceGuestsResponseSchema = z.object({
  items: z.array(workspaceGuestSchema),
})

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>
export type UpdatePolicyInput = z.infer<typeof updatePolicySchema>
export type AddWorkspaceMemberInput = z.infer<typeof addWorkspaceMemberSchema>
export type AddWorkspaceGuestInput = z.infer<typeof addWorkspaceGuestSchema>
export type WorkspaceGuest = z.infer<typeof workspaceGuestSchema>
export type ListWorkspaceGuestsResponse = z.infer<typeof listWorkspaceGuestsResponseSchema>
