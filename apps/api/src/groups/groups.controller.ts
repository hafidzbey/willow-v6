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
import { GroupsService } from './groups.service'
import {
  addGroupMembersSchema,
  changeGroupRoleSchema,
  createGroupSchema,
  listGroupsQuerySchema,
  updateGroupSchema,
  type AddGroupMembersInput,
  type ChangeGroupRoleInput,
  type CreateGroupInput,
  type ListGroupsQuery,
  type UpdateGroupInput,
} from './dto'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { ZodValidationPipe } from '../common/zod-validation.pipe'

/**
 * Group administration (§5.1 G-01, G-02, G-08).
 *
 * Every route here is behind the same `AuthGuard` as the rest of the API, and every one of them
 * asks `AuthzService` for a `group.*` action before it does anything. No route compares a role
 * itself, and in particular none of them ranks a workspace or organization role: the group's own
 * OWNER/ADMIN/MEMBER is the only thing that decides.
 *
 * A group is a conversation, so these routes sit beside `/conversations` rather than inside it:
 * `/groups/:id` addresses the group, and the messages inside it are still sent to
 * `/conversations/:conversationId/messages`, which is the room the group *is*. The read response
 * carries both ids for exactly that reason.
 */
@Controller('groups')
@UseGuards(AuthGuard)
export class GroupsController {
  constructor(private readonly groups: GroupsService) {}

  @Get()
  list(
    @CurrentUser() auth: AuthContext,
    @Query(new ZodValidationPipe(listGroupsQuerySchema)) query: ListGroupsQuery,
  ) {
    return this.groups.list(auth, query.limit)
  }

  @Post()
  @HttpCode(201)
  create(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(createGroupSchema)) body: CreateGroupInput,
  ) {
    return this.groups.create(auth, body)
  }

  @Get(':id')
  read(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.groups.read(auth, id)
  }

  @Patch(':id')
  update(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateGroupSchema)) body: UpdateGroupInput,
  ) {
    return this.groups.update(auth, id, body)
  }

  /** Deletes the group for everyone. Owner only. */
  @Delete(':id')
  @HttpCode(204)
  async destroy(@CurrentUser() auth: AuthContext, @Param('id') id: string): Promise<void> {
    await this.groups.destroy(auth, id)
  }

  /** Leaves the group. The owner must transfer ownership first, unless they are the last member. */
  @Post(':id/leave')
  @HttpCode(204)
  async leave(@CurrentUser() auth: AuthContext, @Param('id') id: string): Promise<void> {
    await this.groups.leave(auth, id)
  }

  @Post(':id/members')
  @HttpCode(201)
  addMembers(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addGroupMembersSchema)) body: AddGroupMembersInput,
  ) {
    return this.groups.addMembers(auth, id, body.userIds)
  }

  /**
   * Removes a member, or leaves, depending on who is named.
   *
   * `DELETE /groups/:id/members/:userId` with your own id is how a client says "exit group" from a
   * member list, and it is treated as a leave rather than refused.
   */
  @Delete(':id/members/:userId')
  @HttpCode(204)
  async removeMember(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ): Promise<void> {
    await this.groups.removeMember(auth, id, userId)
  }

  /** Promotes or demotes a member. `role: OWNER` transfers ownership. Owner only. */
  @Patch(':id/members/:userId')
  changeRole(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Body(new ZodValidationPipe(changeGroupRoleSchema)) body: ChangeGroupRoleInput,
  ) {
    return this.groups.changeRole(auth, id, userId, body.role)
  }
}
