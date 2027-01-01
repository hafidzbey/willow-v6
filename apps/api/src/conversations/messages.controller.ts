import { Body, Controller, Delete, HttpCode, Param, Patch, UseGuards } from '@nestjs/common'
import { MessagesService } from './messages.service'
import { editMessageSchema, type EditMessageInput } from './dto'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { ZodValidationPipe } from '../common/zod-validation.pipe'

/**
 * Message-level routes.
 *
 * `MessagesService.edit` and `deleteForEveryone` were written, guarded, transactional and emitting
 * their outbox events, and nothing could call them: the only message routes were
 * `GET`/`POST /conversations/:id/messages`. A person could send a message and never correct or
 * withdraw it, and a client generated from the OpenAPI contract had nothing to generate. These are
 * the two routes that were missing.
 *
 * `/messages/:id` rather than `/conversations/:id/messages/:messageId`, matching the existing
 * `/messages/:id/ai-exclusion`: a message id is unique on its own, so the conversation adds nothing
 * to the address, and a client editing the message it is looking at should not have to carry the
 * room's id to say so.
 *
 * The rules are the service's and are not restated here: only the author may edit, the author may
 * always delete, and a moderator may delete with `conversation.member.remove`. Both routes are
 * behind the same `AuthGuard` as every other route in this API.
 */
@Controller('messages')
@UseGuards(AuthGuard)
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Patch(':id')
  edit(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(editMessageSchema)) body: EditMessageInput,
  ) {
    return this.messages.edit(auth, id, body.body)
  }

  @Delete(':id')
  @HttpCode(204)
  async deleteForEveryone(@CurrentUser() auth: AuthContext, @Param('id') id: string): Promise<void> {
    await this.messages.deleteForEveryone(auth, id)
  }
}
