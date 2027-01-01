import { z } from 'zod'

export const createTaskSchema = z.object({
  conversationId: z.string().uuid(),
  sourceMessageId: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(300),
  notes: z.string().optional(),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH']).default('NORMAL'),
  dueAt: z.coerce.date().optional(),
  assigneeIds: z.array(z.string().uuid()).max(20).optional(),
})

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    notes: z.string().nullable().optional(),
    priority: z.enum(['LOW', 'NORMAL', 'HIGH']).optional(),
    dueAt: z.coerce.date().nullable().optional(),
    status: z.enum(['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED']).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Tidak ada yang diubah' })

export const addAssigneeSchema = z.object({
  userId: z.string().uuid(),
})

export const addCommentSchema = z.object({
  body: z.string().trim().min(1).max(5_000),
})

export const listTasksQuerySchema = z.object({
  conversationId: z.string().uuid().optional(),
  status: z.enum(['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED']).optional(),
  assignedTo: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
})

export type CreateTaskInput = z.infer<typeof createTaskSchema>
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>
export type AddAssigneeInput = z.infer<typeof addAssigneeSchema>
export type AddCommentInput = z.infer<typeof addCommentSchema>
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>