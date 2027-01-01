import { z } from 'zod'

// ─────────────────────────────────────────────────────────────
// 1. Merchant Onboarding & Storefront DTOs
// ─────────────────────────────────────────────────────────────

export const merchantCategorySchema = z.enum([
  'FOOD_BEVERAGE',
  'FASHION',
  'ELECTRONICS',
  'BEAUTY_HEALTH',
  'GROCERIES',
  'HOME_LIVING',
  'SERVICES',
  'OTHER',
])

export type MerchantCategory = z.infer<typeof merchantCategorySchema>

export const merchantStatusSchema = z.enum([
  'PENDING_VERIFICATION',
  'VERIFIED',
  'ACTIVE',
  'INACTIVE',
  'SUSPENDED',
])

export type MerchantStatus = z.infer<typeof merchantStatusSchema>

export const bankAccountSchema = z.object({
  bankName: z.string().min(2).max(50),
  accountNumber: z.string().min(5).max(30),
  accountHolder: z.string().min(2).max(100),
})

export const onboardMerchantSchema = z.object({
  name: z.string().min(2).max(100),
  slug: z
    .string()
    .min(3)
    .max(50)
    .regex(/^[a-z0-9-]+$/, 'Slug must only contain lowercase alphanumeric characters and hyphens'),
  category: merchantCategorySchema,
  description: z.string().max(1000).optional(),
  logoUrl: z.string().url().optional(),
  bannerUrl: z.string().url().optional(),
  address: z.string().max(255).optional(),
  city: z.string().max(100).optional(),
  postalCode: z.string().max(10).optional(),
  phoneNumber: z.string().max(30).optional(),
  bankAccount: bankAccountSchema.optional(),
  instantDeliveryEnabled: z.boolean().optional().default(true),
})

export type OnboardMerchantInput = z.infer<typeof onboardMerchantSchema>

export const updateMerchantSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  category: merchantCategorySchema.optional(),
  description: z.string().max(1000).optional(),
  logoUrl: z.string().url().optional(),
  bannerUrl: z.string().url().optional(),
  address: z.string().max(255).optional(),
  city: z.string().max(100).optional(),
  postalCode: z.string().max(10).optional(),
  phoneNumber: z.string().max(30).optional(),
  bankAccount: bankAccountSchema.optional(),
  status: merchantStatusSchema.optional(),
  verified: z.boolean().optional(),
  instantDeliveryEnabled: z.boolean().optional(),
})

export type UpdateMerchantInput = z.infer<typeof updateMerchantSchema>

export const listMerchantsQuerySchema = z.object({
  category: merchantCategorySchema.optional(),
  search: z.string().optional(),
  verifiedOnly: z.enum(['true', 'false']).optional(),
  city: z.string().optional(),
})

export type ListMerchantsQuery = z.infer<typeof listMerchantsQuerySchema>

// ─────────────────────────────────────────────────────────────
// 2. Product Catalog & SKU Inventory DTOs
// ─────────────────────────────────────────────────────────────

export const productStatusSchema = z.enum([
  'ACTIVE',
  'DRAFT',
  'OUT_OF_STOCK',
  'ARCHIVED',
])

export type ProductStatus = z.infer<typeof productStatusSchema>

export const skuInputSchema = z.object({
  sku: z.string().min(2).max(50),
  name: z.string().min(1).max(100),
  price: z.number().int().nonnegative(),
  stock: z.number().int().nonnegative(),
  weightGrams: z.number().int().positive().default(500),
  attributes: z.record(z.string()).optional(),
})

export type SkuInput = z.infer<typeof skuInputSchema>

export const createProductSchema = z.object({
  merchantId: z.string().uuid(),
  title: z.string().min(2).max(200),
  description: z.string().max(2000).optional(),
  category: z.string().min(2).max(50),
  images: z.array(z.string().url()).min(1),
  skus: z.array(skuInputSchema).min(1),
})

export type CreateProductInput = z.infer<typeof createProductSchema>

export const updateProductSchema = z.object({
  title: z.string().min(2).max(200).optional(),
  description: z.string().max(2000).optional(),
  category: z.string().min(2).max(50).optional(),
  images: z.array(z.string().url()).optional(),
  status: productStatusSchema.optional(),
  skus: z.array(skuInputSchema).optional(),
})

export type UpdateProductInput = z.infer<typeof updateProductSchema>

export const updateSkuStockSchema = z.object({
  stock: z.number().int().nonnegative(),
  operation: z.enum(['SET', 'INCREMENT', 'DECREMENT']).default('SET'),
})

export type UpdateSkuStockInput = z.infer<typeof updateSkuStockSchema>

export const listProductsQuerySchema = z.object({
  merchantId: z.string().uuid().optional(),
  category: z.string().optional(),
  search: z.string().optional(),
  status: productStatusSchema.optional(),
  minPrice: z.coerce.number().int().nonnegative().optional(),
  maxPrice: z.coerce.number().int().positive().optional(),
})

export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>

// ─────────────────────────────────────────────────────────────
// 3. Cart & Order State Machine DTOs
// ─────────────────────────────────────────────────────────────

export const orderStatusSchema = z.enum([
  'PENDING_PAYMENT',
  'PAID',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'COMPLETED',
  'CANCELLED',
  'REFUNDED',
])

export type OrderStatus = z.infer<typeof orderStatusSchema>

export const paymentMethodSchema = z.enum([
  'WALLET',
  'QRIS',
  'VIRTUAL_ACCOUNT',
  'COD',
])

export type PaymentMethod = z.infer<typeof paymentMethodSchema>

export const addToCartSchema = z.object({
  merchantId: z.string().uuid(),
  productId: z.string().uuid(),
  skuId: z.string().min(1),
  quantity: z.number().int().positive(),
  notes: z.string().max(255).optional(),
})

export type AddToCartInput = z.infer<typeof addToCartSchema>

export const updateCartItemSchema = z.object({
  quantity: z.number().int().positive(),
  notes: z.string().max(255).optional(),
})

export type UpdateCartItemInput = z.infer<typeof updateCartItemSchema>

export const shippingAddressSchema = z.object({
  recipientName: z.string().min(2).max(100),
  phone: z.string().min(8).max(30),
  addressLine: z.string().min(5).max(255),
  city: z.string().min(2).max(100),
  postalCode: z.string().min(3).max(10),
})

export type ShippingAddress = z.infer<typeof shippingAddressSchema>

export const courierSelectionSchema = z.object({
  courierCode: z.string().min(2).max(30),
  serviceName: z.string().min(2).max(50),
  shippingCost: z.number().int().nonnegative(),
})

export type CourierSelection = z.infer<typeof courierSelectionSchema>

export const checkoutOrderItemSchema = z.object({
  skuId: z.string().min(1),
  quantity: z.number().int().positive(),
  notes: z.string().max(255).optional(),
})

export const checkoutOrderSchema = z.object({
  merchantId: z.string().uuid(),
  idempotencyKey: z.string().min(8).max(128),
  items: z.array(checkoutOrderItemSchema).min(1).optional(),
  shippingAddress: shippingAddressSchema,
  courier: courierSelectionSchema,
  paymentMethod: paymentMethodSchema,
  notes: z.string().max(500).optional(),
})

export type CheckoutOrderInput = z.infer<typeof checkoutOrderSchema>

export const updateOrderStatusSchema = z.object({
  status: orderStatusSchema,
  reason: z.string().max(500).optional(),
  trackingNumber: z.string().max(100).optional(),
  courierCode: z.string().max(50).optional(),
})

export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>

export const cancelOrderSchema = z.object({
  reason: z.string().min(3).max(500),
})

export type CancelOrderInput = z.infer<typeof cancelOrderSchema>

export const listOrdersQuerySchema = z.object({
  merchantId: z.string().uuid().optional(),
  status: orderStatusSchema.optional(),
  role: z.enum(['BUYER', 'MERCHANT']).optional().default('BUYER'),
})

export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>

// ─────────────────────────────────────────────────────────────
// 4. Courier Shipping Tracker DTOs
// ─────────────────────────────────────────────────────────────

export const shippingMilestoneStatusSchema = z.enum([
  'ORDER_CREATED',
  'PICKED_UP',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'EXCEPTION',
])

export type ShippingMilestoneStatus = z.infer<typeof shippingMilestoneStatusSchema>

export const calculateShippingRatesSchema = z.object({
  merchantId: z.string().uuid(),
  destinationCity: z.string().min(2).max(100),
  destinationPostalCode: z.string().min(3).max(10),
  totalWeightGrams: z.number().int().positive().default(1000),
})

export type CalculateShippingRatesInput = z.infer<typeof calculateShippingRatesSchema>

export const addShipmentMilestoneSchema = z.object({
  milestone: shippingMilestoneStatusSchema,
  location: z.string().min(2).max(100),
  description: z.string().min(2).max(255),
})

export type AddShipmentMilestoneInput = z.infer<typeof addShipmentMilestoneSchema>
