import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
  Optional,
} from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import type { Actor } from '../authz/authz.service'
import { PrismaService } from '../prisma/prisma.service'
import type {
  CreateMomentInput,
  ListMomentsQuery,
  AddMomentCommentInput,
  PublishChannelVideoInput,
  ListChannelVideosQuery,
  AddChannelCommentInput,
  MomentVisibility,
  MomentType,
} from './dto'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface MomentAuthor {
  id: string
  displayName: string
  username: string | null
  avatarUrl: string | null
}

export interface MomentLike {
  userId: string
  displayName: string
  createdAt: string
}

export interface MomentComment {
  id: string
  userId: string
  displayName: string
  content: string
  replyToCommentId: string | null
  replyToUserId: string | null
  replyToDisplayName: string | null
  createdAt: string
}

export interface MomentPost {
  id: string
  authorId: string
  author: MomentAuthor
  type: MomentType
  content: string | null
  mediaUrls: string[]
  coverUrl: string | null
  location: string | null
  visibility: MomentVisibility
  excludedUserIds: string[]
  allowedUserIds: string[]
  likes: MomentLike[]
  comments: MomentComment[]
  createdAt: string
  updatedAt: string
}

export interface ChannelVideoAuthor {
  id: string
  name: string
  handle: string
  avatarUrl: string | null
  verified: boolean
}

export interface ChannelComment {
  id: string
  userId: string
  displayName: string
  avatarUrl: string | null
  content: string
  replyToCommentId: string | null
  likeCount: number
  isLiked: boolean
  createdAt: string
}

export interface ChannelVideo {
  id: string
  creatorId: string
  creator: ChannelVideoAuthor
  title: string
  description: string | null
  videoUrl: string
  coverUrl: string
  durationSec: number
  tags: string[]
  musicTitle: string | null
  location: string | null
  likeCount: number
  commentCount: number
  shareCount: number
  isLiked: boolean
  isFollowed: boolean
  createdAt: string
  comments: ChannelComment[]
}

@Injectable()
export class SocialService {
  private readonly logger = new Logger(SocialService.name)

  // In-memory repositories for moments, likes, comments, and channels
  private readonly moments = new Map<string, MomentPost>()
  private readonly friendGraph = new Map<string, Set<string>>() // userId -> Set of friend userIds
  private readonly blockedGraph = new Map<string, Set<string>>() // blockerId -> Set of blocked userIds
  private readonly channelVideos = new Map<string, ChannelVideo>()
  private readonly channelLikes = new Map<string, Set<string>>() // videoId -> Set of userIds
  private readonly channelFollows = new Map<string, Set<string>>() // creatorId -> Set of follower userIds

  constructor(@Optional() @Inject(PrismaService) private readonly prisma?: PrismaService) {
    this.seedDefaults()
  }

  private assertActor(actor: Actor): void {
    if (!actor?.userId?.trim()) {
      throw new ForbiddenException('Authenticated user is required')
    }
  }

  // ── Friendship & Block Graph Helpers ──────────────────────────────

  /**
   * Helper to set mutual friends in test/demo environments
   */
  setFriendship(userA: string, userB: string, isFriends = true) {
    if (!this.friendGraph.has(userA)) this.friendGraph.set(userA, new Set())
    if (!this.friendGraph.has(userB)) this.friendGraph.set(userB, new Set())

    if (isFriends) {
      this.friendGraph.get(userA)!.add(userB)
      this.friendGraph.get(userB)!.add(userA)
    } else {
      this.friendGraph.get(userA)!.delete(userB)
      this.friendGraph.get(userB)!.delete(userA)
    }
  }

  /**
   * Helper to set a directed block relationship in test/demo environments
   */
  setBlocked(blockerId: string, blockedId: string, isBlocked = true) {
    if (blockerId === blockedId) return
    if (!this.blockedGraph.has(blockerId)) this.blockedGraph.set(blockerId, new Set())

    if (isBlocked) {
      this.blockedGraph.get(blockerId)!.add(blockedId)
    } else {
      this.blockedGraph.get(blockerId)!.delete(blockedId)
    }
  }

  /**
   * True when either user has blocked the other.
   */
  async isBlockedBetween(userA: string, userB: string): Promise<boolean> {
    if (!userA || !userB || userA === userB) return false

    if (
      this.blockedGraph.get(userA)?.has(userB) ||
      this.blockedGraph.get(userB)?.has(userA)
    ) {
      return true
    }

    if (this.prisma && UUID_PATTERN.test(userA) && UUID_PATTERN.test(userB)) {
      const blocked = await this.prisma.blockedUser.findFirst({
        where: {
          OR: [
            { blockerId: userA, blockedId: userB },
            { blockerId: userB, blockedId: userA },
          ],
        },
        select: { id: true },
      })
      if (blocked) return true
    }

    return false
  }

  /**
   * Check if userA and userB are mutual friends (or same user), never bypassing blocks.
   */
  async areFriends(userA: string, userB: string): Promise<boolean> {
    if (!userA || !userB) return false
    if (userA === userB) return true

    if (await this.isBlockedBetween(userA, userB)) {
      return false
    }

    // Check memory graph (must be mutual)
    if (this.friendGraph.get(userA)?.has(userB) && this.friendGraph.get(userB)?.has(userA)) {
      return true
    }

    // Check database contact table if available — requires mutual contacts so a stranger
    // cannot gain access simply by adding the victim to their own address book.
    if (this.prisma && UUID_PATTERN.test(userA) && UUID_PATTERN.test(userB)) {
      try {
        const [aHasB, bHasA] = await Promise.all([
          this.prisma.contact.findFirst({
            where: { ownerId: userA, matchedUserId: userB },
            select: { id: true },
          }),
          this.prisma.contact.findFirst({
            where: { ownerId: userB, matchedUserId: userA },
            select: { id: true },
          }),
        ])
        if (aHasB && bHasA) return true
      } catch {
        // Fail closed when contact lookup is unavailable
      }
    }

    return false
  }

  // ── 1. Moments Posts ──────────────────────────────────────────────

  async createMoment(actor: Actor, input: CreateMomentInput): Promise<MomentPost> {
    this.assertActor(actor)

    if (!input.content?.trim() && input.mediaUrls.length === 0) {
      throw new BadRequestException('Moment must have text content or media URLs')
    }

    const id = randomUUID()
    const now = new Date().toISOString()

    const author: MomentAuthor = {
      id: actor.userId,
      displayName: actor.displayName || 'Willow User',
      username: actor.username || null,
      avatarUrl: actor.photoUrl || null,
    }

    const moment: MomentPost = {
      id,
      authorId: actor.userId,
      author,
      type: input.type || 'TEXT',
      content: input.content || null,
      mediaUrls: [...(input.mediaUrls || [])],
      coverUrl: input.coverUrl || null,
      location: input.location || null,
      visibility: input.visibility || 'ALL_FRIENDS',
      excludedUserIds: [...(input.excludedUserIds || [])],
      allowedUserIds: [...(input.allowedUserIds || [])],
      likes: [],
      comments: [],
      createdAt: now,
      updatedAt: now,
    }

    this.moments.set(id, moment)
    this.logger.log(`Created moment ${id} by ${actor.userId}`)
    return {
      ...moment,
      mediaUrls: [...moment.mediaUrls],
      excludedUserIds: [...moment.excludedUserIds],
      allowedUserIds: [...moment.allowedUserIds],
      likes: [],
      comments: [],
    }
  }

  async getMoment(actor: Actor, momentId: string): Promise<MomentPost> {
    this.assertActor(actor)
    if (!momentId?.trim()) {
      throw new NotFoundException('Moment not found')
    }

    const moment = this.moments.get(momentId)
    if (!moment) {
      throw new NotFoundException('Moment not found')
    }

    // Privacy visibility check
    const canSee = await this.canViewMoment(actor.userId, moment)
    if (!canSee) {
      throw new NotFoundException('Moment not found')
    }

    // Mutual privacy filter on likes and comments
    return this.filterMomentMutualPrivacy(actor.userId, moment)
  }

  async deleteMoment(actor: Actor, momentId: string): Promise<{ success: boolean }> {
    this.assertActor(actor)
    if (!momentId?.trim()) {
      throw new NotFoundException('Moment not found')
    }

    const moment = this.moments.get(momentId)
    if (!moment) {
      throw new NotFoundException('Moment not found')
    }

    if (moment.authorId !== actor.userId) {
      // Do not leak the existence of private or hidden moments to non-viewers
      const canSee = await this.canViewMoment(actor.userId, moment)
      if (!canSee) {
        throw new NotFoundException('Moment not found')
      }
      throw new ForbiddenException('Cannot delete a moment you do not own')
    }

    this.moments.delete(momentId)
    return { success: true }
  }

  /**
   * List moments feed for authenticated user with timeline filtering and mutual privacy
   */
  async listMomentsFeed(actor: Actor, query: ListMomentsQuery): Promise<MomentPost[]> {
    this.assertActor(actor)

    const results: MomentPost[] = []
    const now = Date.now()
    const limit = query.limit || 20

    const sortedMoments = Array.from(this.moments.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )

    for (const moment of sortedMoments) {
      if (results.length >= limit) break

      // 1. Time-limit privacy check
      if (query.timeLimit === 'THREE_DAYS') {
        const diffMs = now - new Date(moment.createdAt).getTime()
        if (diffMs > 3 * 24 * 60 * 60 * 1000) continue
      } else if (query.timeLimit === 'SIX_MONTHS') {
        const diffMs = now - new Date(moment.createdAt).getTime()
        if (diffMs > 180 * 24 * 60 * 60 * 1000) continue
      }

      // 2. Visibility check
      const canSee = await this.canViewMoment(actor.userId, moment)
      if (!canSee) continue

      // 3. Mutual privacy projection
      const filtered = await this.filterMomentMutualPrivacy(actor.userId, moment)
      results.push(filtered)
    }

    return results
  }

  // ── 2. Mutual Privacy Likes & Comments ────────────────────────────

  async toggleLike(actor: Actor, momentId: string): Promise<{ isLiked: boolean; likesCount: number; moment: MomentPost }> {
    this.assertActor(actor)
    if (!momentId?.trim()) {
      throw new NotFoundException('Moment not found')
    }

    const moment = this.moments.get(momentId)
    if (!moment) {
      throw new NotFoundException('Moment not found')
    }

    const canSee = await this.canViewMoment(actor.userId, moment)
    if (!canSee) {
      throw new NotFoundException('Moment not found')
    }

    const existingIndex = moment.likes.findIndex((l) => l.userId === actor.userId)
    let isLiked = false

    if (existingIndex >= 0) {
      moment.likes.splice(existingIndex, 1)
      isLiked = false
    } else {
      moment.likes.push({
        userId: actor.userId,
        displayName: actor.displayName || 'Willow User',
        createdAt: new Date().toISOString(),
      })
      isLiked = true
    }

    moment.updatedAt = new Date().toISOString()
    const filtered = await this.filterMomentMutualPrivacy(actor.userId, moment)
    return {
      isLiked,
      likesCount: filtered.likes.length,
      moment: filtered,
    }
  }

  async addComment(actor: Actor, momentId: string, input: AddMomentCommentInput): Promise<MomentComment> {
    this.assertActor(actor)
    if (!momentId?.trim()) {
      throw new NotFoundException('Moment not found')
    }

    const moment = this.moments.get(momentId)
    if (!moment) {
      throw new NotFoundException('Moment not found')
    }

    const canSee = await this.canViewMoment(actor.userId, moment)
    if (!canSee) {
      throw new NotFoundException('Moment not found')
    }

    const isMomentAuthor = actor.userId === moment.authorId

    // Enforce mutual-friend privacy on reply targets so callers cannot probe hidden comments
    if (input.replyToCommentId) {
      const parentComment = moment.comments.find((c) => c.id === input.replyToCommentId)
      if (!parentComment) {
        throw new NotFoundException('Comment not found')
      }
      const canSeeParent =
        isMomentAuthor ||
        parentComment.userId === actor.userId ||
        (await this.areFriends(actor.userId, parentComment.userId))
      if (!canSeeParent) {
        throw new NotFoundException('Comment not found')
      }
    }

    let replyToDisplayName: string | null = null
    if (input.replyToUserId) {
      const canSeeReplyUser =
        isMomentAuthor ||
        input.replyToUserId === actor.userId ||
        (await this.areFriends(actor.userId, input.replyToUserId))
      if (canSeeReplyUser) {
        const targetUser = moment.comments.find((c) => c.userId === input.replyToUserId)
        replyToDisplayName = targetUser ? targetUser.displayName : null
      }
    }

    const comment: MomentComment = {
      id: randomUUID(),
      userId: actor.userId,
      displayName: actor.displayName || 'Willow User',
      content: input.content,
      replyToCommentId: input.replyToCommentId || null,
      replyToUserId: input.replyToUserId || null,
      replyToDisplayName,
      createdAt: new Date().toISOString(),
    }

    moment.comments.push(comment)
    moment.updatedAt = new Date().toISOString()
    return comment
  }

  async deleteComment(actor: Actor, momentId: string, commentId: string): Promise<{ success: boolean }> {
    this.assertActor(actor)
    if (!momentId?.trim()) {
      throw new NotFoundException('Moment not found')
    }
    if (!commentId?.trim()) {
      throw new NotFoundException('Comment not found')
    }

    const moment = this.moments.get(momentId)
    if (!moment) {
      throw new NotFoundException('Moment not found')
    }

    const commentIndex = moment.comments.findIndex((c) => c.id === commentId)
    const comment = commentIndex === -1 ? null : moment.comments[commentIndex]!

    const isMomentAuthor = moment.authorId === actor.userId
    const isCommentAuthor = comment !== null && comment.userId === actor.userId

    if (isMomentAuthor) {
      if (commentIndex === -1) {
        throw new NotFoundException('Comment not found')
      }
      moment.comments.splice(commentIndex, 1)
      return { success: true }
    }

    if (isCommentAuthor) {
      moment.comments.splice(commentIndex, 1)
      return { success: true }
    }

    // Caller is neither moment author nor comment author: avoid leaking existence of
    // hidden moments or non-mutual-friend comments.
    const canSeeMoment = await this.canViewMoment(actor.userId, moment)
    if (!canSeeMoment) {
      throw new NotFoundException('Moment not found')
    }

    if (!comment) {
      throw new NotFoundException('Comment not found')
    }

    const canSeeComment = await this.areFriends(actor.userId, comment.userId)
    if (!canSeeComment) {
      throw new NotFoundException('Comment not found')
    }

    throw new ForbiddenException('Not authorized to delete this comment')
  }

  // ── Privacy Helper Functions ──────────────────────────────────────

  /**
   * Evaluate whether viewerId is permitted to see a moment
   */
  private async canViewMoment(viewerId: string, moment: MomentPost): Promise<boolean> {
    // Creator can always see their own moment
    if (viewerId === moment.authorId) return true

    // Blocks always override friendship and whitelists
    if (await this.isBlockedBetween(viewerId, moment.authorId)) return false

    // Check blacklist / excluded users (deny overrides allow)
    if (moment.excludedUserIds?.includes(viewerId)) return false

    if (moment.visibility === 'PRIVATE') {
      return false
    }

    if (moment.visibility === 'ONLY') {
      if (!moment.allowedUserIds?.includes(viewerId)) return false
      return this.areFriends(viewerId, moment.authorId)
    }

    if (moment.visibility === 'EXCEPT') {
      return this.areFriends(viewerId, moment.authorId)
    }

    // ALL_FRIENDS (default)
    return this.areFriends(viewerId, moment.authorId)
  }

  /**
   * Mutual-Friend Privacy Projection (§Pilar 3 A.1)
   * User C only sees User B's likes/comments if User C and User B are mutual friends
   * (or C is B, or C is author). Non-authors never receive the author's privacy lists.
   */
  private async filterMomentMutualPrivacy(viewerId: string, moment: MomentPost): Promise<MomentPost> {
    const isAuthor = viewerId === moment.authorId

    const filteredLikes: MomentLike[] = []
    for (const like of moment.likes) {
      if (
        (isAuthor && !(await this.isBlockedBetween(viewerId, like.userId))) ||
        like.userId === viewerId ||
        (await this.areFriends(viewerId, like.userId))
      ) {
        filteredLikes.push(like)
      }
    }

    const filteredComments: MomentComment[] = []
    for (const comment of moment.comments) {
      if (
        (isAuthor && !(await this.isBlockedBetween(viewerId, comment.userId))) ||
        comment.userId === viewerId ||
        (await this.areFriends(viewerId, comment.userId))
      ) {
        filteredComments.push(comment)
      }
    }

    return {
      ...moment,
      mediaUrls: [...moment.mediaUrls],
      excludedUserIds: isAuthor ? [...moment.excludedUserIds] : [],
      allowedUserIds: isAuthor ? [...moment.allowedUserIds] : [],
      likes: filteredLikes,
      comments: filteredComments,
    }
  }

  // ── 3. Short-Video Channels ───────────────────────────────────────

  async publishChannelVideo(actor: Actor, input: PublishChannelVideoInput): Promise<ChannelVideo> {
    this.assertActor(actor)

    const id = randomUUID()
    const now = new Date().toISOString()

    const creator: ChannelVideoAuthor = {
      id: actor.userId,
      name: actor.displayName || 'Willow Creator',
      handle: actor.username ? `@${actor.username}` : `@creator_${actor.userId.slice(0, 6)}`,
      avatarUrl: actor.photoUrl || null,
      verified: true,
    }

    const video: ChannelVideo = {
      id,
      creatorId: actor.userId,
      creator,
      title: input.title,
      description: input.description || null,
      videoUrl: input.videoUrl,
      coverUrl: input.coverUrl,
      durationSec: input.durationSec || 30,
      tags: [...(input.tags || [])],
      musicTitle: input.musicTitle || null,
      location: input.location || null,
      likeCount: 0,
      commentCount: 0,
      shareCount: 0,
      isLiked: false,
      isFollowed: false,
      createdAt: now,
      comments: [],
    }

    this.channelVideos.set(id, video)
    this.logger.log(`Published channel video ${id} by ${actor.userId}`)
    return {
      ...video,
      tags: [...video.tags],
      comments: [],
    }
  }

  async listChannelVideos(actor: Actor, query: ListChannelVideosQuery): Promise<ChannelVideo[]> {
    this.assertActor(actor)

    const videos = Array.from(this.channelVideos.values())
    const limit = query.limit || 20

    let filtered = videos

    if (query.tag) {
      filtered = filtered.filter((v) => v.tags.map((t) => t.toLowerCase()).includes(query.tag!.toLowerCase()))
    }

    if (query.creatorId) {
      filtered = filtered.filter((v) => v.creatorId === query.creatorId)
    }

    if (query.feedType === 'FOLLOWING') {
      filtered = filtered.filter((v) => {
        const followers = this.channelFollows.get(v.creatorId)
        return followers && followers.has(actor.userId)
      })
    }

    // Sort by latest by default
    filtered.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

    const results: ChannelVideo[] = []
    for (const video of filtered) {
      if (results.length >= limit) break
      if (await this.isBlockedBetween(actor.userId, video.creatorId)) continue
      results.push(await this.projectChannelVideo(actor.userId, video))
    }

    return results
  }

  async getChannelVideo(actor: Actor, videoId: string): Promise<ChannelVideo> {
    this.assertActor(actor)
    if (!videoId?.trim()) {
      throw new NotFoundException('Channel video not found')
    }

    const video = this.channelVideos.get(videoId)
    if (!video) {
      throw new NotFoundException('Channel video not found')
    }

    if (await this.isBlockedBetween(actor.userId, video.creatorId)) {
      throw new NotFoundException('Channel video not found')
    }

    return this.projectChannelVideo(actor.userId, video)
  }

  async toggleChannelLike(actor: Actor, videoId: string): Promise<{ isLiked: boolean; likeCount: number }> {
    this.assertActor(actor)
    if (!videoId?.trim()) {
      throw new NotFoundException('Channel video not found')
    }

    const video = this.channelVideos.get(videoId)
    if (!video) {
      throw new NotFoundException('Channel video not found')
    }

    if (await this.isBlockedBetween(actor.userId, video.creatorId)) {
      throw new NotFoundException('Channel video not found')
    }

    if (!this.channelLikes.has(videoId)) {
      this.channelLikes.set(videoId, new Set())
    }

    const likesSet = this.channelLikes.get(videoId)!
    let isLiked = false

    if (likesSet.has(actor.userId)) {
      likesSet.delete(actor.userId)
      video.likeCount = Math.max(0, video.likeCount - 1)
      isLiked = false
    } else {
      likesSet.add(actor.userId)
      video.likeCount += 1
      isLiked = true
    }

    return { isLiked, likeCount: video.likeCount }
  }

  async toggleChannelFollow(actor: Actor, creatorId: string): Promise<{ isFollowed: boolean }> {
    this.assertActor(actor)
    if (!creatorId?.trim()) {
      throw new BadRequestException('Creator ID is required')
    }

    if (creatorId === actor.userId) {
      throw new BadRequestException('Cannot follow yourself')
    }

    if (await this.isBlockedBetween(actor.userId, creatorId)) {
      throw new NotFoundException('Creator not found')
    }

    // When backed by Prisma, refuse unknown/deleted creator IDs unless they are a known channel creator
    if (this.prisma && !this.hasChannelCreator(creatorId)) {
      if (!UUID_PATTERN.test(creatorId)) {
        throw new NotFoundException('Creator not found')
      }
      const existingUser = await this.prisma.user.findFirst({
        where: { id: creatorId, deletedAt: null },
        select: { id: true },
      })
      if (!existingUser) {
        throw new NotFoundException('Creator not found')
      }
    }

    if (!this.channelFollows.has(creatorId)) {
      this.channelFollows.set(creatorId, new Set())
    }

    const followSet = this.channelFollows.get(creatorId)!
    let isFollowed = false

    if (followSet.has(actor.userId)) {
      followSet.delete(actor.userId)
      isFollowed = false
    } else {
      followSet.add(actor.userId)
      isFollowed = true
    }

    return { isFollowed }
  }

  async addChannelComment(actor: Actor, videoId: string, input: AddChannelCommentInput): Promise<ChannelComment> {
    this.assertActor(actor)
    if (!videoId?.trim()) {
      throw new NotFoundException('Channel video not found')
    }

    const video = this.channelVideos.get(videoId)
    if (!video) {
      throw new NotFoundException('Channel video not found')
    }

    if (await this.isBlockedBetween(actor.userId, video.creatorId)) {
      throw new NotFoundException('Channel video not found')
    }

    if (input.replyToCommentId) {
      const parentComment = video.comments.find((c) => c.id === input.replyToCommentId)
      if (!parentComment || (await this.isBlockedBetween(actor.userId, parentComment.userId))) {
        throw new NotFoundException('Comment not found')
      }
    }

    const comment: ChannelComment = {
      id: randomUUID(),
      userId: actor.userId,
      displayName: actor.displayName || 'Willow User',
      avatarUrl: actor.photoUrl || null,
      content: input.content,
      replyToCommentId: input.replyToCommentId || null,
      likeCount: 0,
      isLiked: false,
      createdAt: new Date().toISOString(),
    }

    video.comments.push(comment)
    video.commentCount = video.comments.length
    return comment
  }

  private hasChannelCreator(creatorId: string): boolean {
    for (const video of this.channelVideos.values()) {
      if (video.creatorId === creatorId) return true
    }
    return false
  }

  private async projectChannelVideo(viewerId: string, video: ChannelVideo): Promise<ChannelVideo> {
    const likes = this.channelLikes.get(video.id)
    const follows = this.channelFollows.get(video.creatorId)

    const visibleComments: ChannelComment[] = []
    for (const comment of video.comments) {
      if (!(await this.isBlockedBetween(viewerId, comment.userId))) {
        visibleComments.push(comment)
      }
    }

    const hiddenCommentsCount = video.comments.length - visibleComments.length

    return {
      ...video,
      tags: [...video.tags],
      commentCount: Math.max(0, video.commentCount - hiddenCommentsCount),
      isLiked: likes ? likes.has(viewerId) : false,
      isFollowed: follows ? follows.has(viewerId) : false,
      comments: visibleComments,
    }
  }

  // ── Seeder Defaults for Demo & Exploration ────────────────────────

  private seedDefaults() {
    const user1 = '00000000-0000-0000-0000-000000000001'
    const user2 = '00000000-0000-0000-0000-000000000002'
    const user3 = '00000000-0000-0000-0000-000000000003'

    // Set user1 and user2 as friends, user1 and user3 as friends, but user2 and user3 NOT friends
    this.setFriendship(user1, user2, true)
    this.setFriendship(user1, user3, true)

    // Seed sample Moments
    const sampleMoment: MomentPost = {
      id: 'mom-demo-1',
      authorId: user1,
      author: {
        id: user1,
        displayName: 'Siti Rahma',
        username: 'siti.rahma',
        avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200',
      },
      type: 'PHOTO',
      content: 'Menikmati sore di SCBD Jakarta bersama tim Willow. Cuaca cerah sekali hari ini! ☀️☕',
      mediaUrls: [
        'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=800',
        'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=800',
      ],
      coverUrl: null,
      location: 'SCBD, Jakarta Selatan',
      visibility: 'ALL_FRIENDS',
      excludedUserIds: [],
      allowedUserIds: [],
      likes: [
        {
          userId: user2,
          displayName: 'Budi Santoso',
          createdAt: new Date(Date.now() - 3600000).toISOString(),
        },
      ],
      comments: [
        {
          id: 'comm-demo-1',
          userId: user2,
          displayName: 'Budi Santoso',
          content: 'Keren banget fotonya Bu Siti!',
          replyToCommentId: null,
          replyToUserId: null,
          replyToDisplayName: null,
          createdAt: new Date(Date.now() - 3000000).toISOString(),
        },
      ],
      createdAt: new Date(Date.now() - 7200000).toISOString(),
      updatedAt: new Date(Date.now() - 3000000).toISOString(),
    }
    this.moments.set(sampleMoment.id, sampleMoment)

    // Seed sample Short-Video Channel
    const sampleVideo: ChannelVideo = {
      id: 'vid-demo-1',
      creatorId: user1,
      creator: {
        id: user1,
        name: 'Willow Tech Lab',
        handle: '@willowtech',
        avatarUrl: 'https://assets.willow.app/branding/willow_symbol_gradient_512.png',
        verified: true,
      },
      title: 'Mengenal Fitur Moments & Mutual Privacy di Willow Super-App',
      description: 'Tutorial singkat bagaimana algoritma privasi timbal-balik bekerja menjaga percakapan keluarga & kantor.',
      videoUrl: 'https://assets.willow.app/videos/moments-intro.mp4',
      coverUrl: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800',
      durationSec: 45,
      tags: ['Tutorial', 'Tech', 'Privacy', 'WillowSuperApp'],
      musicTitle: 'Willow Lo-Fi Beats - Chill Coding',
      location: 'Jakarta, Indonesia',
      likeCount: 128,
      commentCount: 12,
      shareCount: 34,
      isLiked: false,
      isFollowed: false,
      createdAt: new Date(Date.now() - 86400000).toISOString(),
      comments: [],
    }
    this.channelVideos.set(sampleVideo.id, sampleVideo)
  }
}
