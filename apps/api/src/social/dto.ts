import { z } from 'zod'

/**
 * P6 (Social Feed & Moments) DTO definitions.
 * WeChat-scale Moments with Mutual-Friend Privacy and Short-Video Channels.
 */

export const momentVisibilitySchema = z.enum(['ALL_FRIENDS', 'EXCEPT', 'ONLY', 'PRIVATE'])
export type MomentVisibility = z.infer<typeof momentVisibilitySchema>

export const momentTypeSchema = z.enum(['TEXT', 'PHOTO', 'VIDEO'])
export type MomentType = z.infer<typeof momentTypeSchema>

export const createMomentSchema = z.object({
  type: momentTypeSchema.default('TEXT'),
  content: z.string().max(2000).optional(),
  mediaUrls: z.array(z.string().url()).max(9).default([]),
  coverUrl: z.string().url().optional(),
  location: z.string().max(120).optional(),
  visibility: momentVisibilitySchema.default('ALL_FRIENDS'),
  excludedUserIds: z.array(z.string().uuid()).default([]),
  allowedUserIds: z.array(z.string().uuid()).default([]),
})

export type CreateMomentInput = z.infer<typeof createMomentSchema>

export const listMomentsQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  timeLimit: z.enum(['THREE_DAYS', 'SIX_MONTHS', 'ALL']).optional(),
})

export type ListMomentsQuery = z.infer<typeof listMomentsQuerySchema>

export const addMomentCommentSchema = z.object({
  content: z.string().min(1).max(500),
  replyToCommentId: z.string().uuid().optional(),
  replyToUserId: z.string().uuid().optional(),
})

export type AddMomentCommentInput = z.infer<typeof addMomentCommentSchema>

// ── Channels (Short-Video) ──────────────────────────────────────────

export const publishChannelVideoSchema = z.object({
  title: z.string().min(1).max(140),
  description: z.string().max(1000).optional(),
  videoUrl: z.string().url(),
  coverUrl: z.string().url(),
  durationSec: z.number().int().positive().max(3600).default(30),
  tags: z.array(z.string().max(32)).max(10).default([]),
  musicTitle: z.string().max(120).optional(),
  location: z.string().max(120).optional(),
})

export type PublishChannelVideoInput = z.infer<typeof publishChannelVideoSchema>

export const listChannelVideosQuerySchema = z.object({
  feedType: z.enum(['RECOMMENDED', 'FOLLOWING', 'TRENDING', 'LATEST']).default('RECOMMENDED'),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  tag: z.string().optional(),
  creatorId: z.string().uuid().optional(),
})

export type ListChannelVideosQuery = z.infer<typeof listChannelVideosQuerySchema>

export const addChannelCommentSchema = z.object({
  content: z.string().min(1).max(500),
  replyToCommentId: z.string().uuid().optional(),
})

export type AddChannelCommentInput = z.infer<typeof addChannelCommentSchema>
