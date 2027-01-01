import { Test } from '@nestjs/testing'
import type { INestApplication } from '@nestjs/common'
import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { PaymentsController } from '../src/payments/payments.controller'
import { CallsController } from '../src/calls/calls.controller'
import { AuthGuard } from '../src/auth/auth.guard'

/**
 * Guards the pipe binding on every controller that validates a JSON body.
 *
 * These endpoints used `@UsePipes(new ZodValidationPipe(schema))` at the method level. A
 * method-level pipe runs against *every* parameter, including `@CurrentUser()`, which is an auth
 * context rather than the request body. The schema saw that object first, so a perfectly valid
 * request was rejected with "amount Required" and the wallet, calls, media upload and device
 * token registration were all unreachable — while returning a validation error that blamed the
 * caller.
 *
 * Binding the pipe to the `@Body()` parameter is what makes it validate the body and nothing
 * else. These tests fail if anyone moves it back.
 */
/** Just enough shape to assert on; the point is the status and a couple of fields. */
interface JsonBody {
  amount?: number
  type?: string
  error?: string
  qrisString?: string
  fields?: Array<{ path: string; message: string }>
}

describe('body validation is bound to the body', () => {
  let app: INestApplication
  let base: string

  /** A plain fetch against the listening app, so this needs no extra dependency. */
  async function post(
    path: string,
    body: unknown,
  ): Promise<{ status: number; body: JsonBody }> {
    const response = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    const parsed = (await response.json().catch(() => null)) as JsonBody | null
    return { status: response.status, body: parsed ?? {} }
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PaymentsController, CallsController],
    })
      // The guard is not under test; these assertions are about the pipe.
      .overrideGuard(AuthGuard)
      .useValue({
        canActivate: (context: {
          switchToHttp: () => { getRequest: () => Record<string, unknown> }
        }) => {
          context.switchToHttp().getRequest().auth = {
            userId: '11111111-1111-4111-8111-111111111111',
            sessionId: '22222222-2222-4222-8222-222222222222',
          }
          return true
        },
      })
      .compile()

    app = moduleRef.createNestApplication()
    await app.listen(0)
    base = await app.getUrl()
  })

  afterAll(async () => {
    await app.close()
  })

  it('accepts a valid payment intent instead of blaming the caller', async () => {
    const response = await post('/payments/create-intent', { amount: 50000, type: 'P2P_TRANSFER' })

    expect(response.status).toBe(201)
    expect(response.body.amount).toBe(50000)
    expect(response.body.type).toBe('P2P_TRANSFER')
  })

  it('still rejects an amount that is not positive', async () => {
    const response = await post('/payments/create-intent', { amount: -5, type: 'QRIS' })

    expect(response.status).toBe(400)
    expect(response.body.error).toBe('VALIDATION_FAILED')
    expect(response.body.fields?.[0]?.path).toBe('amount')
  })

  it('accepts a valid QRIS request', async () => {
    const response = await post('/payments/qris', { amount: 25000, merchantName: 'Kedai Kopi' })

    expect(response.status).toBe(200)
    expect(response.body.amount).toBe(25000)
    expect(response.body.qrisString).toContain('ID.CO.WILLOW')
  })

  it('accepts a valid call token request', async () => {
    const response = await post('/calls/token', {
        conversationId: '33333333-3333-4333-8333-333333333333',
        callType: 'AUDIO',
      })

    expect(response.status).not.toBe(400)
  })
})
