import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Query, UseGuards } from '@nestjs/common'
import { ConversationsService } from './conversations.service'
import { MessagesService } from './messages.service'
import {
  advanceReceiptSchema,
  createConversationSchema,
  listMessagesQuerySchema,
  sendMessageSchema,
  syncQuerySchema,
  type AdvanceReceiptInput,
  type CreateConversationInput,
  type ListMessagesQuery,
  type SendMessageInput,
  type SyncQuery,
} from './dto'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { UuidPathPipe } from '../common/uuid-path.pipe'
import { ZodValidationPipe } from '../common/zod-validation.pipe'

@Controller('conversations')
@UseGuards(AuthGuard)
export class ConversationsController {
  constructor(
    @Inject(ConversationsService) private readonly conversations: ConversationsService,
    @Inject(MessagesService) private readonly messages: MessagesService,
  ) {}

  @Get()
  list(@CurrentUser() auth: AuthContext) {
    return this.conversations.list(auth)
  }

  /** Creating a room is where its privacy mode is chosen (D-01). */
  @Post()
  @HttpCode(201)
  create(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(createConversationSchema)) body: CreateConversationInput,
  ) {
    return this.conversations.create(auth, body)
  }

  /** Single conversation detail: metadata, active participants, latest visible message, and caller cursor. */
  @Get(':id')
  getById(
    @CurrentUser() auth: AuthContext,
    @Param('id', new UuidPathPipe()) id: string,
  ) {
    return this.conversations.getById(auth, id)
  }

  /** Cursor sync. Replays only what the client is missing (§12.1). */
  @Get(':id/events')
  events(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(syncQuerySchema)) query: SyncQuery,
  ) {
    return this.conversations.events(auth, id, query.sinceSeq)
  }

  @Get(':id/messages')
  listMessages(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(listMessagesQuerySchema)) query: ListMessagesQuery,
  ) {
    return this.messages.list(auth, id, {
      ...(query.beforeSeq === undefined ? {} : { beforeSeq: query.beforeSeq }),
      limit: query.limit,
    })
  }

  /** Who is in the room, projected through the same privacy rules as a public profile. */
  @Get(':id/members')
  members(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.conversations.getMembers(auth, id)
  }

  /**
   * Sending is idempotent on `clientMessageId`. A retry returns the original message with
   * HTTP 200 rather than creating a second one.
   */
  @Post(':id/messages')
  @HttpCode(200)
  async send(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(sendMessageSchema)) body: SendMessageInput,
  ) {
    const result = await this.messages.send(auth, {
      conversationId: id,
      clientMessageId: body.clientMessageId,
      body: body.body,
      ...(body.replyToId === undefined ? {} : { replyToId: body.replyToId }),
    })

    return { message: result.message, deduplicated: result.deduplicated }
  }

  @Post(':id/messages/:messageId/reactions')
  @HttpCode(200)
  async addReaction(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Param('messageId') messageId: string,
    @Body('emoji') emoji: string,
  ) {
    return this.messages.addReaction(auth, id, messageId, emoji)
  }

  @Delete(':id/messages/:messageId/reactions/:emoji')
  @HttpCode(204)
  async removeReaction(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Param('messageId') messageId: string,
    @Param('emoji') emoji: string,
  ) {
    await this.messages.removeReaction(auth, id, messageId, emoji)
  }

  @Post(':id/receipts')
  @HttpCode(200)
  advanceReceipt(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(advanceReceiptSchema)) body: AdvanceReceiptInput,
  ) {
    return this.conversations.advanceReceipt(auth, id, body.upToSeq, body.status)
  }

  @Delete(':id/members/:userId')
  @HttpCode(204)
  async removeMember(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ): Promise<void> {
    await this.conversations.removeMember(auth, id, userId)
  }
}
