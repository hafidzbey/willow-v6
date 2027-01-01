import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common'
import { WorkspacesService } from './workspaces.service'
import {
  addWorkspaceGuestSchema,
  addWorkspaceMemberSchema,
  createWorkspaceSchema,
  updatePolicySchema,
  type AddWorkspaceGuestInput,
  type AddWorkspaceMemberInput,
  type CreateWorkspaceInput,
  type UpdatePolicyInput,
} from './dto'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { ZodValidationPipe } from '../common/zod-validation.pipe'

@Controller('workspaces')
@UseGuards(AuthGuard)
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Get()
  list(@CurrentUser() auth: AuthContext, @Query('organizationId') organizationId: string) {
    return this.workspaces.listForOrganization(auth, organizationId)
  }

  @Post()
  @HttpCode(201)
  create(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(createWorkspaceSchema)) body: CreateWorkspaceInput,
  ) {
    return this.workspaces.create(auth, body.organizationId, body)
  }

  /** The administrator's AI toggle (D-04), alongside the room's other policy. */
  @Patch(':id/policy')
  updatePolicy(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updatePolicySchema)) body: UpdatePolicyInput,
  ) {
    return this.workspaces.updatePolicy(auth, id, body)
  }

  @Post(':id/members')
  @HttpCode(201)
  addMember(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addWorkspaceMemberSchema)) body: AddWorkspaceMemberInput,
  ) {
    return this.workspaces.addMember(auth, id, body)
  }

  @Delete(':id/members/:userId')
  @HttpCode(204)
  async removeMember(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ): Promise<void> {
    await this.workspaces.removeMember(auth, id, userId)
  }

  /** Invite or update an external guest in this workspace (DEC-010 / #56). */
  @Post(':id/guests')
  @HttpCode(201)
  addGuest(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addWorkspaceGuestSchema)) body: AddWorkspaceGuestInput,
  ) {
    return this.workspaces.addGuest(auth, id, body)
  }

  /** List active guests in this workspace (DEC-010 / #56). */
  @Get(':id/guests')
  listGuests(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.workspaces.listGuests(auth, id)
  }

  /** Revoke a guest from this workspace (DEC-010 / #56). */
  @Delete(':id/guests/:userId')
  @HttpCode(204)
  async removeGuest(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ): Promise<void> {
    await this.workspaces.removeGuest(auth, id, userId)
  }
}
