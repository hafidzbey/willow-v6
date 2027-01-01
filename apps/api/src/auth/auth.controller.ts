import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Req, UseGuards } from '@nestjs/common'
import type { Request } from 'express'
import { env } from '@willow/config'
import {
  otpRequestSchema,
  otpVerifySchema,
  refreshSchema,
  type AuthResult,
  type AuthTokens,
  type OtpRequestInput,
  type OtpRequestResult,
  type OtpVerifyInput,
  type RefreshInput,
  type SessionSummary,
} from '@willow/types'
import { AuthService } from './auth.service'
import { AuthGuard } from './auth.guard'
import { QrAuthService } from './qr-auth.service'
import { CurrentUser, type AuthContext } from './current-user.decorator'
import { ZodValidationPipe } from '../common/zod-validation.pipe'

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly qrAuth: QrAuthService,
  ) {}

  @Get('public-config')
  publicConfig() {
    return {
      ok: true,
      service: 'willow-api',
      otpProvider: env().OTP_PROVIDER,
      posthogKey: process.env.POSTHOG_KEY || '',
      posthogHost: process.env.POSTHOG_HOST || 'https://us.i.posthog.com',
      streamAppId: process.env.STREAM_APP_ID || '1741762',
    }
  }

  @Post('otp/request')
  @HttpCode(200)
  requestOtp(
    @Body(new ZodValidationPipe(otpRequestSchema)) body: OtpRequestInput,
  ): Promise<OtpRequestResult> {
    return this.auth.requestOtp(body.phone, body.country)
  }

  @Post('otp/verify')
  @HttpCode(200)
  verifyOtp(
    @Body(new ZodValidationPipe(otpVerifySchema)) body: OtpVerifyInput,
    @Req() request: Request,
  ): Promise<AuthResult> {
    return this.auth.verifyOtp(body.otpToken, body.code, body.device, {
      ip: request.ip,
      userAgent: request.headers['user-agent'],
    })
  }

  @Post('qr/create')
  @HttpCode(200)
  createQr(
    @Body() body: { deviceLabel?: string },
    @Req() request: Request,
  ) {
    return this.qrAuth.create(
      body?.deviceLabel || 'Willow Web',
      request.ip || 'unknown',
      request.headers['user-agent'],
    )
  }

  @Get('qr/status')
  qrStatus(
    @Query('id') id = '',
    @Query('secret') secret = '',
    @Req() request: Request,
  ) {
    return this.qrAuth.status(id, secret, request.ip || 'unknown')
  }

  @Get('qr/inspect')
  @UseGuards(AuthGuard)
  inspectQr(
    @Query('codeOrId') codeOrId = '',
    @CurrentUser() auth: AuthContext,
    @Req() request: Request,
  ) {
    return this.qrAuth.inspect(codeOrId, auth.userId, request.ip || 'unknown')
  }

  @Post('qr/approve')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  approveQr(
    @Body() body: { codeOrId?: string },
    @CurrentUser() auth: AuthContext,
    @Req() request: Request,
  ) {
    return this.qrAuth.approve(body?.codeOrId || '', auth.userId, {
      ip: request.ip,
      userAgent: request.headers['user-agent'],
    })
  }

  @Post('qr/reject')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  rejectQr(
    @Body() body: { codeOrId?: string },
    @CurrentUser() auth: AuthContext,
    @Req() request: Request,
  ) {
    return this.qrAuth.reject(body?.codeOrId || '', auth.userId, request.ip || 'unknown')
  }

  @Post('refresh')
  @HttpCode(200)
  refresh(
    @Body(new ZodValidationPipe(refreshSchema)) body: RefreshInput,
  ): Promise<AuthTokens> {
    return this.auth.refresh(body.refreshToken)
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async logout(
    @Body(new ZodValidationPipe(refreshSchema)) body: RefreshInput,
    @CurrentUser() auth: AuthContext,
    @Req() request: Request,
  ): Promise<void> {
    await this.auth.logout(body.refreshToken, auth.userId, request.ip)
  }

  @Get('sessions')
  @UseGuards(AuthGuard)
  listSessions(@CurrentUser() auth: AuthContext): Promise<SessionSummary[]> {
    return this.auth.listSessions(auth.userId, auth.sessionId)
  }

  @Delete('sessions/:id')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async revokeSession(
    @CurrentUser() auth: AuthContext,
    @Param('id') sessionId: string,
  ): Promise<void> {
    await this.auth.revokeSession(auth.userId, sessionId)
  }

  /**
   * Signing out the phone, not the session it happens to be holding. One installation can have
   * several live sessions, and `sessions/:id` only ends the one it names.
   */
  @Delete('devices/:id')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async revokeDevice(
    @CurrentUser() auth: AuthContext,
    @Param('id') deviceId: string,
  ): Promise<void> {
    await this.auth.revokeDevice(auth.userId, deviceId)
  }
}
