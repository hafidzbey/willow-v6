import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common'
import { TasksService } from './tasks.service'
import {
  addAssigneeSchema,
  addCommentSchema,
  createTaskSchema,
  listTasksQuerySchema,
  updateTaskSchema,
  type AddAssigneeInput,
  type AddCommentInput,
  type CreateTaskInput,
  type ListTasksQuery,
  type UpdateTaskInput,
} from './dto'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { ZodValidationPipe } from '../common/zod-validation.pipe'

@Controller('tasks')
@UseGuards(AuthGuard)
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Post()
  @HttpCode(201)
  create(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(createTaskSchema)) body: CreateTaskInput,
  ) {
    return this.tasks.create(auth, body)
  }

  @Get()
  list(
    @CurrentUser() auth: AuthContext,
    @Query(new ZodValidationPipe(listTasksQuerySchema)) query: ListTasksQuery,
  ) {
    return this.tasks.list(auth, query)
  }

  @Get(':id')
  get(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.tasks.get(auth, id)
  }

  @Patch(':id')
  update(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateTaskSchema)) body: UpdateTaskInput,
  ) {
    return this.tasks.update(auth, id, body)
  }

  /** Accepts an AI-suggested task (§15). */
  @Post(':id/accept')
  @HttpCode(200)
  accept(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.tasks.accept(auth, id)
  }

  @Post(':id/assignees')
  @HttpCode(201)
  addAssignee(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addAssigneeSchema)) body: AddAssigneeInput,
  ) {
    return this.tasks.addAssignee(auth, id, body)
  }

  @Delete(':id/assignees/:userId')
  @HttpCode(204)
  async removeAssignee(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ): Promise<void> {
    await this.tasks.removeAssignee(auth, id, userId)
  }

  @Post(':id/comments')
  @HttpCode(201)
  addComment(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addCommentSchema)) body: AddCommentInput,
  ) {
    return this.tasks.addComment(auth, id, body)
  }

  @Get(':id/comments')
  listComments(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.tasks.listComments(auth, id)
  }
}