import { z } from 'zod'

// ── 1. Food Delivery DTOs ──────────────────────────────────────────

export const listFoodMerchantsQuerySchema = z.object({
  category: z.enum(['ALL', 'FAST_FOOD', 'INDONESIAN', 'BEVERAGES', 'SNACKS', 'JAPANESE', 'WESTERN']).optional(),
  query: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const foodOrderItemSchema = z.object({
  itemId: z.string().trim().min(1),
  name: z.string().trim().min(1),
  price: z.number().int().positive(),
  quantity: z.number().int().positive(),
  notes: z.string().max(200).optional(),
})

export const foodDeliveryAddressSchema = z.object({
  address: z.string().trim().min(1),
  latitude: z.number(),
  longitude: z.number(),
  notes: z.string().optional(),
})

export const createFoodOrderSchema = z.object({
  merchantId: z.string().trim().min(1),
  items: z.array(foodOrderItemSchema).min(1),
  deliveryAddress: foodDeliveryAddressSchema,
  paymentMethod: z.enum(['WILLOW_PAY', 'QRIS', 'CASH_ON_DELIVERY']).default('WILLOW_PAY'),
  notes: z.string().max(255).optional(),
})

export type ListFoodMerchantsQuery = z.infer<typeof listFoodMerchantsQuerySchema>
export type FoodOrderItem = z.infer<typeof foodOrderItemSchema>
export type FoodDeliveryAddress = z.infer<typeof foodDeliveryAddressSchema>
export type CreateFoodOrderInput = z.infer<typeof createFoodOrderSchema>

// ── 2. Transport DTOs ──────────────────────────────────────────────

export const transportLocationSchema = z.object({
  name: z.string().trim().min(1),
  latitude: z.number(),
  longitude: z.number(),
  notes: z.string().optional(),
})

export const transportEstimateSchema = z.object({
  origin: transportLocationSchema,
  destination: transportLocationSchema,
  vehicleType: z.enum(['RIDE_BIKE', 'RIDE_CAR', 'RIDE_CAR_XL']).optional(),
})

export const createTransportBookingSchema = z.object({
  origin: transportLocationSchema,
  destination: transportLocationSchema,
  vehicleType: z.enum(['RIDE_BIKE', 'RIDE_CAR', 'RIDE_CAR_XL']),
  paymentMethod: z.enum(['WILLOW_PAY', 'QRIS', 'CASH']).default('WILLOW_PAY'),
  notes: z.string().max(255).optional(),
})

export const cancelBookingSchema = z.object({
  reason: z.string().max(255).optional(),
})

export type TransportLocation = z.infer<typeof transportLocationSchema>
export type TransportEstimateInput = z.infer<typeof transportEstimateSchema>
export type CreateTransportBookingInput = z.infer<typeof createTransportBookingSchema>
export type CancelBookingInput = z.infer<typeof cancelBookingSchema>

// ── 3. Bill Payment PLN / PDAM DTOs ────────────────────────────────

export const billInquirySchema = z.object({
  billerType: z.enum(['PLN_PREPAID', 'PLN_POSTPAID', 'PDAM', 'BPJS_KESEHATAN', 'INTERNET_TELCO']),
  customerNumber: z.string().trim().min(4).max(30),
  providerId: z.string().optional(),
  nominal: z.number().int().positive().optional(),
})

export const billPaymentSchema = z.object({
  inquiryId: z.string().trim().min(1),
  paymentMethod: z.enum(['WILLOW_PAY', 'VIRTUAL_ACCOUNT_BCA', 'QRIS']).default('WILLOW_PAY'),
})

export type BillInquiryInput = z.infer<typeof billInquirySchema>
export type BillPaymentInput = z.infer<typeof billPaymentSchema>

// ── 4. Event Tickets DTOs ──────────────────────────────────────────

export const listEventsQuerySchema = z.object({
  category: z.enum(['ALL', 'CONCERT', 'FESTIVAL', 'TECH_CONFERENCE', 'EXHIBITION', 'SPORTS']).optional(),
  query: z.string().optional(),
  city: z.string().optional(),
})

export const eventAttendeeSchema = z.object({
  name: z.string().trim().min(1),
  email: z.string().email(),
  idNumber: z.string().trim().min(4),
  phoneNumber: z.string().optional(),
})

export const createEventOrderSchema = z.object({
  eventId: z.string().trim().min(1),
  tierId: z.string().trim().min(1),
  quantity: z.number().int().min(1).max(10),
  attendees: z.array(eventAttendeeSchema).min(1),
  paymentMethod: z.enum(['WILLOW_PAY', 'QRIS', 'VIRTUAL_ACCOUNT']).default('WILLOW_PAY'),
})

export type ListEventsQuery = z.infer<typeof listEventsQuerySchema>
export type EventAttendee = z.infer<typeof eventAttendeeSchema>
export type CreateEventOrderInput = z.infer<typeof createEventOrderSchema>
