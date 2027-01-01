import { describe, it, expect, beforeEach } from 'vitest'
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common'
import { GUARDS_METADATA } from '@nestjs/common/constants'
import { AuthGuard } from '../src/auth/auth.guard'
import { SocialService } from '../src/social/social.service'
import { SocialController } from '../src/social/social.controller'
import type { PrismaService } from '../src/prisma/prisma.service'
import {
  createMomentSchema,
  addMomentCommentSchema,
  publishChannelVideoSchema,
  addChannelCommentSchema,
} from '../src/social/dto'
import type { Actor } from '../src/authz/authz.service'
import type { AuthContext } from '../src/auth/current-user.decorator'

describe('P6 Social Feed & Moments (WeChat-Scale)', () => {
  let service: SocialService
  let controller: SocialController

  // Test Actors
  const userA: Actor & AuthContext = {
    userId: '11111111-1111-1111-1111-111111111111',
    sessionId: 'sess-a', installationId: 'install-sess-a',
    displayName: 'Alice Post Creator',
    username: 'alice',
    photoUrl: 'https://example.com/alice.png',
  }

  const userB: Actor & AuthContext = {
    userId: '22222222-2222-2222-2222-222222222222',
    sessionId: 'sess-b', installationId: 'install-sess-b',
    displayName: 'Bob Mutual Friend',
    username: 'bob',
    photoUrl: 'https://example.com/bob.png',
  }

  const userC: Actor & AuthContext = {
    userId: '33333333-3333-3333-3333-333333333333',
    sessionId: 'sess-c', installationId: 'install-sess-c',
    displayName: 'Charlie Stranger To Bob',
    username: 'charlie',
    photoUrl: 'https://example.com/charlie.png',
  }

  const userD: Actor & AuthContext = {
    userId: '44444444-4444-4444-4444-444444444444',
    sessionId: 'sess-d', installationId: 'install-sess-d',
    displayName: 'David Excluded Friend',
    username: 'david',
    photoUrl: 'https://example.com/david.png',
  }

  const userE: Actor & AuthContext = {
    userId: '55555555-5555-5555-5555-555555555555',
    sessionId: 'sess-e', installationId: 'install-sess-e',
    displayName: 'Eve Unrelated Stranger',
    username: 'eve',
    photoUrl: 'https://example.com/eve.png',
  }

  beforeEach(() => {
    service = new SocialService()
    controller = new SocialController(service)

    // Setup Friendship Graph:
    // Alice is friends with Bob, Charlie, David.
    // Bob and Charlie are NOT friends with each other.
    // Eve is a complete stranger (not friends with anyone).
    service.setFriendship(userA.userId, userB.userId, true)
    service.setFriendship(userA.userId, userC.userId, true)
    service.setFriendship(userA.userId, userD.userId, true)
    service.setFriendship(userB.userId, userC.userId, false)
  })

  // ── 1. DTO Validation Tests ───────────────────────────────────────

  describe('DTO Schemas Validation', () => {
    it('validates createMomentSchema', () => {
      expect(createMomentSchema.safeParse({}).success).toBe(true)
      expect(
        createMomentSchema.safeParse({
          type: 'PHOTO',
          content: 'Hello World',
          mediaUrls: ['https://example.com/photo.png'],
          visibility: 'ALL_FRIENDS',
        }).success,
      ).toBe(true)

      expect(
        createMomentSchema.safeParse({
          type: 'INVALID_TYPE',
        }).success,
      ).toBe(false)
    })

    it('validates publishChannelVideoSchema', () => {
      expect(
        publishChannelVideoSchema.safeParse({
          title: 'My Video',
          videoUrl: 'https://example.com/video.mp4',
          coverUrl: 'https://example.com/cover.png',
        }).success,
      ).toBe(true)

      expect(
        publishChannelVideoSchema.safeParse({
          title: '', // too short
          videoUrl: 'not-a-url',
          coverUrl: 'not-a-url',
        }).success,
      ).toBe(false)
    })

    it('validates addMomentCommentSchema & addChannelCommentSchema', () => {
      expect(addMomentCommentSchema.safeParse({ content: 'Nice picture!' }).success).toBe(true)
      expect(addMomentCommentSchema.safeParse({ content: '' }).success).toBe(false)

      expect(addChannelCommentSchema.safeParse({ content: 'Great short video!' }).success).toBe(true)
      expect(addChannelCommentSchema.safeParse({ content: '' }).success).toBe(false)
    })
  })

  // ── 2. Moments CRUD & Visibility Tests ─────────────────────────────

  describe('Moments Feed & Post Creation', () => {
    it('creates photo/video/text moments successfully', async () => {
      const textMoment = await controller.createMoment(userA, {
        type: 'TEXT',
        content: 'Sharing my thoughts today on Willow Moments!',
        mediaUrls: [],
        visibility: 'ALL_FRIENDS',
        excludedUserIds: [],
        allowedUserIds: [],
      })

      expect(textMoment.id).toBeDefined()
      expect(textMoment.authorId).toBe(userA.userId)
      expect(textMoment.type).toBe('TEXT')
      expect(textMoment.content).toContain('Sharing my thoughts')

      const photoMoment = await controller.createMoment(userA, {
        type: 'PHOTO',
        content: 'Weekend in Bali',
        mediaUrls: ['https://example.com/bali1.jpg', 'https://example.com/bali2.jpg'],
        visibility: 'ALL_FRIENDS',
        excludedUserIds: [],
        allowedUserIds: [],
      })

      expect(photoMoment.id).toBeDefined()
      expect(photoMoment.mediaUrls).toHaveLength(2)
    })

    it('rejects moment creation if both content and mediaUrls are missing', async () => {
      await expect(
        controller.createMoment(userA, {
          type: 'TEXT',
          content: '',
          mediaUrls: [],
          visibility: 'ALL_FRIENDS',
          excludedUserIds: [],
          allowedUserIds: [],
        }),
      ).rejects.toThrow()
    })

    it('allows author to delete their own moment', async () => {
      const moment = await controller.createMoment(userA, {
        type: 'TEXT',
        content: 'To be deleted',
        mediaUrls: [],
        visibility: 'ALL_FRIENDS',
        excludedUserIds: [],
        allowedUserIds: [],
      })

      const res = await controller.deleteMoment(userA, moment.id)
      expect(res.success).toBe(true)

      await expect(controller.getMoment(userA, moment.id)).rejects.toThrow('Moment not found')
    })

    it('forbids non-author from deleting someone elses moment', async () => {
      const moment = await controller.createMoment(userA, {
        type: 'TEXT',
        content: 'Alices secret moment',
        mediaUrls: [],
        visibility: 'ALL_FRIENDS',
        excludedUserIds: [],
        allowedUserIds: [],
      })

      await expect(controller.deleteMoment(userB, moment.id)).rejects.toThrow(
        'Cannot delete a moment you do not own',
      )
    })
  })

  // ── 3. Blacklist / Whitelist Visibility Tests ─────────────────────

  describe('Blacklist & Whitelist Visibility Controls', () => {
    it('hides post from excluded users when visibility is EXCEPT', async () => {
      const moment = await controller.createMoment(userA, {
        type: 'TEXT',
        content: 'Office party secret planning',
        mediaUrls: [],
        visibility: 'EXCEPT',
        excludedUserIds: [userD.userId],
        allowedUserIds: [],
      })

      // Bob can see
      const bobView = await controller.getMoment(userB, moment.id)
      expect(bobView.id).toBe(moment.id)

      // David cannot see (excluded)
      await expect(controller.getMoment(userD, moment.id)).rejects.toThrow('Moment not found')
    })

    it('shows post only to specified users when visibility is ONLY', async () => {
      const moment = await controller.createMoment(userA, {
        type: 'TEXT',
        content: 'VIP family announcement',
        mediaUrls: [],
        visibility: 'ONLY',
        excludedUserIds: [],
        allowedUserIds: [userB.userId],
      })

      // Bob is in allowed list -> can see
      const bobView = await controller.getMoment(userB, moment.id)
      expect(bobView.id).toBe(moment.id)

      // Charlie is not in allowed list -> cannot see
      await expect(controller.getMoment(userC, moment.id)).rejects.toThrow('Moment not found')
    })
  })

  // ── 4. Mutual-Friend Privacy Engine Tests (WeChat Core) ───────────

  describe('Mutual-Friend Privacy Engine (Pilar 3 A.1)', () => {
    it('User C cannot see User B comment on User A moment if B and C are NOT friends', async () => {
      // 1. User A creates moment
      const moment = await controller.createMoment(userA, {
        type: 'PHOTO',
        content: 'Morning coffee in Jakarta!',
        mediaUrls: ['https://example.com/coffee.jpg'],
        visibility: 'ALL_FRIENDS',
        excludedUserIds: [],
        allowedUserIds: [],
      })

      // 2. User B (friend of A, not C) likes and comments
      await controller.toggleLike(userB, moment.id)
      const bComment = await controller.addComment(userB, moment.id, {
        content: 'Looks delicious Alice!',
      })
      expect(bComment.id).toBeDefined()

      // 3. User A (author) sees B like and comment
      const aView = await controller.getMoment(userA, moment.id)
      expect(aView.likes.some((l) => l.userId === userB.userId)).toBe(true)
      expect(aView.comments.some((c) => c.userId === userB.userId)).toBe(true)

      // 4. User B sees their own like and comment
      const bView = await controller.getMoment(userB, moment.id)
      expect(bView.likes.some((l) => l.userId === userB.userId)).toBe(true)
      expect(bView.comments.some((c) => c.userId === userB.userId)).toBe(true)

      // 5. User C (friend of A, but NOT friend of B) views the moment:
      // USER C MUST NOT SEE USER B LIKES OR COMMENTS!
      const cView = await controller.getMoment(userC, moment.id)
      expect(cView.likes.some((l) => l.userId === userB.userId)).toBe(false)
      expect(cView.comments.some((c) => c.userId === userB.userId)).toBe(false)

      // 6. If User C comments, User A sees both, User B only sees B, User C only sees C
      await controller.addComment(userC, moment.id, {
        content: 'Alice, see you tomorrow!',
      })

      const aViewAfter = await controller.getMoment(userA, moment.id)
      expect(aViewAfter.comments).toHaveLength(2)

      const bViewAfter = await controller.getMoment(userB, moment.id)
      expect(bViewAfter.comments).toHaveLength(1)
      expect(bViewAfter.comments[0]!.userId).toBe(userB.userId)

      const cViewAfter = await controller.getMoment(userC, moment.id)
      expect(cViewAfter.comments).toHaveLength(1)
      expect(cViewAfter.comments[0]!.userId).toBe(userC.userId)

      // 7. If B and C become friends, C can now see B comments!
      service.setFriendship(userB.userId, userC.userId, true)
      const cViewMutual = await controller.getMoment(userC, moment.id)
      expect(cViewMutual.comments).toHaveLength(2)
      expect(cViewMutual.likes.some((l) => l.userId === userB.userId)).toBe(true)
    })

    it('allows comment author and moment owner to delete comments', async () => {
      const moment = await controller.createMoment(userA, {
        type: 'TEXT',
        content: 'Post with comment to delete',
        mediaUrls: [],
        visibility: 'ALL_FRIENDS',
        excludedUserIds: [],
        allowedUserIds: [],
      })

      const comment = await controller.addComment(userB, moment.id, {
        content: 'Bobs comment',
      })

      // Bob deletes his own comment
      const res = await controller.deleteComment(userB, moment.id, comment.id)
      expect(res.success).toBe(true)

      const aView = await controller.getMoment(userA, moment.id)
      expect(aView.comments).toHaveLength(0)
    })
  })

  // ── 5. Short-Video Channels (WeChat Channels) ─────────────────────

  describe('Short-Video Channels', () => {
    it('publishes and lists short videos in channels feed', async () => {
      const video = await controller.publishChannelVideo(userA, {
        title: 'Willow SuperApp 101 - Master Privacy',
        description: 'Complete walkthrough of Moments & Channels privacy',
        videoUrl: 'https://example.com/stream/v101.mp4',
        coverUrl: 'https://example.com/stream/v101_cover.jpg',
        durationSec: 60,
        tags: ['Tech', 'Privacy', 'Willow'],
        musicTitle: 'Chill Acoustic Vibes',
        location: 'Jakarta',
      })

      expect(video.id).toBeDefined()
      expect(video.creator.id).toBe(userA.userId)
      expect(video.title).toContain('Willow SuperApp 101')

      // List feed
      const list = await controller.listChannelVideos(userB, {
        feedType: 'RECOMMENDED',
        limit: 10,
      })

      expect(list.length).toBeGreaterThan(0)
      expect(list.some((v) => v.id === video.id)).toBe(true)
    })

    it('toggles like on short video and tracks counts', async () => {
      const video = await controller.publishChannelVideo(userA, {
        title: 'Tech Review #2',
        videoUrl: 'https://example.com/v2.mp4',
        coverUrl: 'https://example.com/c2.jpg',
        durationSec: 30,
        tags: ['Tech'],
      })

      // Like
      const likeRes = await controller.toggleChannelLike(userB, video.id)
      expect(likeRes.isLiked).toBe(true)
      expect(likeRes.likeCount).toBe(1)

      const videoView = await controller.getChannelVideo(userB, video.id)
      expect(videoView.isLiked).toBe(true)

      // Unlike
      const unlikeRes = await controller.toggleChannelLike(userB, video.id)
      expect(unlikeRes.isLiked).toBe(false)
      expect(unlikeRes.likeCount).toBe(0)
    })

    it('supports following creator and filtering by FOLLOWING feed', async () => {
      const video = await controller.publishChannelVideo(userA, {
        title: 'Creator Exclusive',
        videoUrl: 'https://example.com/exclusive.mp4',
        coverUrl: 'https://example.com/cover.jpg',
        durationSec: 45,
        tags: ['Exclusive'],
      })

      // Before follow -> not in FOLLOWING feed
      const beforeFollow = await controller.listChannelVideos(userB, {
        feedType: 'FOLLOWING',
        limit: 10,
      })
      expect(beforeFollow.some((v) => v.id === video.id)).toBe(false)

      // Follow creator
      const followRes = await controller.toggleChannelFollow(userB, userA.userId)
      expect(followRes.isFollowed).toBe(true)

      // After follow -> appears in FOLLOWING feed
      const afterFollow = await controller.listChannelVideos(userB, {
        feedType: 'FOLLOWING',
        limit: 10,
      })
      expect(afterFollow.some((v) => v.id === video.id)).toBe(true)
    })

    it('posts comments on short videos', async () => {
      const video = await controller.publishChannelVideo(userA, {
        title: 'Interactive Q&A Video',
        videoUrl: 'https://example.com/qa.mp4',
        coverUrl: 'https://example.com/qa.jpg',
        durationSec: 90,
        tags: ['QA'],
      })

      const comment = await controller.addChannelComment(userB, video.id, {
        content: 'Awesome tutorial! Can you cover LiveKit VoIP next?',
      })

      expect(comment.id).toBeDefined()
      expect(comment.content).toContain('LiveKit VoIP')

      const videoView = await controller.getChannelVideo(userA, video.id)
      expect(videoView.commentCount).toBe(1)
      expect(videoView.comments[0]!.content).toContain('LiveKit VoIP')
    })
  })

  // ── 6. Issue #46 Authorization & Privacy Hardening ────────────────

  describe('Issue #46 Authorization & Privacy Hardening', () => {
    it('enforces AuthGuard at the SocialController level for all 13 routes', () => {
      const guards = Reflect.getMetadata(GUARDS_METADATA, SocialController) as unknown[] | undefined
      expect(guards).toBeDefined()
      expect(guards).toContain(AuthGuard)
    })

    it('binds actor strictly to authenticated userId and strips spoofed author/creator fields', async () => {
      const parsedMoment = createMomentSchema.parse({
        type: 'TEXT',
        content: 'Authentic post',
        authorId: userB.userId,
        userId: userB.userId,
      })
      expect('authorId' in parsedMoment).toBe(false)
      expect('userId' in parsedMoment).toBe(false)

      const moment = await controller.createMoment(userA, parsedMoment)
      expect(moment.authorId).toBe(userA.userId)
      expect(moment.author.id).toBe(userA.userId)

      const parsedVideo = publishChannelVideoSchema.parse({
        title: 'Authentic video',
        videoUrl: 'https://example.com/v.mp4',
        coverUrl: 'https://example.com/c.jpg',
        creatorId: userB.userId,
        userId: userB.userId,
      })
      expect('creatorId' in parsedVideo).toBe(false)
      expect('userId' in parsedVideo).toBe(false)

      const video = await controller.publishChannelVideo(userA, parsedVideo)
      expect(video.creatorId).toBe(userA.userId)
      expect(video.creator.id).toBe(userA.userId)

      const invalidActor = { userId: '   ', sessionId: 'sess-x', installationId: 'inst-x' }
      await expect(controller.listMomentsFeed(invalidActor, { limit: 10 })).rejects.toBeInstanceOf(
        ForbiddenException,
      )
    })

    it('isolates PRIVATE moments completely from friends and strangers across read, feed, like, comment, and delete', async () => {
      const privateMoment = await controller.createMoment(userA, {
        type: 'TEXT',
        content: 'Personal journal — strictly private',
        mediaUrls: [],
        visibility: 'PRIVATE',
        excludedUserIds: [],
        // Even if allowedUserIds is populated, PRIVATE must remain strictly author-only
        allowedUserIds: [userB.userId],
      })

      // Author can view, see in feed, like, and comment
      const authorView = await controller.getMoment(userA, privateMoment.id)
      expect(authorView.id).toBe(privateMoment.id)
      const authorFeed = await controller.listMomentsFeed(userA, { limit: 50 })
      expect(authorFeed.some((m) => m.id === privateMoment.id)).toBe(true)

      const authorComment = await controller.addComment(userA, privateMoment.id, {
        content: 'Private self-note',
      })
      expect(authorComment.userId).toBe(userA.userId)

      // Friend (userB) and Stranger (userE) must never see, like, comment, or probe delete on PRIVATE moment
      for (const outsider of [userB, userE]) {
        await expect(controller.getMoment(outsider, privateMoment.id)).rejects.toBeInstanceOf(
          NotFoundException,
        )
        const feed = await controller.listMomentsFeed(outsider, { limit: 50 })
        expect(feed.some((m) => m.id === privateMoment.id)).toBe(false)

        await expect(controller.toggleLike(outsider, privateMoment.id)).rejects.toBeInstanceOf(
          NotFoundException,
        )
        await expect(
          controller.addComment(outsider, privateMoment.id, { content: 'Injected comment' }),
        ).rejects.toBeInstanceOf(NotFoundException)
        await expect(controller.deleteMoment(outsider, privateMoment.id)).rejects.toBeInstanceOf(
          NotFoundException,
        )
        await expect(
          controller.deleteComment(outsider, privateMoment.id, authorComment.id),
        ).rejects.toBeInstanceOf(NotFoundException)
      }

      // Verify private moment and its comment remain untouched
      const afterCheck = await controller.getMoment(userA, privateMoment.id)
      expect(afterCheck.likes).toHaveLength(0)
      expect(afterCheck.comments).toHaveLength(1)
    })

    it('blocks strangers from reading, liking, commenting on, or probing delete of ALL_FRIENDS and ONLY moments', async () => {
      const friendsMoment = await controller.createMoment(userA, {
        type: 'TEXT',
        content: 'Friends only update',
        mediaUrls: [],
        visibility: 'ALL_FRIENDS',
        excludedUserIds: [],
        allowedUserIds: [],
      })

      // Eve (stranger) gets 404 everywhere — never 403 or 200
      await expect(controller.getMoment(userE, friendsMoment.id)).rejects.toBeInstanceOf(NotFoundException)
      const eveFeed = await controller.listMomentsFeed(userE, { limit: 50 })
      expect(eveFeed.some((m) => m.id === friendsMoment.id)).toBe(false)
      await expect(controller.toggleLike(userE, friendsMoment.id)).rejects.toBeInstanceOf(NotFoundException)
      await expect(
        controller.addComment(userE, friendsMoment.id, { content: 'Stranger spam' }),
      ).rejects.toBeInstanceOf(NotFoundException)
      await expect(controller.deleteMoment(userE, friendsMoment.id)).rejects.toBeInstanceOf(NotFoundException)

      // ONLY moment: stranger listed in allowedUserIds still cannot access; unfriending revokes access;
      // excludedUserIds overrides allowedUserIds
      const onlyMoment = await controller.createMoment(userA, {
        type: 'TEXT',
        content: 'Close friends circle',
        mediaUrls: [],
        visibility: 'ONLY',
        excludedUserIds: [userD.userId],
        allowedUserIds: [userB.userId, userD.userId, userE.userId],
      })

      await expect(controller.getMoment(userE, onlyMoment.id)).rejects.toBeInstanceOf(NotFoundException)
      await expect(controller.getMoment(userD, onlyMoment.id)).rejects.toBeInstanceOf(NotFoundException)

      // Bob can see while friends, loses access once unfriended
      expect((await controller.getMoment(userB, onlyMoment.id)).id).toBe(onlyMoment.id)
      service.setFriendship(userA.userId, userB.userId, false)
      await expect(controller.getMoment(userB, onlyMoment.id)).rejects.toBeInstanceOf(NotFoundException)
      await expect(controller.toggleLike(userB, onlyMoment.id)).rejects.toBeInstanceOf(NotFoundException)
      await expect(
        controller.addComment(userB, onlyMoment.id, { content: 'After unfriend' }),
      ).rejects.toBeInstanceOf(NotFoundException)
    })

    it('redacts excludedUserIds and allowedUserIds for non-author viewers', async () => {
      const exceptMoment = await controller.createMoment(userA, {
        type: 'TEXT',
        content: 'Surprise party for David',
        mediaUrls: [],
        visibility: 'EXCEPT',
        excludedUserIds: [userD.userId],
        allowedUserIds: [],
      })

      const authorView = await controller.getMoment(userA, exceptMoment.id)
      expect(authorView.excludedUserIds).toEqual([userD.userId])

      const bobView = await controller.getMoment(userB, exceptMoment.id)
      expect(bobView.excludedUserIds).toEqual([])
      expect(bobView.allowedUserIds).toEqual([])

      const bobFeed = await controller.listMomentsFeed(userB, { limit: 50 })
      const bobFeedItem = bobFeed.find((m) => m.id === exceptMoment.id)
      expect(bobFeedItem?.excludedUserIds).toEqual([])

      const likeRes = await controller.toggleLike(userB, exceptMoment.id)
      expect(likeRes.moment.excludedUserIds).toEqual([])
    })

    it('enforces comment delete authorization (comment author or moment author only) without leaking hidden comments', async () => {
      const moment = await controller.createMoment(userA, {
        type: 'TEXT',
        content: 'Discussion thread',
        mediaUrls: [],
        visibility: 'ALL_FRIENDS',
        excludedUserIds: [],
        allowedUserIds: [],
      })

      const bobComment = await controller.addComment(userB, moment.id, {
        content: 'Bob opinion',
      })

      // Stranger (cannot see moment) -> 404 Moment not found
      await expect(controller.deleteComment(userE, moment.id, bobComment.id)).rejects.toBeInstanceOf(
        NotFoundException,
      )

      // Charlie (friend of Alice, NOT friend of Bob -> cannot see Bob comment) -> 404 Comment not found
      await expect(controller.deleteComment(userC, moment.id, bobComment.id)).rejects.toBeInstanceOf(
        NotFoundException,
      )

      // Once Charlie and Bob are mutual friends, Charlie sees the comment but STILL cannot delete it -> 403
      service.setFriendship(userB.userId, userC.userId, true)
      await expect(controller.deleteComment(userC, moment.id, bobComment.id)).rejects.toBeInstanceOf(
        ForbiddenException,
      )

      // Comment is still intact
      expect((await controller.getMoment(userA, moment.id)).comments).toHaveLength(1)

      // Moment author (Alice) IS authorized to moderate/delete Bob comment
      const delRes = await controller.deleteComment(userA, moment.id, bobComment.id)
      expect(delRes.success).toBe(true)
      expect((await controller.getMoment(userA, moment.id)).comments).toHaveLength(0)
    })

    it('prevents non-mutual friends from replying to or probing hidden comments', async () => {
      const moment = await controller.createMoment(userA, {
        type: 'TEXT',
        content: 'Mutual privacy reply check',
        mediaUrls: [],
        visibility: 'ALL_FRIENDS',
        excludedUserIds: [],
        allowedUserIds: [],
      })

      const bobComment = await controller.addComment(userB, moment.id, {
        content: 'Hi Alice!',
      })

      // Charlie (NOT friends with Bob) cannot reply to Bob comment ID
      await expect(
        controller.addComment(userC, moment.id, {
          content: 'Trying to probe Bob comment',
          replyToCommentId: bobComment.id,
        }),
      ).rejects.toBeInstanceOf(NotFoundException)

      // Charlie supplying replyToUserId=Bob does not leak Bob displayName
      const charlieComment = await controller.addComment(userC, moment.id, {
        content: 'Regular comment',
        replyToUserId: userB.userId,
      })
      expect(charlieComment.replyToDisplayName).toBeNull()

      // Alice (moment author) can reply to Bob comment cleanly
      const aliceReply = await controller.addComment(userA, moment.id, {
        content: 'Thanks Bob!',
        replyToCommentId: bobComment.id,
        replyToUserId: userB.userId,
      })
      expect(aliceReply.replyToDisplayName).toBe(userB.displayName)
    })

    it('enforces bidirectional blocks across Moments and Channels', async () => {
      const moment = await controller.createMoment(userA, {
        type: 'TEXT',
        content: 'Moment before block',
        mediaUrls: [],
        visibility: 'ONLY',
        excludedUserIds: [],
        allowedUserIds: [userB.userId],
      })
      const video = await controller.publishChannelVideo(userA, {
        title: 'Channel video before block',
        videoUrl: 'https://example.com/block.mp4',
        coverUrl: 'https://example.com/block.jpg',
        durationSec: 30,
        tags: ['BlockTest'],
      })
      await controller.toggleChannelFollow(userB, userA.userId)
      const bobVideoComment = await controller.addChannelComment(userB, video.id, {
        content: 'Comment before block',
      })

      // Alice blocks Bob
      service.setBlocked(userA.userId, userB.userId, true)

      // Moments: Bob loses all access even though he was in allowedUserIds & friends
      await expect(controller.getMoment(userB, moment.id)).rejects.toBeInstanceOf(NotFoundException)
      expect((await controller.listMomentsFeed(userB, { limit: 50 })).some((m) => m.id === moment.id)).toBe(false)
      await expect(controller.toggleLike(userB, moment.id)).rejects.toBeInstanceOf(NotFoundException)
      await expect(controller.addComment(userB, moment.id, { content: 'Blocked' })).rejects.toBeInstanceOf(
        NotFoundException,
      )

      // Channels: Bob cannot view, like, comment on, follow, or see Alice videos in feed
      await expect(controller.getChannelVideo(userB, video.id)).rejects.toBeInstanceOf(NotFoundException)
      expect(
        (await controller.listChannelVideos(userB, { feedType: 'FOLLOWING', limit: 50 })).some(
          (v) => v.id === video.id,
        ),
      ).toBe(false)
      await expect(controller.toggleChannelLike(userB, video.id)).rejects.toBeInstanceOf(NotFoundException)
      await expect(
        controller.addChannelComment(userB, video.id, { content: 'Blocked comment' }),
      ).rejects.toBeInstanceOf(NotFoundException)
      await expect(controller.toggleChannelFollow(userB, userA.userId)).rejects.toBeInstanceOf(NotFoundException)

      // Alice does not see blocked user Bob comment on her channel video, nor can reply to it
      const aliceVideoView = await controller.getChannelVideo(userA, video.id)
      expect(aliceVideoView.comments.some((c) => c.id === bobVideoComment.id)).toBe(false)
      expect(aliceVideoView.commentCount).toBe(0)
      await expect(
        controller.addChannelComment(userA, video.id, {
          content: 'Reply to blocked comment',
          replyToCommentId: bobVideoComment.id,
        }),
      ).rejects.toBeInstanceOf(NotFoundException)
    })

    it('prevents self-follow and validates channel follow & comment reply targets', async () => {
      await expect(controller.toggleChannelFollow(userA, userA.userId)).rejects.toBeInstanceOf(
        BadRequestException,
      )
      await expect(controller.toggleChannelFollow(userA, '   ')).rejects.toBeInstanceOf(
        BadRequestException,
      )

      const video = await controller.publishChannelVideo(userA, {
        title: 'Reply validation video',
        videoUrl: 'https://example.com/r.mp4',
        coverUrl: 'https://example.com/r.jpg',
        durationSec: 20,
        tags: [],
      })

      await expect(
        controller.addChannelComment(userB, video.id, {
          content: 'Reply to ghost comment',
          replyToCommentId: '99999999-9999-4999-8999-999999999999',
        }),
      ).rejects.toBeInstanceOf(NotFoundException)
    })

    it('requires mutual contacts in Prisma and honors Prisma blockedUser & user existence', async () => {
      const contacts: Array<{ ownerId: string; matchedUserId: string }> = [
        // One-way contact only: Eve added Alice, Alice did NOT add Eve
        { ownerId: userE.userId, matchedUserId: userA.userId },
        // Mutual contacts between Alice and Bob
        { ownerId: userA.userId, matchedUserId: userB.userId },
        { ownerId: userB.userId, matchedUserId: userA.userId },
      ]
      const blocks: Array<{ blockerId: string; blockedId: string }> = []
      const existingUsers = new Set<string>([userA.userId, userB.userId, userE.userId])

      const mockPrisma = {
        contact: {
          findFirst: async ({ where }: { where: { ownerId: string; matchedUserId: string } }) =>
            contacts.find((c) => c.ownerId === where.ownerId && c.matchedUserId === where.matchedUserId)
              ? { id: 'c1' }
              : null,
        },
        blockedUser: {
          findFirst: async ({
            where,
          }: {
            where: { OR: Array<{ blockerId: string; blockedId: string }> }
          }) =>
            blocks.find((b) =>
              where.OR.some((clause) => clause.blockerId === b.blockerId && clause.blockedId === b.blockedId),
            )
              ? { id: 'b1' }
              : null,
        },
        user: {
          findFirst: async ({ where }: { where: { id: string } }) =>
            existingUsers.has(where.id) ? { id: where.id } : null,
        },
      } as unknown as PrismaService

      const dbService = new SocialService(mockPrisma)
      const dbController = new SocialController(dbService)

      const moment = await dbController.createMoment(userA, {
        type: 'TEXT',
        content: 'DB-backed mutual friends check',
        mediaUrls: [],
        visibility: 'ALL_FRIENDS',
        excludedUserIds: [],
        allowedUserIds: [],
      })

      // Eve added Alice one-way -> MUST NOT bypass ALL_FRIENDS privacy!
      await expect(dbController.getMoment(userE, moment.id)).rejects.toBeInstanceOf(NotFoundException)

      // Bob and Alice have mutual contacts -> CAN view
      expect((await dbController.getMoment(userB, moment.id)).id).toBe(moment.id)

      // Adding a DB block immediately revokes Bob access
      blocks.push({ blockerId: userA.userId, blockedId: userB.userId })
      await expect(dbController.getMoment(userB, moment.id)).rejects.toBeInstanceOf(NotFoundException)

      // Following a non-existent creator UUID returns 404 when backed by Prisma
      await expect(
        dbController.toggleChannelFollow(userA, '99999999-9999-4999-8999-999999999999'),
      ).rejects.toBeInstanceOf(NotFoundException)

      // Following an existing, unblocked user succeeds
      expect(await dbController.toggleChannelFollow(userA, userE.userId)).toEqual({ isFollowed: true })

      // Verify NestJS DI actually resolves PrismaService (not erased by import type)
      const { Test } = await import('@nestjs/testing')
      const { PrismaService: PrismaToken } = await import('../src/prisma/prisma.service')
      const moduleRef = await Test.createTestingModule({
        controllers: [SocialController],
        providers: [SocialService, { provide: PrismaToken, useValue: mockPrisma }],
      })
        .overrideGuard(AuthGuard)
        .useValue({ canActivate: () => true })
        .compile()

      const diController = moduleRef.get(SocialController)
      const diMoment = await diController.createMoment(userA, {
        type: 'TEXT',
        content: 'NestJS DI Prisma check',
        mediaUrls: [],
        visibility: 'ALL_FRIENDS',
        excludedUserIds: [],
        allowedUserIds: [],
      })
      // Eve has only one-way contact -> refused via injected PrismaService
      await expect(diController.getMoment(userE, diMoment.id)).rejects.toBeInstanceOf(NotFoundException)
      // Unknown creator UUID -> refused via injected PrismaService
      await expect(
        diController.toggleChannelFollow(userA, '99999999-9999-4999-8999-999999999999'),
      ).rejects.toBeInstanceOf(NotFoundException)
      await moduleRef.close()
    })
  })
})

