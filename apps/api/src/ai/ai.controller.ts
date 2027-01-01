import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common'
import { z } from 'zod'
import { CatchUpService } from './catch-up.service'
import { KillSwitchService } from './kill-switch.service'
import { ConsentService } from './consent.service'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { ZodValidationPipe } from '../common/zod-validation.pipe'

const catchUpSchema = z.object({ sinceSeq: z.coerce.number().int().min(0).optional() })

const flagSchema = z.object({
  scope: z.enum(['GLOBAL', 'ORGANIZATION', 'WORKSPACE']),
  scopeId: z.string().optional(),
  flag: z.string().min(1).max(64),
  engaged: z.boolean(),
  reason: z.string().max(300).optional(),
})

const excludeSchema = z.object({ excluded: z.boolean() })

@Controller()
@UseGuards(AuthGuard)
export class AiController {
  constructor(
    private readonly catchUp: CatchUpService,
    private readonly killSwitch: KillSwitchService,
    private readonly consent: ConsentService,
  ) {}

  @Post('conversations/:id/ai/catch-up')
  @HttpCode(200)
  runCatchUp(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(catchUpSchema)) body: { sinceSeq?: number },
  ) {
    return this.catchUp.run(auth, id, body.sinceSeq === undefined ? {} : { sinceSeq: body.sinceSeq })
  }

  @Post('conversations/:id/ai/consent')
  @HttpCode(200)
  grantConsent(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.consent.grant(auth, id)
  }

  @Post('conversations/:id/ai/consent/revoke')
  @HttpCode(200)
  revokeConsent(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.consent.revoke(auth, id)
  }

  @Get('conversations/:id/ai/consent')
  consentStatus(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.consent.status(auth, id)
  }

  /** §6.3 P0 — exclude a message from AI memory. */
  @Post('messages/:id/ai-exclusion')
  @HttpCode(200)
  setExclusion(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(excludeSchema)) body: { excluded: boolean },
  ) {
    return this.consent.setMessageExclusion(auth, id, body.excluded)
  }

  @Post('ai/emergency-flags')
  @HttpCode(200)
  setFlag(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(flagSchema)) body: z.infer<typeof flagSchema>,
  ) {
    return this.killSwitch.set(auth, body)
  }

  @Get('ai/emergency-flags')
  listFlags(
    @CurrentUser() auth: AuthContext,
    @Query('organizationId') organizationId: string,
  ) {
    return this.killSwitch.list(auth, organizationId)
  }
}
