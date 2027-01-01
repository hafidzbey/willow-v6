import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { Test } from '@nestjs/testing'
import {
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
  type INestApplication,
} from '@nestjs/common'
import { AuthGuard } from '../src/auth/auth.guard'
import { EcosystemController } from '../src/ecosystem/ecosystem.controller'
import { EcosystemService } from '../src/ecosystem/ecosystem.service'
import {
  listFoodMerchantsQuerySchema,
  createFoodOrderSchema,
  transportEstimateSchema,
  createTransportBookingSchema,
  billInquirySchema,
  billPaymentSchema,
  listEventsQuerySchema,
  createEventOrderSchema,
} from '../src/ecosystem/dto'
import { createTenant, resetDatabase } from './fixtures'

describe('Ecosystem Partner Services (P10) - Food, Transport, Bills, Events', () => {
  let ecosystemService: EcosystemService
  let controller: EcosystemController
  let auth = { userId: '', sessionId: 's-eco-1', installationId: 'install-s-eco-1' }
  let otherAuth = { userId: '', sessionId: 's-eco-2', installationId: 'install-s-eco-2' }

  beforeAll(async () => {
    await resetDatabase()
    const tenant = await createTenant('EcoTenant')
    auth = { userId: tenant.ownerId, sessionId: 's-eco-1', installationId: 'install-s-eco-1' }
    otherAuth = { userId: tenant.outsiderId, sessionId: 's-eco-2', installationId: 'install-s-eco-2' }
    ecosystemService = new EcosystemService()
    controller = new EcosystemController(ecosystemService)
  })

  // ── 1. Food Delivery Partner Service ───────────────────────────────

  describe('1. Food Delivery Partner Service', () => {
    it('validates food schemas strictly', () => {
      expect(() => listFoodMerchantsQuerySchema.parse({ category: 'INVALID' })).toThrow()
      expect(() =>
        createFoodOrderSchema.parse({
          merchantId: 'food-m-01',
          items: [],
          deliveryAddress: { address: 'Jl. Sudirman', latitude: -6.2, longitude: 106.8 },
        }),
      ).toThrow()
      expect(() =>
        createFoodOrderSchema.parse({
          merchantId: '   ',
          items: [{ itemId: 'menu-gp-1', name: 'Item', price: 10000, quantity: 1 }],
          deliveryAddress: { address: 'Jl. Sudirman', latitude: -6.2, longitude: 106.8 },
        }),
      ).toThrow()
    })

    it('lists partner food merchants with optional category filter', async () => {
      const allMerchants = await controller.listFoodMerchants(auth, { limit: 20 })
      expect(allMerchants.length).toBeGreaterThan(0)
      expect(allMerchants.some((m) => m.id === 'food-m-01')).toBe(true)

      const indonesian = await controller.listFoodMerchants(auth, { category: 'INDONESIAN', limit: 10 })
      expect(indonesian.every((m) => m.category === 'INDONESIAN')).toBe(true)
    })

    it('retrieves merchant details and menu', async () => {
      const merchant = await controller.getFoodMerchant(auth, 'food-m-01')
      expect(merchant.id).toBe('food-m-01')
      expect(merchant.name).toContain('Ayam Geprek')
      expect(merchant.menu.length).toBeGreaterThan(0)
      expect(merchant.isOpen).toBe(true)
    })

    it('places a food delivery order and calculates total with delivery fee', async () => {
      const order = await controller.createFoodOrder(auth, {
        merchantId: 'food-m-01',
        items: [
          {
            itemId: 'menu-gp-1',
            name: 'Paket Ayam Geprek',
            price: 28000,
            quantity: 2,
            notes: 'Pedas level 5',
          },
          {
            itemId: 'menu-gp-2',
            name: 'Es Teh Manis',
            price: 6000,
            quantity: 2,
          },
        ],
        deliveryAddress: {
          address: 'Gedung Menara Mandiri Lt 12, Jakarta',
          latitude: -6.223,
          longitude: 106.809,
          notes: 'Titip di resepsionis lobby',
        },
        paymentMethod: 'WILLOW_PAY',
      })

      expect(order.id).toContain('FOOD-ORD-')
      expect(order.userId).toBe(auth.userId)
      expect(order.subtotal).toBe(28000 * 2 + 6000 * 2) // 56000 + 12000 = 68000
      expect(order.deliveryFee).toBe(10000)
      expect(order.totalAmount).toBe(78000)
      expect(order.status).toBe('PENDING')
      expect(order.driverName).toBeDefined()

      const fetched = await controller.getFoodOrder(auth, order.id)
      expect(fetched.id).toBe(order.id)
      expect(fetched.totalAmount).toBe(78000)
    })

    it('prevents another user from reading a food order and binds userId strictly to caller', async () => {
      const parsed = createFoodOrderSchema.parse({
        merchantId: 'food-m-01',
        userId: otherAuth.userId, // caller-supplied userId must be stripped
        items: [
          {
            itemId: 'menu-gp-1',
            name: 'Paket Ayam Geprek',
            price: 28000,
            quantity: 1,
          },
        ],
        deliveryAddress: {
          address: 'Jl. Gatot Subroto Kav 1',
          latitude: -6.23,
          longitude: 106.81,
        },
        paymentMethod: 'WILLOW_PAY',
      })
      expect('userId' in parsed).toBe(false)

      const order = await controller.createFoodOrder(auth, parsed)
      expect(order.userId).toBe(auth.userId)

      await expect(controller.getFoodOrder(otherAuth, order.id)).rejects.toThrow(NotFoundException)
      await expect(controller.getFoodOrder(auth, '   ')).rejects.toThrow(NotFoundException)
      await expect(
        controller.getFoodOrder({ userId: '   ', sessionId: 's-empty', installationId: 'i-empty' }, order.id),
      ).rejects.toThrow(UnauthorizedException)
    })
  })

  // ── 2. Transport & Ride-Hailing Partner Service ─────────────────────

  describe('2. Transport & Ride-Hailing Partner Service', () => {
    it('validates transport schemas strictly', () => {
      expect(() => transportEstimateSchema.parse({})).toThrow()
      expect(() =>
        createTransportBookingSchema.parse({
          origin: { name: 'Origin', latitude: -6.2, longitude: 106.8 },
          destination: { name: 'Dest', latitude: -6.25, longitude: 106.85 },
          vehicleType: 'INVALID_VEHICLE',
        }),
      ).toThrow()
    })

    it('returns fare estimates for motorbike and car rides', async () => {
      const estimates = await controller.getTransportEstimate(auth, {
        origin: { name: 'Plaza Indonesia', latitude: -6.193, longitude: 106.822 },
        destination: { name: 'Pacific Place SCBD', latitude: -6.225, longitude: 106.809 },
      })

      expect(estimates.length).toBe(3)
      const bike = estimates.find((e) => e.vehicleType === 'RIDE_BIKE')
      const car = estimates.find((e) => e.vehicleType === 'RIDE_CAR')

      expect(bike).toBeDefined()
      expect(car).toBeDefined()
      expect(bike!.estimatedFare).toBeGreaterThan(0)
      expect(car!.estimatedFare).toBeGreaterThan(bike!.estimatedFare)
    })

    it('creates transport booking, assigns driver, and allows cancellation', async () => {
      const booking = await controller.createTransportBooking(auth, {
        origin: { name: 'Stasiun MRT Bundaran HI', latitude: -6.195, longitude: 106.823 },
        destination: { name: 'Menara BCA', latitude: -6.196, longitude: 106.822 },
        vehicleType: 'RIDE_BIKE',
        paymentMethod: 'WILLOW_PAY',
      })

      expect(booking.id).toContain('RIDE-')
      expect(booking.userId).toBe(auth.userId)
      expect(booking.status).toBe('DRIVER_ASSIGNED')
      expect(booking.driver?.name).toBeDefined()
      expect(booking.driver?.vehiclePlate).toBeDefined()

      const fetched = await controller.getTransportBooking(auth, booking.id)
      expect(fetched.id).toBe(booking.id)

      const cancelled = await controller.cancelTransportBooking(auth, booking.id, {
        reason: 'Berubah pikiran, naik MRT saja',
      })
      expect(cancelled.status).toBe('CANCELLED')
      expect(cancelled.cancellationReason).toBe('Berubah pikiran, naik MRT saja')
    })

    it('prevents another user from reading or cancelling a transport booking', async () => {
      const parsed = createTransportBookingSchema.parse({
        userId: otherAuth.userId, // caller-supplied userId must be stripped
        origin: { name: 'Grand Indonesia', latitude: -6.195, longitude: 106.82 },
        destination: { name: 'FX Sudirman', latitude: -6.224, longitude: 106.804 },
        vehicleType: 'RIDE_CAR',
        paymentMethod: 'WILLOW_PAY',
      })
      expect('userId' in parsed).toBe(false)

      const booking = await controller.createTransportBooking(auth, parsed)
      expect(booking.userId).toBe(auth.userId)

      await expect(controller.getTransportBooking(otherAuth, booking.id)).rejects.toThrow(NotFoundException)
      await expect(
        controller.cancelTransportBooking(otherAuth, booking.id, { reason: 'hijack attempt' }),
      ).rejects.toThrow(NotFoundException)

      // Owner's booking must remain untouched after cross-user cancel attempt
      const stillActive = await controller.getTransportBooking(auth, booking.id)
      expect(stillActive.status).toBe('DRIVER_ASSIGNED')
      expect(stillActive.cancellationReason).toBeUndefined()
    })
  })

  // ── 3. Bill Payment PLN / PDAM Partner Service ─────────────────────

  describe('3. Bill Payment PLN / PDAM Partner Service', () => {
    it('validates bill inquiry and payment schemas strictly', () => {
      expect(() => billInquirySchema.parse({})).toThrow()
      expect(() => billPaymentSchema.parse({})).toThrow()
      expect(() => billPaymentSchema.parse({ inquiryId: '   ' })).toThrow()
    })

    it('performs PLN prepaid electricity token inquiry and processes payment', async () => {
      const inquiry = await controller.billInquiry(auth, {
        billerType: 'PLN_PREPAID',
        customerNumber: '32145678901',
        nominal: 100000,
      })

      expect(inquiry.inquiryId).toContain('INQ-')
      expect(inquiry.userId).toBe(auth.userId)
      expect(inquiry.billerType).toBe('PLN_PREPAID')
      expect(inquiry.customerNumber).toBe('32145678901')
      expect(inquiry.billAmount).toBe(100000)
      expect(inquiry.adminFee).toBe(2500)
      expect(inquiry.totalAmount).toBe(102500)

      const payment = await controller.payBill(auth, {
        inquiryId: inquiry.inquiryId,
        paymentMethod: 'WILLOW_PAY',
      })

      expect(payment.status).toBe('SUCCESS')
      expect(payment.userId).toBe(auth.userId)
      expect(payment.transactionId).toContain('BILL-TX-')
      expect(payment.totalPaid).toBe(102500)
      expect(payment.tokenCode).toBeDefined() // PLN token code generated
      expect(payment.receiptNumber).toBeDefined()
    })

    it('performs PDAM water bill inquiry and processes payment', async () => {
      const inquiry = await controller.billInquiry(auth, {
        billerType: 'PDAM',
        customerNumber: 'PDAM-JKT-99881',
      })

      expect(inquiry.inquiryId).toBeDefined()
      expect(inquiry.userId).toBe(auth.userId)
      expect(inquiry.billerType).toBe('PDAM')
      expect(inquiry.providerName).toContain('PDAM')
      expect(inquiry.billAmount).toBeGreaterThan(0)

      const payment = await controller.payBill(auth, {
        inquiryId: inquiry.inquiryId,
        paymentMethod: 'WILLOW_PAY',
      })

      expect(payment.status).toBe('SUCCESS')
      expect(payment.userId).toBe(auth.userId)
      expect(payment.receiptNumber).toBeDefined()
    })

    it('prevents another user from paying a bill inquiry and rejects double payment', async () => {
      const inquiry = await controller.billInquiry(auth, {
        billerType: 'PLN_PREPAID',
        customerNumber: '99887766554',
        nominal: 50000,
      })
      expect(inquiry.userId).toBe(auth.userId)

      await expect(
        controller.payBill(otherAuth, {
          inquiryId: inquiry.inquiryId,
          paymentMethod: 'WILLOW_PAY',
        }),
      ).rejects.toThrow(NotFoundException)

      // Owner can still pay the inquiry after a stranger's attempt was refused
      const payment = await controller.payBill(auth, {
        inquiryId: inquiry.inquiryId,
        paymentMethod: 'WILLOW_PAY',
      })
      expect(payment.status).toBe('SUCCESS')
      expect(payment.userId).toBe(auth.userId)

      // Replaying payment on an already-paid inquiry must be rejected
      await expect(
        controller.payBill(auth, {
          inquiryId: inquiry.inquiryId,
          paymentMethod: 'WILLOW_PAY',
        }),
      ).rejects.toThrow(BadRequestException)
    })
  })

  // ── 4. Event Tickets Partner Service ───────────────────────────────

  describe('4. Event Tickets Partner Service', () => {
    it('validates event schemas strictly', () => {
      expect(() => listEventsQuerySchema.parse({ category: 'UNKNOWN' })).toThrow()
      expect(() =>
        createEventOrderSchema.parse({
          eventId: 'evt-tech-2026',
          tierId: 'tier-early-bird',
          quantity: 0,
          attendees: [],
        }),
      ).toThrow()
    })

    it('lists partner events and queries by keyword / category', async () => {
      const events = await controller.listEvents(auth, {})
      expect(events.length).toBeGreaterThan(0)
      expect(events.some((e) => e.id === 'evt-tech-2026')).toBe(true)

      const techEvents = await controller.listEvents(auth, { category: 'TECH_CONFERENCE' })
      expect(techEvents.every((e) => e.category === 'TECH_CONFERENCE')).toBe(true)
    })

    it('gets event details and seat tiers', async () => {
      const event = await controller.getEvent(auth, 'evt-tech-2026')
      expect(event.id).toBe('evt-tech-2026')
      expect(event.title).toContain('Tech Summit')
      expect(event.ticketTiers.length).toBeGreaterThan(0)
    })

    it('orders event tickets and receives unique e-ticket codes for attendees', async () => {
      const order = await controller.createEventOrder(auth, {
        eventId: 'evt-tech-2026',
        tierId: 'tier-early-bird',
        quantity: 2,
        attendees: [
          {
            name: 'Andi Pratama',
            email: 'andi@willow.app',
            idNumber: '3171012345678901',
            phoneNumber: '+6281234567890',
          },
          {
            name: 'Budi Santoso',
            email: 'budi@willow.app',
            idNumber: '3171012345678902',
            phoneNumber: '+6281234567891',
          },
        ],
        paymentMethod: 'WILLOW_PAY',
      })

      expect(order.id).toContain('TICKET-ORD-')
      expect(order.userId).toBe(auth.userId)
      expect(order.quantity).toBe(2)
      expect(order.unitPrice).toBe(350000)
      expect(order.totalAmount).toBe(700000)
      expect(order.ticketCodes.length).toBe(2)
      expect(order.status).toBe('CONFIRMED')

      const fetched = await controller.getEventOrder(auth, order.id)
      expect(fetched.id).toBe(order.id)
      expect(fetched.totalAmount).toBe(700000)
    })

    it('prevents another user from reading an event order and binds userId strictly to caller', async () => {
      const parsed = createEventOrderSchema.parse({
        userId: otherAuth.userId, // caller-supplied userId must be stripped
        eventId: 'evt-tech-2026',
        tierId: 'tier-early-bird',
        quantity: 1,
        attendees: [
          {
            name: 'Citra Lestari',
            email: 'citra@willow.app',
            idNumber: '3171012345678999',
          },
        ],
        paymentMethod: 'WILLOW_PAY',
      })
      expect('userId' in parsed).toBe(false)

      const order = await controller.createEventOrder(auth, parsed)
      expect(order.userId).toBe(auth.userId)

      await expect(controller.getEventOrder(otherAuth, order.id)).rejects.toThrow(NotFoundException)
      await expect(controller.getEventOrder(auth, '   ')).rejects.toThrow(NotFoundException)
    })
  })

  // ── 5. HTTP Pipeline Authorization & IDOR Enforcement ──────────────

  describe('5. HTTP Pipeline Authorization & IDOR Enforcement', () => {
    let app: INestApplication
    let baseUrl: string

    const userA = {
      userId: '11111111-1111-4111-8111-111111111111',
      sessionId: 'aaaa1111-1111-4111-8111-111111111111',
    }
    const userB = {
      userId: '22222222-2222-4222-8222-222222222222',
      sessionId: 'bbbb2222-2222-4222-8222-222222222222',
    }
    const tokens: Record<string, { userId: string; sessionId: string }> = {
      'token-user-a': userA,
      'token-user-b': userB,
    }

    async function requestJson(
      method: 'GET' | 'POST',
      path: string,
      token?: string,
      body?: Record<string, unknown>,
    ): Promise<{ status: number; body: Record<string, unknown> }> {
      const headers: Record<string, string> = {}
      if (token) headers.authorization = `Bearer ${token}`
      if (body !== undefined) headers['content-type'] = 'application/json'

      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      })
      const parsed = (await response.json().catch(() => ({}))) as Record<string, unknown>
      return { status: response.status, body: parsed }
    }

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        controllers: [EcosystemController],
        providers: [EcosystemService],
      })
        .overrideGuard(AuthGuard)
        .useValue({
          canActivate: (context: {
            switchToHttp: () => {
              getRequest: () => { headers: Record<string, string | undefined>; auth?: unknown }
            }
          }) => {
            const req = context.switchToHttp().getRequest()
            const header = req.headers.authorization
            const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined
            if (!token || !tokens[token]) {
              throw new UnauthorizedException('Sign in to continue.')
            }
            req.auth = tokens[token]
            return true
          },
        })
        .compile()

      app = moduleRef.createNestApplication()
      await app.listen(0)
      baseUrl = await app.getUrl()
    })

    afterAll(async () => {
      await app.close()
    })

    it('rejects unauthenticated requests across ecosystem routes with 401', async () => {
      const merchants = await requestJson('GET', '/ecosystem/food/merchants')
      expect(merchants.status).toBe(401)

      const events = await requestJson('GET', '/ecosystem/events')
      expect(events.status).toBe(401)
    })

    it('enforces cross-user isolation and ignores caller-supplied userId across all user-owned ecosystem routes', async () => {
      const userAId = userA.userId
      const userBId = userB.userId

      // 1. Food order created by User A (attempting to spoof userId = User B)
      const createFood = await requestJson('POST', '/ecosystem/food/orders', 'token-user-a', {
        userId: userBId,
        merchantId: 'food-m-01',
        items: [{ itemId: 'menu-gp-1', name: 'Paket Ayam Geprek', price: 28000, quantity: 1 }],
        deliveryAddress: { address: 'Jl. Thamrin No 1', latitude: -6.19, longitude: 106.82 },
      })
      expect(createFood.status).toBe(201)
      expect(createFood.body.userId).toBe(userAId)
      const foodOrderId = createFood.body.id as string

      expect((await requestJson('GET', `/ecosystem/food/orders/${foodOrderId}`, 'token-user-b')).status).toBe(404)
      expect((await requestJson('GET', `/ecosystem/food/orders/${foodOrderId}`, 'token-user-a')).status).toBe(200)

      // 2. Transport booking created by User A (attempting to spoof userId = User B)
      const createBooking = await requestJson('POST', '/ecosystem/transport/bookings', 'token-user-a', {
        userId: userBId,
        origin: { name: 'Monas', latitude: -6.175, longitude: 106.827 },
        destination: { name: 'SCBD', latitude: -6.225, longitude: 106.809 },
        vehicleType: 'RIDE_BIKE',
      })
      expect(createBooking.status).toBe(201)
      expect(createBooking.body.userId).toBe(userAId)
      const bookingId = createBooking.body.id as string

      expect((await requestJson('GET', `/ecosystem/transport/bookings/${bookingId}`, 'token-user-b')).status).toBe(404)
      expect(
        (
          await requestJson('POST', `/ecosystem/transport/bookings/${bookingId}/cancel`, 'token-user-b', {
            reason: 'unauthorized cancel',
          })
        ).status,
      ).toBe(404)

      const ownerBooking = await requestJson('GET', `/ecosystem/transport/bookings/${bookingId}`, 'token-user-a')
      expect(ownerBooking.status).toBe(200)
      expect(ownerBooking.body.status).toBe('DRIVER_ASSIGNED')

      const ownerCancel = await requestJson(
        'POST',
        `/ecosystem/transport/bookings/${bookingId}/cancel`,
        'token-user-a',
        { reason: 'owner cancel' },
      )
      expect(ownerCancel.status).toBe(200)
      expect(ownerCancel.body.status).toBe('CANCELLED')

      // 3. Bill inquiry created by User A cannot be paid by User B
      const createInquiry = await requestJson('POST', '/ecosystem/bills/inquiry', 'token-user-a', {
        userId: userBId,
        billerType: 'PLN_PREPAID',
        customerNumber: '55443322110',
        nominal: 50000,
      })
      expect(createInquiry.status).toBe(200)
      expect(createInquiry.body.userId).toBe(userAId)
      const inquiryId = createInquiry.body.inquiryId as string

      expect(
        (
          await requestJson('POST', '/ecosystem/bills/pay', 'token-user-b', {
            inquiryId,
            paymentMethod: 'WILLOW_PAY',
          })
        ).status,
      ).toBe(404)

      const ownerPay = await requestJson('POST', '/ecosystem/bills/pay', 'token-user-a', {
        userId: userBId,
        inquiryId,
        paymentMethod: 'WILLOW_PAY',
      })
      expect(ownerPay.status).toBe(200)
      expect(ownerPay.body.userId).toBe(userAId)

      // 4. Event order created by User A (attempting to spoof userId = User B)
      const createEventOrder = await requestJson('POST', '/ecosystem/events/orders', 'token-user-a', {
        userId: userBId,
        eventId: 'evt-tech-2026',
        tierId: 'tier-early-bird',
        quantity: 1,
        attendees: [
          {
            name: 'Dian Sastro',
            email: 'dian@willow.app',
            idNumber: '3171012345678001',
          },
        ],
      })
      expect(createEventOrder.status).toBe(201)
      expect(createEventOrder.body.userId).toBe(userAId)
      const eventOrderId = createEventOrder.body.id as string

      expect((await requestJson('GET', `/ecosystem/events/orders/${eventOrderId}`, 'token-user-b')).status).toBe(404)
      expect((await requestJson('GET', `/ecosystem/events/orders/${eventOrderId}`, 'token-user-a')).status).toBe(200)
    })
  })
})
