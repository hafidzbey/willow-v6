import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  HttpCode,
  Inject,
} from '@nestjs/common'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { ZodValidationPipe } from '../common/zod-validation.pipe'
import { SocialService } from './social.service'
import {
  createMomentSchema,
  listMomentsQuerySchema,
  addMomentCommentSchema,
  publishChannelVideoSchema,
  listChannelVideosQuerySchema,
  addChannelCommentSchema,
  type CreateMomentInput,
  type ListMomentsQuery,
  type AddMomentCommentInput,
  type PublishChannelVideoInput,
  type ListChannelVideosQuery,
  type AddChannelCommentInput,
} from './dto'

@Controller('social')
@UseGuards(AuthGuard)
export class SocialController {
  constructor(@Inject(SocialService) private readonly social: SocialService) {}

  // ── 1. Moments Posts ──────────────────────────────────────────────

  @Post('moments')
  @HttpCode(201)
  async createMoment(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(createMomentSchema)) body: CreateMomentInput,
  ) {
    return this.social.createMoment(auth, body)
  }

  @Get('moments/feed')
  async listMomentsFeed(
    @CurrentUser() auth: AuthContext,
    @Query(new ZodValidationPipe(listMomentsQuerySchema)) query: ListMomentsQuery,
  ) {
    return this.social.listMomentsFeed(auth, query)
  }

  @Get('moments/:id')
  async getMoment(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.social.getMoment(auth, id)
  }

  @Delete('moments/:id')
  @HttpCode(200)
  async deleteMoment(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.social.deleteMoment(auth, id)
  }

  // ── 2. Mutual Privacy Likes & Comments ────────────────────────────

  @Post('moments/:id/like')
  @HttpCode(200)
  async toggleLike(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.social.toggleLike(auth, id)
  }

  @Post('moments/:id/comments')
  @HttpCode(201)
  async addComment(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addMomentCommentSchema)) body: AddMomentCommentInput,
  ) {
    return this.social.addComment(auth, id, body)
  }

  @Delete('moments/:id/comments/:commentId')
  @HttpCode(200)
  async deleteComment(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Param('commentId') commentId: string,
  ) {
    return this.social.deleteComment(auth, id, commentId)
  }

  // ── 3. Short-Video Channels ───────────────────────────────────────

  @Post('channels/videos')
  @HttpCode(201)
  async publishChannelVideo(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(publishChannelVideoSchema)) body: PublishChannelVideoInput,
  ) {
    return this.social.publishChannelVideo(auth, body)
  }

  @Get('channels/videos')
  async listChannelVideos(
    @CurrentUser() auth: AuthContext,
    @Query(new ZodValidationPipe(listChannelVideosQuerySchema)) query: ListChannelVideosQuery,
  ) {
    return this.social.listChannelVideos(auth, query)
  }

  @Get('channels/videos/:id')
  async getChannelVideo(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.social.getChannelVideo(auth, id)
  }

  @Post('channels/videos/:id/like')
  @HttpCode(200)
  async toggleChannelLike(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.social.toggleChannelLike(auth, id)
  }

  @Post('channels/creators/:creatorId/follow')
  @HttpCode(200)
  async toggleChannelFollow(
    @CurrentUser() auth: AuthContext,
    @Param('creatorId') creatorId: string,
  ) {
    return this.social.toggleChannelFollow(auth, creatorId)
  }

  @Post('channels/videos/:id/comments')
  @HttpCode(201)
  async addChannelComment(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addChannelCommentSchema)) body: AddChannelCommentInput,
  ) {
    return this.social.addChannelComment(auth, id, body)
  }
}
