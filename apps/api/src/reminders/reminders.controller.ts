import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common'
import { RemindersService } from './reminders.service'
import {
  createReminderSchema,
  listRemindersQuerySchema,
  updateReminderSchema,
  type CreateReminderInput,
  type ListRemindersQuery,
  type UpdateReminderInput,
} from './dto'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { ZodValidationPipe } from '../common/zod-validation.pipe'

@Controller('reminders')
@UseGuards(AuthGuard)
export class RemindersController {
  constructor(private readonly reminders: RemindersService) {}

  @Post()
  @HttpCode(201)
  create(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(createReminderSchema)) body: CreateReminderInput,
  ) {
    return this.reminders.create(auth, body)
  }

  @Get()
  list(
    @CurrentUser() auth: AuthContext,
    @Query(new ZodValidationPipe(listRemindersQuerySchema)) query: ListRemindersQuery,
  ) {
    return this.reminders.list(auth, query)
  }

  @Get(':id')
  get(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.reminders.get(auth, id)
  }

  @Patch(':id')
  update(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateReminderSchema)) body: UpdateReminderInput,
  ) {
    return this.reminders.update(auth, id, body)
  }
}