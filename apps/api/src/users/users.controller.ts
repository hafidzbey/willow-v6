import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common'
import {
  privacySettingsSchema,
  updateProfileSchema,
  type PrivacySettingsInput,
  type PublicUser,
  type UpdateProfileInput,
} from '@willow/types'
import { UsersService } from './users.service'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { ZodValidationPipe } from '../common/zod-validation.pipe'

@Controller('users')
@UseGuards(AuthGuard)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  getMe(@CurrentUser() auth: AuthContext) {
    return this.users.getMe(auth.userId)
  }

  @Patch('me')
  updateMe(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(updateProfileSchema)) body: UpdateProfileInput,
  ): Promise<PublicUser> {
    return this.users.updateProfile(auth.userId, body)
  }

  @Get('me/privacy')
  getPrivacy(@CurrentUser() auth: AuthContext) {
    return this.users.getPrivacySettings(auth.userId)
  }

  @Patch('me/privacy')
  updatePrivacy(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(privacySettingsSchema)) body: PrivacySettingsInput,
  ) {
    return this.users.updatePrivacySettings(auth.userId, body)
  }

  @Get('search')
  search(
    @CurrentUser() auth: AuthContext,
    @Query('q') query = '',
  ): Promise<PublicUser[]> {
    return this.users.searchUsers(auth.userId, query)
  }

  @Get(':id')
  getProfile(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
  ): Promise<PublicUser> {
    return this.users.getProfile(auth.userId, id)
  }
}
