import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req, UseGuards } from '@nestjs/common'
import type { Request } from 'express'
import { contactSyncSchema, type ContactMatch, type ContactSyncInput } from '@willow/types'
import { ContactsService } from './contacts.service'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { ZodValidationPipe } from '../common/zod-validation.pipe'

@Controller('contact-discovery')
@UseGuards(AuthGuard)
export class ContactsController {
  constructor(private readonly contacts: ContactsService) {}

  /** Records consent for the policy text currently in force (§6.1 P0). */
  @Post('consent')
  @HttpCode(200)
  grantConsent(@CurrentUser() auth: AuthContext) {
    return this.contacts.grantConsent(auth.userId)
  }

  /**
   * Revokes discovery **and deletes the uploaded match data**. The response reports how many
   * rows were removed, which is what the acceptance test asserts on.
   */
  @Delete('consent')
  @HttpCode(200)
  revokeConsent(@CurrentUser() auth: AuthContext) {
    return this.contacts.revokeConsent(auth.userId)
  }

  @Get('consent')
  async consentStatus(@CurrentUser() auth: AuthContext) {
    return { granted: await this.contacts.hasActiveConsent(auth.userId) }
  }

  @Post('match')
  @HttpCode(200)
  match(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(contactSyncSchema)) body: ContactSyncInput,
    @Req() request?: Request,
  ): Promise<ContactMatch[]> {
    // The installation comes from the session's device row, never from the body: a client that could
    // name its own device per request would choose which budget to spend. The client address comes
    // from Express's `request.ip`, resolved using the configured `TRUST_PROXY_HOPS` (#57).
    return this.contacts.match(auth.userId, body, auth.installationId, request?.ip)
  }

  @Get()
  list(@CurrentUser() auth: AuthContext): Promise<ContactMatch[]> {
    return this.contacts.listMatched(auth.userId)
  }

  @Post(':id/block')
  @HttpCode(204)
  async block(@CurrentUser() auth: AuthContext, @Param('id') id: string): Promise<void> {
    await this.contacts.block(auth.userId, id)
  }

  @Delete(':id/block')
  @HttpCode(204)
  async unblock(@CurrentUser() auth: AuthContext, @Param('id') id: string): Promise<void> {
    await this.contacts.unblock(auth.userId, id)
  }
}
