import { z } from 'zod'

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(160),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(48)
    .regex(/^[a-z0-9-]+$/, 'Hanya huruf kecil, angka, dan tanda hubung'),
  description: z.string().trim().max(500).optional(),
})

export const inviteSchema = z.object({
  role: z.enum(['ADMIN', 'MEMBER']).default('MEMBER'),
  maxUses: z.coerce.number().int().positive().max(1_000).optional(),
  expiresInHours: z.coerce.number().int().positive().max(24 * 90).optional(),
})

export const joinSchema = z.object({ code: z.string().trim().min(4).max(32) })

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>
export type InviteInput = z.infer<typeof inviteSchema>
export type JoinInput = z.infer<typeof joinSchema>
