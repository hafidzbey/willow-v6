import { Controller, Delete, Get, Req, UseGuards } from '@nestjs/common'
import type { Request } from 'express'
import type { AccountDeletionResult, AccountExport } from '@willow/types'
import { PrivacyService } from './privacy.service'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'

/**
 * Account deletion and data export (§5.1, ADR-0015).
 *
 * Mounted at `users/me` because both endpoints act on the caller's own account and there is no id
 * parameter to get wrong. `DELETE /users/me` and `GET /users/me/export` cannot collide with
 * `UsersController`'s `GET /users/:id` — that pattern matches one segment and these have two.
 */
@Controller('users/me')
@UseGuards(AuthGuard)
export class PrivacyController {
  constructor(private readonly privacy: PrivacyService) {}

  @Get('export')
  exportAccount(@CurrentUser() auth: AuthContext): Promise<AccountExport> {
    return this.privacy.exportAccount(auth.userId)
  }

  @Delete()
  deleteAccount(
    @CurrentUser() auth: AuthContext,
    @Req() request: Request,
  ): Promise<AccountDeletionResult> {
    return this.privacy.deleteAccount(auth.userId, request.ip)
  }
}
