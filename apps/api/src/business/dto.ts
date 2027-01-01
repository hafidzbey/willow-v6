import { z } from 'zod'

export const createBusinessAccountSchema = z.object({
  name: z.string().min(2).max(100),
  category: z.enum(['RETAIL', 'SERVICES', 'FNB', 'TECH', 'HEALTHCARE', 'FINANCE', 'ENTERTAINMENT', 'OTHER']),
  description: z.string().max(500).optional(),
  logoUrl: z.string().url().optional(),
  website: z.string().url().optional(),
  contactEmail: z.string().email().optional(),
  contactPhone: z.string().max(30).optional(),
  address: z.string().max(255).optional(),
  greetingMessage: z.string().max(500).optional(),
})

export type CreateBusinessAccountInput = z.infer<typeof createBusinessAccountSchema>

export const updateBusinessAccountSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  category: z.enum(['RETAIL', 'SERVICES', 'FNB', 'TECH', 'HEALTHCARE', 'FINANCE', 'ENTERTAINMENT', 'OTHER']).optional(),
  description: z.string().max(500).optional(),
  logoUrl: z.string().url().optional(),
  website: z.string().url().optional(),
  contactEmail: z.string().email().optional(),
  contactPhone: z.string().max(30).optional(),
  address: z.string().max(255).optional(),
  greetingMessage: z.string().max(500).optional(),
  verified: z.boolean().optional(),
})

export type UpdateBusinessAccountInput = z.infer<typeof updateBusinessAccountSchema>

export const listBusinessAccountsQuerySchema = z.object({
  category: z.string().optional(),
  search: z.string().optional(),
  verifiedOnly: z.enum(['true', 'false']).optional(),
})

export type ListBusinessAccountsQuery = z.infer<typeof listBusinessAccountsQuerySchema>

export const publishArticleSchema = z.object({
  title: z.string().min(3).max(200),
  summary: z.string().max(500).optional(),
  content: z.string().min(10),
  coverImageUrl: z.string().url().optional(),
  author: z.string().max(100).optional(),
  tags: z.array(z.string().max(50)).optional(),
})

export type PublishArticleInput = z.infer<typeof publishArticleSchema>

export const listArticlesQuerySchema = z.object({
  businessId: z.string().uuid().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  cursor: z.string().optional(),
})

export type ListArticlesQuery = z.infer<typeof listArticlesQuerySchema>

export const createSupportTicketSchema = z.object({
  businessId: z.string().uuid(),
  subject: z.string().min(3).max(200),
  initialMessage: z.string().min(1).max(2000),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
})

export type CreateSupportTicketInput = z.infer<typeof createSupportTicketSchema>

export const registerAgentSchema = z.object({
  agentUserId: z.string().uuid(),
})

export type RegisterAgentInput = z.infer<typeof registerAgentSchema>

export const assignAgentSchema = z.object({
  agentId: z.string().uuid(),
})

export type AssignAgentInput = z.infer<typeof assignAgentSchema>

export const sendSupportMessageSchema = z.object({
  content: z.string().min(1).max(2000),
  senderType: z.enum(['CUSTOMER', 'AGENT', 'BOT']),
})

export type SendSupportMessageInput = z.infer<typeof sendSupportMessageSchema>

export const updateTicketStatusSchema = z.object({
  status: z.enum(['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']),
  resolutionNotes: z.string().max(1000).optional(),
})

export type UpdateTicketStatusInput = z.infer<typeof updateTicketStatusSchema>

export const listSupportTicketsQuerySchema = z.object({
  businessId: z.string().uuid().optional(),
  status: z.enum(['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']).optional(),
  assignedAgentId: z.string().uuid().optional(),
})

export type ListSupportTicketsQuery = z.infer<typeof listSupportTicketsQuerySchema>
