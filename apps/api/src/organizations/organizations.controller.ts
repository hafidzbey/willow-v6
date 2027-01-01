import { Body, Controller, Delete, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common'
import { OrganizationsService } from './organizations.service'
import {
  createOrganizationSchema,
  inviteSchema,
  joinSchema,
  type CreateOrganizationInput,
  type InviteInput,
  type JoinInput,
} from './dto'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { ZodValidationPipe } from '../common/zod-validation.pipe'

@Controller('organizations')
@UseGuards(AuthGuard)
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Get()
  listMine(@CurrentUser() auth: AuthContext) {
    return this.organizations.listMine(auth)
  }

  @Post()
  @HttpCode(201)
  create(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(createOrganizationSchema)) body: CreateOrganizationInput,
  ) {
    return this.organizations.create(auth, body)
  }

  @Get(':id/members')
  directory(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.organizations.directory(auth, id)
  }

  @Post(':id/invitations')
  @HttpCode(201)
  invite(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(inviteSchema)) body: InviteInput,
  ) {
    return this.organizations.invite(auth, id, body)
  }

  @Post('join')
  @HttpCode(200)
  join(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(joinSchema)) body: JoinInput,
  ) {
    return this.organizations.join(auth, body.code)
  }

  @Delete(':id/members/:userId')
  @HttpCode(204)
  async removeMember(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ): Promise<void> {
    await this.organizations.removeMember(auth, id, userId)
  }
}
