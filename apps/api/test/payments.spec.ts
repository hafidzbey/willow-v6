import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { BadRequestException } from '@nestjs/common'
import { GUARDS_METADATA } from '@nestjs/common/constants'
import { AuthGuard } from '../src/auth/auth.guard'
import { AuthzService } from '../src/authz/authz.service'
import { AppError } from '../src/common/errors'
import {
  PaymentsController,
  createPaymentIntentSchema,
  generateQrisSchema,
} from '../src/payments/payments.controller'
import type { PrismaService } from '../src/prisma/prisma.service'
import { createTenant, prisma, resetDatabase } from './fixtures'

describe('Payments & QRIS API', () => {
  const db = prisma as unknown as PrismaService
  const authz = new AuthzService(db)
  const controller = new PaymentsController(authz)
  let ownerId = ''
  let memberId = ''
  let outsiderId = ''
  let convId = ''
  let ownerAuth = { userId: '', sessionId: 's-1', installationId: 'install-s-1' }
  let outsiderAuth = { userId: '', sessionId: 's-2', installationId: 'install-s-2' }

  beforeAll(async () => {
    await resetDatabase()
    const tenant = await createTenant('PayTenant')
    ownerId = tenant.ownerId
    memberId = tenant.memberId
    outsiderId = tenant.outsiderId
    convId = tenant.conversationId
    ownerAuth = { userId: ownerId, sessionId: 's-1', installationId: 'install-s-1' }
    outsiderAuth = { userId: outsiderId, sessionId: 's-2', installationId: 'install-s-2' }
  })

  afterAll(async () => {
    await resetDatabase()
  })

  it('enforces AuthGuard on PaymentsController', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, PaymentsController) as unknown[] | undefined
    expect(guards).toContain(AuthGuard)
  })

  it('validates createPaymentIntentSchema and generateQrisSchema strictly and strips caller-supplied senderId', () => {
    expect(() => createPaymentIntentSchema.parse({})).toThrow()
    expect(() =>
      createPaymentIntentSchema.parse({
        amount: -100,
        type: 'P2P_TRANSFER',
      }),
    ).toThrow()
    const parsed = createPaymentIntentSchema.parse({
      amount: 50000,
      type: 'P2P_TRANSFER',
      senderId: outsiderId,
      userId: outsiderId,
    })
    expect('senderId' in parsed).toBe(false)
    expect('userId' in parsed).toBe(false)

    expect(() => generateQrisSchema.parse({ amount: 0 })).toThrow()
    expect(() => generateQrisSchema.parse({ amount: 1000, merchantName: '   ' })).toThrow()
    expect(() => generateQrisSchema.parse({ amount: 1000, merchantName: 'X'.repeat(100) })).toThrow()
  })

  it('returns wallet balance via PaymentsController.getBalance and rejects unauthenticated context', async () => {
    const res = await controller.getBalance(ownerAuth)
    expect(res.balance).toBeGreaterThan(0)
    expect(res.currency).toBe('IDR')
    expect(res.formattedBalance).toContain('Rp')
    expect(res.status).toBe('ACTIVE')

    await expect(
      controller.getBalance({ userId: '', sessionId: '', installationId: '' }),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
  })

  it('returns payment transaction history via PaymentsController.getHistory', async () => {
    const history = await controller.getHistory(ownerAuth)
    expect(history.length).toBeGreaterThan(0)
    const first = history[0]
    expect(first).toBeDefined()
    expect(first?.type).toBeDefined()
    expect(first?.currency).toBe('IDR')
  })

  it('creates payment intent bound strictly to auth.userId and isolates history across users', async () => {
    const res = await controller.createIntent(ownerAuth, {
      amount: 75000,
      recipientId: memberId,
      conversationId: convId,
      type: 'P2P_TRANSFER',
      note: 'Patungan makan siang rahasia',
    })

    expect(res.referenceId).toContain('PAY-')
    expect(res.amount).toBe(75000)
    expect(res.senderId).toBe(ownerId)
    expect(res.status).toBe('SETTLED')

    const ownerHistory = await controller.getHistory(ownerAuth)
    expect(ownerHistory.some((tx) => tx.id === res.referenceId)).toBe(true)

    const outsiderHistory = await controller.getHistory(outsiderAuth)
    expect(outsiderHistory.some((tx) => tx.id === res.referenceId)).toBe(false)
  })

  it('rejects self-transfer in P2P_TRANSFER payment intent', async () => {
    await expect(
      controller.createIntent(ownerAuth, {
        amount: 10000,
        recipientId: ownerId,
        type: 'P2P_TRANSFER',
      }),
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  it('refuses createIntent with 404 when caller is not a member of the supplied conversationId', async () => {
    let thrown: unknown
    try {
      await controller.createIntent(outsiderAuth, {
        amount: 20000,
        conversationId: convId,
        type: 'SPLIT_BILL',
      })
    } catch (error) {
      thrown = error
    }

    expect(thrown).toBeInstanceOf(AppError)
    expect((thrown as AppError).getStatus()).toBe(404)
    expect((thrown as AppError).code).toBe('NOT_FOUND')
  })

  it('generates dynamic QRIS string via PaymentsController.generateQris', async () => {
    const qris = await controller.generateQris(ownerAuth, {
      amount: 25000,
      merchantName: 'Willow Coffee',
    })

    expect(qris.qrisString).toContain('ID.CO.WILLOW')
    expect(qris.amount).toBe(25000)
    expect(qris.merchantName).toBe('Willow Coffee')
    expect(qris.expiresAt).toBeDefined()
  })
})
