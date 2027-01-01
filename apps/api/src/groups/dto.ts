import { z } from 'zod'

/**
 * Group lifecycle (§5.1 G-01, G-02, G-08).
 *
 * The limits are the column limits from the `Group` model, enforced here so a client gets a
 * validation error naming the field instead of a database error naming a constraint.
 */

/** The same ceiling `createConversationSchema` uses, so a group cannot outgrow a room. */
export const MAX_GROUP_MEMBERS = 256

export const createGroupSchema = z.object({
  name: z.string().trim().min(1).max(120),
  /**
   * The people to add at creation, not counting the creator.
   *
   * Empty is allowed: a group with one member is how a person starts one and adds people to it
   * later, and refusing that would make the client invent a two-step flow that leaves a group
   * behind if the second step never happens.
   */
  memberIds: z.array(z.string().uuid()).max(MAX_GROUP_MEMBERS - 1).default([]),
})

export const updateGroupSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    /**
     * No upload endpoint exists yet (D-01 needs object storage), so this is a pointer to a URL the
     * client already has. It is stored and returned, and the server never fetches it.
     */
    photoUrl: z.string().url().max(2048).nullable().optional(),
  })
  .refine((value) => Object.values(value).some((v) => v !== undefined), {
    message: 'Tidak ada yang diubah.',
  })

export const addGroupMembersSchema = z.object({
  userIds: z.array(z.string().uuid()).min(1).max(MAX_GROUP_MEMBERS - 2),
})

export const changeGroupRoleSchema = z.object({
  role: z.enum(['OWNER', 'ADMIN', 'MEMBER']),
})

export const listGroupsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

export type CreateGroupInput = z.infer<typeof createGroupSchema>
export type UpdateGroupInput = z.infer<typeof updateGroupSchema>
export type AddGroupMembersInput = z.infer<typeof addGroupMembersSchema>
export type ChangeGroupRoleInput = z.infer<typeof changeGroupRoleSchema>
export type ListGroupsQuery = z.infer<typeof listGroupsQuerySchema>
