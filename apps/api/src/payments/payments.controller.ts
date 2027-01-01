import {
  BadRequestException,
  Controller,
  Get,
  Optional,
  Post,
  UseGuards,
  HttpCode,
  Body,
} from '@nestjs/common'
import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { AuthzService } from '../authz/authz.service'
import { Errors } from '../common/errors'
import { ZodValidationPipe } from '../common/zod-validation.pipe'

export const createPaymentIntentSchema = z.object({
  amount: z.number().int().positive(),
  recipientId: z.string().uuid().optional(),
  conversationId: z.string().uuid().optional(),
  note: z.string().max(255).optional(),
  type: z.enum(['P2P_TRANSFER', 'QRIS', 'SPLIT_BILL']),
})

export type CreatePaymentIntentInput = z.infer<typeof createPaymentIntentSchema>

export const generateQrisSchema = z.object({
  amount: z.number().int().positive(),
  merchantName: z.string().trim().min(1).max(99).default('Willow Merchant'),
})

export type GenerateQrisInput = z.infer<typeof generateQrisSchema>

interface PaymentHistoryEntry {
  id: string
  type: 'P2P_TRANSFER' | 'QRIS' | 'SPLIT_BILL' | 'TOPUP'
  amount: number
  currency: 'IDR'
  direction: 'DEBIT' | 'CREDIT'
  title: string
  createdAt: string
  status: 'SETTLED'
}

@Controller('payments')
@UseGuards(AuthGuard)
export class PaymentsController {
  private readonly userTransactions = new Map<string, PaymentHistoryEntry[]>()

  constructor(@Optional() private readonly authz?: AuthzService) {}

  @Get('balance')
  async getBalance(@CurrentUser() auth: AuthContext) {
    if (!auth?.userId) throw Errors.unauthenticated()

    return {
      balance: 1500000,
      currency: 'IDR',
      formattedBalance: 'Rp 1.500.000',
      status: 'ACTIVE',
    }
  }

  @Get('history')
  async getHistory(@CurrentUser() auth: AuthContext) {
    if (!auth?.userId) throw Errors.unauthenticated()

    const own = this.userTransactions.get(auth.userId) ?? []
    return [
      ...own,
      {
        id: 'tx-1',
        type: 'P2P_TRANSFER',
        amount: 50000,
        currency: 'IDR',
        direction: 'DEBIT',
        title: 'Transfer ke Citra',
        createdAt: new Date(Date.now() - 3600 * 1000).toISOString(),
        status: 'SETTLED',
      },
      {
        id: 'tx-2',
        type: 'QRIS',
        amount: 25000,
        currency: 'IDR',
        direction: 'DEBIT',
        title: 'Kopi Kenangan QRIS',
        createdAt: new Date(Date.now() - 86400 * 1000).toISOString(),
        status: 'SETTLED',
      },
      {
        id: 'tx-3',
        type: 'TOPUP',
        amount: 500000,
        currency: 'IDR',
        direction: 'CREDIT',
        title: 'Top Up Virtual Account BCA',
        createdAt: new Date(Date.now() - 2 * 86400 * 1000).toISOString(),
        status: 'SETTLED',
      },
    ]
  }

  @Post('create-intent')
  @HttpCode(201)
  async createIntent(
    @CurrentUser() auth: AuthContext,
    // Bound to the parameter, not with `@UsePipes`: a method-level pipe also runs against
    // `@CurrentUser()`, which is not the request body, so every call failed validation with
    // "amount Required" no matter what the caller actually sent.
    @Body(new ZodValidationPipe(createPaymentIntentSchema)) input: CreatePaymentIntentInput,
  ) {
    if (!auth?.userId) throw Errors.unauthenticated()

    if (input.type === 'P2P_TRANSFER' && input.recipientId && input.recipientId === auth.userId) {
      throw new BadRequestException({
        error: 'VALIDATION_FAILED',
        message: 'Some fields need attention.',
        fields: [{ path: 'recipientId', message: 'Cannot transfer to yourself' }],
      })
    }

    if (input.conversationId) {
      if (!this.authz) throw Errors.forbidden()
      await this.authz.require(auth, 'conversation.read', {
        kind: 'conversation',
        conversationId: input.conversationId,
      })
    }

    const referenceId = `PAY-${Date.now()}-${randomUUID().slice(0, 8)}`
    const createdAt = new Date().toISOString()

    const list = this.userTransactions.get(auth.userId) ?? []
    list.unshift({
      id: referenceId,
      type: input.type,
      amount: input.amount,
      currency: 'IDR',
      direction: 'DEBIT',
      title: input.note?.trim() || input.type,
      createdAt,
      status: 'SETTLED',
    })
    this.userTransactions.set(auth.userId, list)

    return {
      referenceId,
      amount: input.amount,
      currency: 'IDR',
      type: input.type,
      senderId: auth.userId,
      recipientId: input.recipientId,
      status: 'SETTLED',
      createdAt,
    }
  }

  @Post('qris')
  @HttpCode(200)
  async generateQris(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(generateQrisSchema)) input: GenerateQrisInput,
  ) {
    if (!auth?.userId) throw Errors.unauthenticated()

    const nmid = 'ID1020030040050'
    const nameLen = input.merchantName.length.toString().padStart(2, '0')
    const qrisPayload = `00020101021226580016ID.CO.WILLOW.WWW0118${nmid}520458125303360540${input.amount}5802ID59${nameLen}${input.merchantName}6007JAKARTA6304A1B2`
    return {
      qrisString: qrisPayload,
      amount: input.amount,
      merchantName: input.merchantName,
      nmid,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    }
  }
}
