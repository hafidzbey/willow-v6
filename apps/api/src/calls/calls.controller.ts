import {
  Controller,
  Post,
  UseGuards,
  HttpCode,
  Param,
  Body,
} from '@nestjs/common'
import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { ZodValidationPipe } from '../common/zod-validation.pipe'
import { AuthzService } from '../authz/authz.service'
import { Errors } from '../common/errors'

export const requestCallTokenSchema = z.object({
  conversationId: z.string().uuid(),
  callType: z.enum(['AUDIO', 'VIDEO']),
})

export type RequestCallTokenInput = z.infer<typeof requestCallTokenSchema>

export interface CallTokenResult {
  callId: string
  roomName: string
  token: string
  wsUrl: string
  callType: 'AUDIO' | 'VIDEO'
  expiresAt: string
}

interface CallSessionRecord {
  callId: string
  conversationId: string
  initiatorId: string
  callType: 'AUDIO' | 'VIDEO'
  createdAt: string
  endedAt?: string
}

@Controller('calls')
@UseGuards(AuthGuard)
export class CallsController {
  private readonly sessions = new Map<string, CallSessionRecord>()

  constructor(
    private readonly authz: AuthzService,
  ) {}

  @Post('token')
  @HttpCode(200)
  async requestToken(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(requestCallTokenSchema)) input: RequestCallTokenInput,
  ): Promise<CallTokenResult> {
    if (!auth?.userId) throw Errors.unauthenticated()

    await this.authz.require(auth, 'conversation.read', {
      kind: 'conversation',
      conversationId: input.conversationId,
    })

    const callId = randomUUID()
    const roomName = `room-${input.conversationId}`
    // Ephemeral LiveKit / WebRTC room token simulation
    const token = `livekit_${callId}_${auth.userId}_${Date.now()}`
    const createdAt = new Date().toISOString()
    const expiresAt = new Date(Date.now() + 3600 * 1000).toISOString()

    this.sessions.set(callId, {
      callId,
      conversationId: input.conversationId,
      initiatorId: auth.userId,
      callType: input.callType,
      createdAt,
    })

    return {
      callId,
      roomName,
      token,
      wsUrl: process.env.LIVEKIT_WS_URL || 'wss://livekit.willow.app',
      callType: input.callType,
      expiresAt,
    }
  }

  @Post(':id/end')
  @HttpCode(200)
  async endCall(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body('durationSec') durationSec?: number,
  ) {
    if (!auth?.userId) throw Errors.unauthenticated()
    if (!id || !id.trim()) throw Errors.notFound('Call')

    const session = this.sessions.get(id)
    if (!session) throw Errors.notFound('Call')

    await this.authz.require(auth, 'conversation.read', {
      kind: 'conversation',
      conversationId: session.conversationId,
    })

    if (session.initiatorId !== auth.userId) {
      throw Errors.forbidden()
    }

    const endedAt = new Date().toISOString()
    session.endedAt = endedAt
    const safeDuration =
      typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec >= 0
        ? Math.floor(durationSec)
        : 0

    return {
      callId: session.callId,
      endedAt,
      durationSec: safeDuration,
      status: 'COMPLETED',
    }
  }
}
