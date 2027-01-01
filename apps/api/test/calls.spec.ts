import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { randomUUID } from 'node:crypto'
import { GUARDS_METADATA } from '@nestjs/common/constants'
import { AuthGuard } from '../src/auth/auth.guard'
import { CallsController, requestCallTokenSchema } from '../src/calls/calls.controller'
import { AppError } from '../src/common/errors'
import type { PrismaService } from '../src/prisma/prisma.service'
import { AuthzService } from '../src/authz/authz.service'
import { createTenant, prisma, resetDatabase } from './fixtures'

describe('Calls & WebRTC Room API', () => {
  const db = prisma as unknown as PrismaService
  const authz = new AuthzService(db)
  const controller = new CallsController(authz)
  let ownerId = ''
  let memberId = ''
  let outsiderId = ''
  let convId = ''
  let ownerAuth = { userId: '', sessionId: 's-1', installationId: 'install-s-1' }
  let memberAuth = { userId: '', sessionId: 's-2', installationId: 'install-s-2' }
  let outsiderAuth = { userId: '', sessionId: 's-3', installationId: 'install-s-3' }

  beforeAll(async () => {
    await resetDatabase()
    const tenant = await createTenant('CallsTenant')
    ownerId = tenant.ownerId
    memberId = tenant.memberId
    outsiderId = tenant.outsiderId
    convId = tenant.conversationId
    ownerAuth = { userId: ownerId, sessionId: 's-1', installationId: 'install-s-1' }
    memberAuth = { userId: memberId, sessionId: 's-2', installationId: 'install-s-2' }
    outsiderAuth = { userId: outsiderId, sessionId: 's-3', installationId: 'install-s-3' }
  })

  afterAll(async () => {
    await resetDatabase()
  })

  it('enforces AuthGuard on CallsController', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, CallsController) as unknown[] | undefined
    expect(guards).toContain(AuthGuard)
  })

  it('validates requestCallTokenSchema strictly', () => {
    expect(() => requestCallTokenSchema.parse({})).toThrow()
    expect(() => requestCallTokenSchema.parse({ conversationId: 'not-uuid', callType: 'AUDIO' })).toThrow()
    expect(() => requestCallTokenSchema.parse({ conversationId: convId, callType: 'AUDIO' })).not.toThrow()
  })

  it('generates ephemeral call token for conversation member via CallsController.requestToken', async () => {
    const res = await controller.requestToken(ownerAuth, {
      conversationId: convId,
      callType: 'VIDEO',
    })

    expect(res.callId).toBeDefined()
    expect(res.roomName).toBe(`room-${convId}`)
    expect(res.token).toContain(`livekit_${res.callId}_${ownerId}_`)
    expect(res.callType).toBe('VIDEO')
    expect(res.wsUrl).toBeDefined()
  })

  it('refuses requestToken with 404 for an outsider not in the conversation', async () => {
    let thrown: unknown
    try {
      await controller.requestToken(outsiderAuth, {
        conversationId: convId,
        callType: 'AUDIO',
      })
    } catch (error) {
      thrown = error
    }

    expect(thrown).toBeInstanceOf(AppError)
    expect((thrown as AppError).getStatus()).toBe(404)
    expect((thrown as AppError).code).toBe('NOT_FOUND')
  })

  it('refuses requestToken with 404 for a non-existent conversationId', async () => {
    await expect(
      controller.requestToken(ownerAuth, {
        conversationId: randomUUID(),
        callType: 'AUDIO',
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('refuses endCall with 404 for an unknown callId', async () => {
    let thrown: unknown
    try {
      await controller.endCall(ownerAuth, randomUUID(), 60)
    } catch (error) {
      thrown = error
    }

    expect(thrown).toBeInstanceOf(AppError)
    expect((thrown as AppError).getStatus()).toBe(404)
    expect((thrown as AppError).code).toBe('NOT_FOUND')
  })

  it('refuses endCall when an outsider or non-initiator tries to end another user call', async () => {
    const started = await controller.requestToken(ownerAuth, {
      conversationId: convId,
      callType: 'AUDIO',
    })

    // Outsider outside conversation -> 404 (does not leak existence)
    let outsiderErr: unknown
    try {
      await controller.endCall(outsiderAuth, started.callId, 10)
    } catch (error) {
      outsiderErr = error
    }
    expect(outsiderErr).toBeInstanceOf(AppError)
    expect((outsiderErr as AppError).getStatus()).toBe(404)

    // Another member of the same conversation who did not initiate this call -> 403
    let memberErr: unknown
    try {
      await controller.endCall(memberAuth, started.callId, 10)
    } catch (error) {
      memberErr = error
    }
    expect(memberErr).toBeInstanceOf(AppError)
    expect((memberErr as AppError).getStatus()).toBe(403)
    expect((memberErr as AppError).code).toBe('FORBIDDEN')

    // Initiator can end their own call
    const res = await controller.endCall(ownerAuth, started.callId, 120)
    expect(res.callId).toBe(started.callId)
    expect(res.durationSec).toBe(120)
    expect(res.status).toBe('COMPLETED')
  })

  it('refuses endCall with 404 after the initiator is removed from the conversation', async () => {
    const started = await controller.requestToken(memberAuth, {
      conversationId: convId,
      callType: 'VIDEO',
    })

    await prisma.conversationMember.updateMany({
      where: { conversationId: convId, userId: memberId },
      data: { leftAt: new Date() },
    })

    await expect(controller.endCall(memberAuth, started.callId, 30)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })
})
