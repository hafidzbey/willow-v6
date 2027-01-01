import {
  Injectable,
  NotFoundException,
  BadRequestException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import type { Actor } from '../authz/authz.service'
import type {
  ListFoodMerchantsQuery,
  CreateFoodOrderInput,
  TransportEstimateInput,
  CreateTransportBookingInput,
  CancelBookingInput,
  BillInquiryInput,
  BillPaymentInput,
  ListEventsQuery,
  CreateEventOrderInput,
} from './dto'

// ── Ecosystem Domain Models ─────────────────────────────────────────

export interface FoodMenuItem {
  id: string
  name: string
  description: string
  price: number
  imageUrl: string
  isAvailable: boolean
}

export interface FoodMerchant {
  id: string
  name: string
  category: 'FAST_FOOD' | 'INDONESIAN' | 'BEVERAGES' | 'SNACKS' | 'JAPANESE' | 'WESTERN'
  rating: number
  ratingCount: number
  deliveryFee: number
  estimatedDeliveryMinutes: number
  imageUrl: string
  address: string
  latitude: number
  longitude: number
  isOpen: boolean
  menu: FoodMenuItem[]
}

export interface FoodOrder {
  id: string
  userId: string
  merchantId: string
  merchantName: string
  items: Array<{
    itemId: string
    name: string
    price: number
    quantity: number
    notes?: string
  }>
  subtotal: number
  deliveryFee: number
  totalAmount: number
  currency: string
  status: 'PENDING' | 'PREPARING' | 'PICKED_UP' | 'DELIVERED' | 'CANCELLED'
  deliveryAddress: {
    address: string
    latitude: number
    longitude: number
    notes?: string
  }
  paymentMethod: string
  driverName?: string
  driverPhone?: string
  createdAt: string
  updatedAt: string
}

export interface TransportRideOption {
  vehicleType: 'RIDE_BIKE' | 'RIDE_CAR' | 'RIDE_CAR_XL'
  name: string
  estimatedFare: number
  currency: string
  estimatedDurationMinutes: number
  estimatedDistanceKm: number
  pickupEtaMinutes: number
}

export interface TransportBooking {
  id: string
  userId: string
  vehicleType: 'RIDE_BIKE' | 'RIDE_CAR' | 'RIDE_CAR_XL'
  origin: {
    name: string
    latitude: number
    longitude: number
    notes?: string
  }
  destination: {
    name: string
    latitude: number
    longitude: number
    notes?: string
  }
  fare: number
  currency: string
  distanceKm: number
  status: 'SEARCHING_DRIVER' | 'DRIVER_ASSIGNED' | 'ARRIVED_AT_PICKUP' | 'ON_TRIP' | 'COMPLETED' | 'CANCELLED'
  driver?: {
    id: string
    name: string
    vehiclePlate: string
    vehicleModel: string
    rating: number
    phoneNumber: string
  }
  paymentMethod: string
  cancellationReason?: string
  createdAt: string
  updatedAt: string
}

export interface BillInquiryResult {
  inquiryId: string
  userId: string
  billerType: 'PLN_PREPAID' | 'PLN_POSTPAID' | 'PDAM' | 'BPJS_KESEHATAN' | 'INTERNET_TELCO'
  customerNumber: string
  customerName: string
  providerName: string
  billPeriod?: string
  billAmount: number
  adminFee: number
  totalAmount: number
  currency: string
  details?: Record<string, unknown>
  expiresAt: string
}

export interface BillPaymentResult {
  transactionId: string
  inquiryId: string
  userId: string
  billerType: string
  customerNumber: string
  customerName: string
  amount: number
  adminFee: number
  totalPaid: number
  currency: string
  status: 'SUCCESS' | 'PENDING' | 'FAILED'
  tokenCode?: string // e.g. for PLN prepaid token
  receiptNumber: string
  paidAt: string
}

interface StoredBillInquiry {
  inquiry: BillInquiryResult
  paid: boolean
}

export interface EventTicketTier {
  id: string
  name: string
  description: string
  price: number
  availableSeats: number
  soldOut: boolean
}

export interface PartnerEvent {
  id: string
  title: string
  category: 'CONCERT' | 'FESTIVAL' | 'TECH_CONFERENCE' | 'EXHIBITION' | 'SPORTS'
  description: string
  venue: string
  city: string
  eventDate: string
  bannerUrl: string
  organizer: string
  ticketTiers: EventTicketTier[]
}

export interface EventOrder {
  id: string
  userId: string
  eventId: string
  eventTitle: string
  tierId: string
  tierName: string
  quantity: number
  unitPrice: number
  totalAmount: number
  currency: string
  status: 'CONFIRMED' | 'PAID' | 'CANCELLED'
  paymentMethod: string
  ticketCodes: string[]
  attendees: Array<{
    name: string
    email: string
    idNumber: string
    phoneNumber?: string
  }>
  createdAt: string
}

@Injectable()
export class EcosystemService {
  private readonly logger = new Logger(EcosystemService.name)

  // ── In-Memory Ecosystem Stores ─────────────────────────────────────
  private readonly foodMerchants = new Map<string, FoodMerchant>()
  private readonly foodOrders = new Map<string, FoodOrder>()
  private readonly transportBookings = new Map<string, TransportBooking>()
  private readonly billInquiries = new Map<string, StoredBillInquiry>()
  private readonly billPayments = new Map<string, BillPaymentResult>()
  private readonly events = new Map<string, PartnerEvent>()
  private readonly eventOrders = new Map<string, EventOrder>()

  constructor() {
    this.seedEcosystemData()
  }

  private requireActorUserId(actor: Actor): string {
    const userId = actor?.userId?.trim()
    if (!userId) {
      throw new UnauthorizedException('Authenticated user identity is required')
    }
    return userId
  }

  private normalizeId(id: string | undefined, resourceName: string): string {
    const normalized = id?.trim()
    if (!normalized) {
      throw new NotFoundException(`${resourceName} not found`)
    }
    return normalized
  }

  private seedEcosystemData() {
    // 1. Food Merchants
    const merchantGeprek: FoodMerchant = {
      id: 'food-m-01',
      name: 'Ayam Geprek Juara Nusantara',
      category: 'INDONESIAN',
      rating: 4.8,
      ratingCount: 1250,
      deliveryFee: 10000,
      estimatedDeliveryMinutes: 25,
      imageUrl: 'https://assets.willow.app/ecosystem/food/geprek.png',
      address: 'Jl. Senopati No. 45, Jakarta Selatan',
      latitude: -6.2297,
      longitude: 106.8074,
      isOpen: true,
      menu: [
        {
          id: 'menu-gp-1',
          name: 'Paket Ayam Geprek Sambal Korek + Nasi',
          description: 'Ayam goreng crispy digeprek dengan sambal korek pedas segar dan nasi pulen.',
          price: 28000,
          imageUrl: 'https://assets.willow.app/ecosystem/food/menu_geprek_korek.png',
          isAvailable: true,
        },
        {
          id: 'menu-gp-2',
          name: 'Es Teh Manis Jumbo',
          description: 'Es teh manis segar ukuran 500ml melati asli.',
          price: 6000,
          imageUrl: 'https://assets.willow.app/ecosystem/food/menu_es_teh.png',
          isAvailable: true,
        },
      ],
    }

    const merchantKopi: FoodMerchant = {
      id: 'food-m-02',
      name: 'Kopi Kenangan Mantan',
      category: 'BEVERAGES',
      rating: 4.9,
      ratingCount: 3400,
      deliveryFee: 8000,
      estimatedDeliveryMinutes: 15,
      imageUrl: 'https://assets.willow.app/ecosystem/food/kopi.png',
      address: 'SCBD Park Lot 8, Jakarta',
      latitude: -6.2253,
      longitude: 106.8098,
      isOpen: true,
      menu: [
        {
          id: 'menu-kp-1',
          name: 'Kopi Kenangan Mantan (Large)',
          description: 'Espresso dengan susu segar dan gula aren murni khas Indonesia.',
          price: 24000,
          imageUrl: 'https://assets.willow.app/ecosystem/food/menu_kopi_mantan.png',
          isAvailable: true,
        },
        {
          id: 'menu-kp-2',
          name: 'Roti Coklat Klasik',
          description: 'Roti lembut isi coklat lumer lezat.',
          price: 12000,
          imageUrl: 'https://assets.willow.app/ecosystem/food/menu_roti.png',
          isAvailable: true,
        },
      ],
    }

    this.foodMerchants.set(merchantGeprek.id, merchantGeprek)
    this.foodMerchants.set(merchantKopi.id, merchantKopi)

    // 2. Events
    const techConf: PartnerEvent = {
      id: 'evt-tech-2026',
      title: 'Indonesia Super-App Tech Summit 2026',
      category: 'TECH_CONFERENCE',
      description: 'Konferensi teknologi super-app terbesar di Asia Tenggara mengenai AI, E2EE, dan Mini-Apps.',
      venue: 'Jakarta Convention Center (JCC) Hall A',
      city: 'Jakarta',
      eventDate: '2026-11-20T09:00:00.000Z',
      bannerUrl: 'https://assets.willow.app/ecosystem/events/tech_summit_2026.png',
      organizer: 'Willow Ecosystem Foundation',
      ticketTiers: [
        {
          id: 'tier-early-bird',
          name: 'Early Bird Ticket',
          description: 'Akses penuh ke semua stage dan keynote selama 2 hari.',
          price: 350000,
          availableSeats: 500,
          soldOut: false,
        },
        {
          id: 'tier-vip',
          name: 'VIP All-Access & Networking Pass',
          description: 'Akses VIP lounge, reserved seat baris depan, dan gala dinner pembicara.',
          price: 1500000,
          availableSeats: 100,
          soldOut: false,
        },
      ],
    }

    const musicFest: PartnerEvent = {
      id: 'evt-sound-fest',
      title: 'Jakarta Soundwave Music Festival 2026',
      category: 'CONCERT',
      description: 'Festival musik live menampilkan artis ternama indie, pop, dan electronic.',
      venue: 'Stadion Madya GBK Senayan',
      city: 'Jakarta',
      eventDate: '2026-10-15T16:00:00.000Z',
      bannerUrl: 'https://assets.willow.app/ecosystem/events/soundwave_2026.png',
      organizer: 'Soundwave Live Indonesia',
      ticketTiers: [
        {
          id: 'tier-festival-ga',
          name: 'General Admission Festival',
          description: 'Standing access area festival panggung utama.',
          price: 250000,
          availableSeats: 2500,
          soldOut: false,
        },
      ],
    }

    this.events.set(techConf.id, techConf)
    this.events.set(musicFest.id, musicFest)
  }

  // ── 1. Food Delivery Partner Service ───────────────────────────────

  async listFoodMerchants(query?: ListFoodMerchantsQuery): Promise<FoodMerchant[]> {
    let list = Array.from(this.foodMerchants.values())

    if (query?.category && query.category !== 'ALL') {
      list = list.filter((m) => m.category === query.category)
    }

    if (query?.query) {
      const q = query.query.toLowerCase()
      list = list.filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.menu.some((item) => item.name.toLowerCase().includes(q) || item.description.toLowerCase().includes(q)),
      )
    }

    if (query?.limit) {
      list = list.slice(0, query.limit)
    }

    return list
  }

  async getFoodMerchant(merchantId: string): Promise<FoodMerchant> {
    const id = this.normalizeId(merchantId, 'Food merchant')
    const merchant = this.foodMerchants.get(id)
    if (!merchant) {
      throw new NotFoundException(`Food merchant ${id} not found`)
    }
    return merchant
  }

  async createFoodOrder(actor: Actor, input: CreateFoodOrderInput): Promise<FoodOrder> {
    const userId = this.requireActorUserId(actor)
    const merchant = await this.getFoodMerchant(input.merchantId)
    if (!merchant.isOpen) {
      throw new BadRequestException(`Merchant ${merchant.name} is currently closed`)
    }

    let subtotal = 0
    const orderedItems = []

    for (const itemInput of input.items) {
      const menuItem = merchant.menu.find((m) => m.id === itemInput.itemId)
      if (!menuItem) {
        throw new BadRequestException(`Menu item ${itemInput.itemId} does not exist in merchant ${merchant.name}`)
      }
      if (!menuItem.isAvailable) {
        throw new BadRequestException(`Menu item ${menuItem.name} is currently sold out`)
      }

      const itemTotal = menuItem.price * itemInput.quantity
      subtotal += itemTotal
      orderedItems.push({
        itemId: menuItem.id,
        name: menuItem.name,
        price: menuItem.price,
        quantity: itemInput.quantity,
        notes: itemInput.notes,
      })
    }

    const deliveryFee = merchant.deliveryFee
    const totalAmount = subtotal + deliveryFee
    const orderId = `FOOD-ORD-${Date.now()}-${randomUUID().slice(0, 6)}`

    const order: FoodOrder = {
      id: orderId,
      userId,
      merchantId: merchant.id,
      merchantName: merchant.name,
      items: orderedItems,
      subtotal,
      deliveryFee,
      totalAmount,
      currency: 'IDR',
      status: 'PENDING',
      deliveryAddress: { ...input.deliveryAddress },
      paymentMethod: input.paymentMethod,
      driverName: 'Pak Budi Hartono (Driver Willow)',
      driverPhone: '+6281234567890',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }

    this.foodOrders.set(orderId, order)
    this.logger.log(`Food order created: ${orderId} by user ${userId} total Rp ${totalAmount}`)
    return order
  }

  async getFoodOrder(actor: Actor, orderId: string): Promise<FoodOrder> {
    const userId = this.requireActorUserId(actor)
    const id = this.normalizeId(orderId, 'Food order')
    const order = this.foodOrders.get(id)
    if (!order || order.userId !== userId) {
      throw new NotFoundException(`Food order ${id} not found`)
    }
    return order
  }

  // ── 2. Transport & Ride-Hailing Partner Service ─────────────────────

  async getTransportEstimates(input: TransportEstimateInput): Promise<TransportRideOption[]> {
    // Haversine / Euclidean distance estimate simulation
    const latDiff = Math.abs(input.destination.latitude - input.origin.latitude)
    const lngDiff = Math.abs(input.destination.longitude - input.origin.longitude)
    const approximateDistKm = Math.max(1.5, Math.round(Math.sqrt(latDiff * latDiff + lngDiff * lngDiff) * 111 * 10) / 10)

    const bikeRatePerKm = 3000
    const bikeBaseFare = 10000
    const carRatePerKm = 6500
    const carBaseFare = 20000
    const carXlRatePerKm = 9000
    const carXlBaseFare = 30000

    const options: TransportRideOption[] = [
      {
        vehicleType: 'RIDE_BIKE',
        name: 'Willow Ride (Motor)',
        estimatedFare: Math.round(bikeBaseFare + approximateDistKm * bikeRatePerKm),
        currency: 'IDR',
        estimatedDurationMinutes: Math.round(approximateDistKm * 3 + 5),
        estimatedDistanceKm: approximateDistKm,
        pickupEtaMinutes: 3,
      },
      {
        vehicleType: 'RIDE_CAR',
        name: 'Willow Car (Mobil 4 Kursi)',
        estimatedFare: Math.round(carBaseFare + approximateDistKm * carRatePerKm),
        currency: 'IDR',
        estimatedDurationMinutes: Math.round(approximateDistKm * 4 + 8),
        estimatedDistanceKm: approximateDistKm,
        pickupEtaMinutes: 5,
      },
      {
        vehicleType: 'RIDE_CAR_XL',
        name: 'Willow Car XL (Mobil 6 Kursi)',
        estimatedFare: Math.round(carXlBaseFare + approximateDistKm * carXlRatePerKm),
        currency: 'IDR',
        estimatedDurationMinutes: Math.round(approximateDistKm * 4 + 8),
        estimatedDistanceKm: approximateDistKm,
        pickupEtaMinutes: 7,
      },
    ]

    if (input.vehicleType) {
      return options.filter((o) => o.vehicleType === input.vehicleType)
    }

    return options
  }

  async createTransportBooking(actor: Actor, input: CreateTransportBookingInput): Promise<TransportBooking> {
    const userId = this.requireActorUserId(actor)
    const estimates = await this.getTransportEstimates({
      origin: input.origin,
      destination: input.destination,
      vehicleType: input.vehicleType,
    })

    const selectedOption = estimates[0]
    if (!selectedOption) {
      throw new BadRequestException('No transport options available for selected route')
    }

    const bookingId = `RIDE-${Date.now()}-${randomUUID().slice(0, 6)}`
    const booking: TransportBooking = {
      id: bookingId,
      userId,
      vehicleType: input.vehicleType,
      origin: { ...input.origin },
      destination: { ...input.destination },
      fare: selectedOption.estimatedFare,
      currency: 'IDR',
      distanceKm: selectedOption.estimatedDistanceKm,
      status: 'DRIVER_ASSIGNED',
      driver: {
        id: `drv-${randomUUID().slice(0, 6)}`,
        name: 'Agus Setiawan',
        vehiclePlate: input.vehicleType === 'RIDE_BIKE' ? 'B 4567 KZZ' : 'B 1234 WLO',
        vehicleModel: input.vehicleType === 'RIDE_BIKE' ? 'Honda Vario 160' : 'Toyota Avanza Veloz',
        rating: 4.95,
        phoneNumber: '+6281399887766',
      },
      paymentMethod: input.paymentMethod,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }

    this.transportBookings.set(bookingId, booking)
    this.logger.log(`Transport booking created: ${bookingId} by ${userId}`)
    return booking
  }

  async getTransportBooking(actor: Actor, bookingId: string): Promise<TransportBooking> {
    const userId = this.requireActorUserId(actor)
    const id = this.normalizeId(bookingId, 'Transport booking')
    const booking = this.transportBookings.get(id)
    if (!booking || booking.userId !== userId) {
      throw new NotFoundException(`Transport booking ${id} not found`)
    }
    return booking
  }

  async cancelTransportBooking(actor: Actor, bookingId: string, input?: CancelBookingInput): Promise<TransportBooking> {
    const booking = await this.getTransportBooking(actor, bookingId)
    if (booking.status === 'COMPLETED' || booking.status === 'CANCELLED') {
      throw new BadRequestException(`Cannot cancel booking with status ${booking.status}`)
    }

    booking.status = 'CANCELLED'
    booking.cancellationReason = input?.reason ?? 'Dibatalkan oleh pengguna'
    booking.updatedAt = new Date().toISOString()

    this.transportBookings.set(booking.id, booking)
    return booking
  }

  // ── 3. Bill Payment PLN / PDAM Partner Service ─────────────────────

  async billInquiry(actor: Actor, input: BillInquiryInput): Promise<BillInquiryResult> {
    const userId = this.requireActorUserId(actor)
    const inquiryId = `INQ-${Date.now()}-${randomUUID().slice(0, 6)}`
    const adminFee = 2500

    let customerName = 'PELANGGAN SETIA WILLOW'
    let providerName = 'PT PLN (Persero)'
    let billAmount = 100000

    if (input.billerType === 'PLN_PREPAID') {
      providerName = 'PLN Token Listrik Prabayar'
      billAmount = input.nominal ?? 50000
      customerName = `A/N SUDIRMAN (${input.customerNumber})`
    } else if (input.billerType === 'PLN_POSTPAID') {
      providerName = 'PLN Tagihan Listrik Pascabayar'
      billAmount = 185400
      customerName = `A/N HENDRA KURNIAWAN (${input.customerNumber})`
    } else if (input.billerType === 'PDAM') {
      providerName = 'PAM JAYA / PDAM Tirta Asri'
      billAmount = 89600
      customerName = `A/N KELUARGA WIJAYA (${input.customerNumber})`
    } else if (input.billerType === 'BPJS_KESEHATAN') {
      providerName = 'BPJS Kesehatan Mandiri'
      billAmount = 150000
      customerName = `A/N RATNA DEWI (3 Anggota)`
    } else if (input.billerType === 'INTERNET_TELCO') {
      providerName = 'IndiHome / Telkom Fiber'
      billAmount = 375000
      customerName = `A/N AHMAD FAUZI`
    }

    const totalAmount = billAmount + adminFee
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString()

    const inquiry: BillInquiryResult = {
      inquiryId,
      userId,
      billerType: input.billerType,
      customerNumber: input.customerNumber,
      customerName,
      providerName,
      billPeriod: 'September 2026',
      billAmount,
      adminFee,
      totalAmount,
      currency: 'IDR',
      details: {
        tarifDaya: input.billerType.startsWith('PLN') ? 'R1/1300 VA' : undefined,
        standMeter: input.billerType === 'PDAM' ? '00452 - 00488 m3' : undefined,
      },
      expiresAt,
    }

    this.billInquiries.set(inquiryId, { inquiry, paid: false })
    return inquiry
  }

  async payBill(actor: Actor, input: BillPaymentInput): Promise<BillPaymentResult> {
    const userId = this.requireActorUserId(actor)
    const inquiryId = this.normalizeId(input.inquiryId, 'Inquiry session')
    const stored = this.billInquiries.get(inquiryId)
    if (!stored || stored.inquiry.userId !== userId) {
      throw new NotFoundException(`Inquiry session ${inquiryId} expired or not found`)
    }

    const { inquiry } = stored

    if (new Date(inquiry.expiresAt).getTime() < Date.now()) {
      throw new BadRequestException('Inquiry session has expired. Please re-check the bill.')
    }

    if (stored.paid) {
      throw new BadRequestException('Inquiry session has already been paid.')
    }

    stored.paid = true

    const txId = `BILL-TX-${Date.now()}-${randomUUID().slice(0, 6)}`
    const receiptNumber = `RCP-${Date.now().toString().slice(-8)}`
    const tokenCode = inquiry.billerType === 'PLN_PREPAID' ? '4589-2018-9943-1284-8821' : undefined

    const paymentResult: BillPaymentResult = {
      transactionId: txId,
      inquiryId: inquiry.inquiryId,
      userId,
      billerType: inquiry.billerType,
      customerNumber: inquiry.customerNumber,
      customerName: inquiry.customerName,
      amount: inquiry.billAmount,
      adminFee: inquiry.adminFee,
      totalPaid: inquiry.totalAmount,
      currency: 'IDR',
      status: 'SUCCESS',
      tokenCode,
      receiptNumber,
      paidAt: new Date().toISOString(),
    }

    this.billPayments.set(txId, paymentResult)
    this.logger.log(`Bill payment succeeded: ${txId} by user ${userId} for ${inquiry.billerType} (${inquiry.customerNumber})`)
    return paymentResult
  }

  // ── 4. Event Tickets Partner Service ───────────────────────────────

  async listEvents(query?: ListEventsQuery): Promise<PartnerEvent[]> {
    let list = Array.from(this.events.values())

    if (query?.category && query.category !== 'ALL') {
      list = list.filter((e) => e.category === query.category)
    }

    if (query?.city) {
      const city = query.city.toLowerCase()
      list = list.filter((e) => e.city.toLowerCase().includes(city))
    }

    if (query?.query) {
      const q = query.query.toLowerCase()
      list = list.filter(
        (e) =>
          e.title.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q) ||
          e.venue.toLowerCase().includes(q),
      )
    }

    return list
  }

  async getEvent(eventId: string): Promise<PartnerEvent> {
    const id = this.normalizeId(eventId, 'Event')
    const event = this.events.get(id)
    if (!event) {
      throw new NotFoundException(`Event ${id} not found`)
    }
    return event
  }

  async createEventOrder(actor: Actor, input: CreateEventOrderInput): Promise<EventOrder> {
    const userId = this.requireActorUserId(actor)
    const event = await this.getEvent(input.eventId)
    const tier = event.ticketTiers.find((t) => t.id === input.tierId)

    if (!tier) {
      throw new NotFoundException(`Ticket tier ${input.tierId} not found in event ${event.title}`)
    }

    if (tier.soldOut || tier.availableSeats < input.quantity) {
      throw new BadRequestException(`Not enough available seats in tier ${tier.name}`)
    }

    if (input.attendees.length !== input.quantity) {
      throw new BadRequestException(`Number of attendees (${input.attendees.length}) must match quantity (${input.quantity})`)
    }

    const totalAmount = tier.price * input.quantity
    const orderId = `TICKET-ORD-${Date.now()}-${randomUUID().slice(0, 6)}`
    const ticketCodes = Array.from({ length: input.quantity }, (_, idx) =>
      `TKT-${event.id.toUpperCase()}-${randomUUID().slice(0, 8).toUpperCase()}-${idx + 1}`,
    )

    tier.availableSeats -= input.quantity
    if (tier.availableSeats <= 0) {
      tier.soldOut = true
    }

    const order: EventOrder = {
      id: orderId,
      userId,
      eventId: event.id,
      eventTitle: event.title,
      tierId: tier.id,
      tierName: tier.name,
      quantity: input.quantity,
      unitPrice: tier.price,
      totalAmount,
      currency: 'IDR',
      status: 'CONFIRMED',
      paymentMethod: input.paymentMethod,
      ticketCodes,
      attendees: input.attendees.map((attendee) => ({ ...attendee })),
      createdAt: new Date().toISOString(),
    }

    this.eventOrders.set(orderId, order)
    this.logger.log(`Event ticket order created: ${orderId} by ${userId} for ${event.title}`)
    return order
  }

  async getEventOrder(actor: Actor, orderId: string): Promise<EventOrder> {
    const userId = this.requireActorUserId(actor)
    const id = this.normalizeId(orderId, 'Event order')
    const order = this.eventOrders.get(id)
    if (!order || order.userId !== userId) {
      throw new NotFoundException(`Event order ${id} not found`)
    }
    return order
  }
}
