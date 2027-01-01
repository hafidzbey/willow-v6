import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  UseGuards,
  HttpCode,
  Inject,
} from '@nestjs/common'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { ZodValidationPipe } from '../common/zod-validation.pipe'
import { EcosystemService } from './ecosystem.service'
import {
  listFoodMerchantsQuerySchema,
  createFoodOrderSchema,
  transportEstimateSchema,
  createTransportBookingSchema,
  cancelBookingSchema,
  billInquirySchema,
  billPaymentSchema,
  listEventsQuerySchema,
  createEventOrderSchema,
  type ListFoodMerchantsQuery,
  type CreateFoodOrderInput,
  type TransportEstimateInput,
  type CreateTransportBookingInput,
  type CancelBookingInput,
  type BillInquiryInput,
  type BillPaymentInput,
  type ListEventsQuery,
  type CreateEventOrderInput,
} from './dto'

@Controller('ecosystem')
@UseGuards(AuthGuard)
export class EcosystemController {
  constructor(@Inject(EcosystemService) private readonly ecosystem: EcosystemService) {}

  // ── 1. Food Delivery Endpoints ─────────────────────────────────────

  @Get('food/merchants')
  async listFoodMerchants(
    @CurrentUser() _auth: AuthContext,
    @Query(new ZodValidationPipe(listFoodMerchantsQuerySchema)) query: ListFoodMerchantsQuery,
  ) {
    return this.ecosystem.listFoodMerchants(query)
  }

  @Get('food/merchants/:id')
  async getFoodMerchant(
    @CurrentUser() _auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.ecosystem.getFoodMerchant(id)
  }

  @Post('food/orders')
  @HttpCode(201)
  async createFoodOrder(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(createFoodOrderSchema)) body: CreateFoodOrderInput,
  ) {
    return this.ecosystem.createFoodOrder(auth, body)
  }

  @Get('food/orders/:id')
  async getFoodOrder(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.ecosystem.getFoodOrder(auth, id)
  }

  // ── 2. Transport & Ride-Hailing Endpoints ───────────────────────────

  @Post('transport/estimate')
  @HttpCode(200)
  async getTransportEstimate(
    @CurrentUser() _auth: AuthContext,
    @Body(new ZodValidationPipe(transportEstimateSchema)) body: TransportEstimateInput,
  ) {
    return this.ecosystem.getTransportEstimates(body)
  }

  @Post('transport/bookings')
  @HttpCode(201)
  async createTransportBooking(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(createTransportBookingSchema)) body: CreateTransportBookingInput,
  ) {
    return this.ecosystem.createTransportBooking(auth, body)
  }

  @Get('transport/bookings/:id')
  async getTransportBooking(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.ecosystem.getTransportBooking(auth, id)
  }

  @Post('transport/bookings/:id/cancel')
  @HttpCode(200)
  async cancelTransportBooking(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(cancelBookingSchema)) body: CancelBookingInput,
  ) {
    return this.ecosystem.cancelTransportBooking(auth, id, body)
  }

  // ── 3. Bill Payment PLN / PDAM Endpoints ───────────────────────────

  @Post('bills/inquiry')
  @HttpCode(200)
  async billInquiry(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(billInquirySchema)) body: BillInquiryInput,
  ) {
    return this.ecosystem.billInquiry(auth, body)
  }

  @Post('bills/pay')
  @HttpCode(200)
  async payBill(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(billPaymentSchema)) body: BillPaymentInput,
  ) {
    return this.ecosystem.payBill(auth, body)
  }

  // ── 4. Event Tickets Endpoints ─────────────────────────────────────

  @Get('events')
  async listEvents(
    @CurrentUser() _auth: AuthContext,
    @Query(new ZodValidationPipe(listEventsQuerySchema)) query: ListEventsQuery,
  ) {
    return this.ecosystem.listEvents(query)
  }

  @Get('events/:id')
  async getEvent(
    @CurrentUser() _auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.ecosystem.getEvent(id)
  }

  @Post('events/orders')
  @HttpCode(201)
  async createEventOrder(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(createEventOrderSchema)) body: CreateEventOrderInput,
  ) {
    return this.ecosystem.createEventOrder(auth, body)
  }

  @Get('events/orders/:id')
  async getEventOrder(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.ecosystem.getEventOrder(auth, id)
  }
}
