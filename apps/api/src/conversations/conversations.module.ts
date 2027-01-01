import { Module } from '@nestjs/common'
import { ConversationsController } from './conversations.controller'
import { MessagesController } from './messages.controller'
import { ConversationsService } from './conversations.service'
import { MessagesService } from './messages.service'
import { AuthModule } from '../auth/auth.module'
import { OutboxModule } from '../outbox/outbox.module'
import { AiModule } from '../ai/ai.module'

@Module({
  imports: [AuthModule, OutboxModule, AiModule],
  controllers: [ConversationsController, MessagesController],
  providers: [ConversationsService, MessagesService],
  exports: [ConversationsService, MessagesService],
})
export class ConversationsModule {}
