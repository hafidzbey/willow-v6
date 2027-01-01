import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import type { Actor } from '../authz/authz.service'
import type {
  OnboardMerchantInput,
  UpdateMerchantInput,
  ListMerchantsQuery,
  CreateProductInput,
  UpdateProductInput,
  UpdateSkuStockInput,
  ListProductsQuery,
  AddToCartInput,
  UpdateCartItemInput,
  CheckoutOrderInput,
  UpdateOrderStatusInput,
  CancelOrderInput,
  ListOrdersQuery,
  CalculateShippingRatesInput,
  AddShipmentMilestoneInput,
  MerchantCategory,
  MerchantStatus,
  ProductStatus,
  OrderStatus,
  PaymentMethod,
  ShippingMilestoneStatus,
  ShippingAddress,
} from './dto'

export interface BankAccount {
  bankName: string
  accountNumber: string
  accountHolder: string
}

export interface Merchant {
  id: string
  ownerId: string
  name: string
  slug: string
  category: MerchantCategory
  description: string | null
  logoUrl: string | null
  bannerUrl: string | null
  address: string | null
  city: string | null
  postalCode: string | null
  phoneNumber: string | null
  bankAccount: BankAccount | null
  status: MerchantStatus
  verified: boolean
  rating: number
  totalSalesCount: number
  instantDeliveryEnabled: boolean
  createdAt: string
  updatedAt: string
}

export interface ProductSku {
  id: string
  sku: string
  name: string
  price: number
  stock: number
  weightGrams: number
  attributes: Record<string, string>
}

export interface Product {
  id: string
  merchantId: string
  title: string
  description: string | null
  category: string
  images: string[]
  status: ProductStatus
  skus: ProductSku[]
  minPrice: number
  maxPrice: number
  totalStock: number
  rating: number
  soldCount: number
  createdAt: string
  updatedAt: string
}

export interface CartItem {
  id: string
  merchantId: string
  productId: string
  productTitle: string
  productImage: string | null
  skuId: string
  skuName: string
  price: number
  weightGrams: number
  quantity: number
  notes: string | null
}

export interface Cart {
  userId: string
  items: CartItem[]
  totalItems: number
  totalPrice: number
  updatedAt: string
}

export interface OrderItem {
  productId: string
  productTitle: string
  productImage: string | null
  skuId: string
  skuName: string
  price: number
  weightGrams: number
  quantity: number
  subtotal: number
  notes: string | null
}

export interface ShippingMilestone {
  id: string
  milestone: ShippingMilestoneStatus
  location: string
  description: string
  timestamp: string
}

export interface ShipmentTracking {
  trackingNumber: string
  courierCode: string
  courierName: string
  serviceName: string
  shippingCost: number
  estimatedDeliveryDays: string
  currentStatus: ShippingMilestoneStatus
  milestones: ShippingMilestone[]
  recipientAddress: ShippingAddress
  senderAddress: {
    city: string
    address: string
  }
}

export interface Order {
  id: string
  orderNumber: string
  idempotencyKey: string
  merchantId: string
  merchantName: string
  buyerId: string
  items: OrderItem[]
  itemsSubtotal: number
  shippingFee: number
  platformFee: number
  totalAmount: number
  paymentMethod: PaymentMethod
  paymentReference: string | null
  status: OrderStatus
  cancellationReason: string | null
  shippingAddress: ShippingAddress
  shipment: ShipmentTracking
  notes: string | null
  paidAt: string | null
  shippedAt: string | null
  deliveredAt: string | null
  completedAt: string | null
  cancelledAt: string | null
  createdAt: string
  updatedAt: string
}

export interface CourierOption {
  courierCode: string
  courierName: string
  serviceName: string
  etdDays: string
  cost: number
  type: 'INSTANT' | 'SAMEDAY' | 'REGULAR' | 'CARGO'
}

@Injectable()
export class CommerceService {
  // In-memory repositories for Super-App Merchant Storefront & Orders
  private readonly merchants = new Map<string, Merchant>()
  private readonly merchantsBySlug = new Map<string, string>() // slug -> id
  private readonly products = new Map<string, Product>()
  private readonly carts = new Map<string, Cart>() // userId -> Cart
  private readonly orders = new Map<string, Order>() // orderId -> Order
  private readonly orderIdempotency = new Map<string, string>() // `${buyerId}:${idempotencyKey}` -> orderId

  constructor() {
    this.seedDemoMerchants()
  }

  private seedDemoMerchants() {
    const merchantId1 = '44444444-1111-2222-3333-444444444441'
    const ownerId1 = '00000000-0000-0000-0000-000000000001'
    const now = new Date().toISOString()

    const merchant1: Merchant = {
      id: merchantId1,
      ownerId: ownerId1,
      name: 'Kopi Kenangan Official Store',
      slug: 'kopi-kenangan-official',
      category: 'FOOD_BEVERAGE',
      description: 'Kopi Kenangan Mantan, Kenangan Manis, dan Toast Premium siap antar.',
      logoUrl: 'https://assets.willow.app/branding/willow_symbol_gradient_512.png',
      bannerUrl: 'https://assets.willow.app/reference_crops/01_brand_cover.png',
      address: 'Jl. Senopati No. 45, Kebayoran Baru',
      city: 'Jakarta Selatan',
      postalCode: '12190',
      phoneNumber: '+6281233445566',
      bankAccount: {
        bankName: 'BCA',
        accountNumber: '8880192831',
        accountHolder: 'PT Kenangan Abadi Mandiri',
      },
      status: 'ACTIVE',
      verified: true,
      rating: 4.9,
      totalSalesCount: 1420,
      instantDeliveryEnabled: true,
      createdAt: now,
      updatedAt: now,
    }

    this.merchants.set(merchantId1, merchant1)
    this.merchantsBySlug.set(merchant1.slug, merchantId1)

    // Seed product
    const productId1 = '55555555-1111-2222-3333-555555555551'
    const product1: Product = {
      id: productId1,
      merchantId: merchantId1,
      title: 'Kopi Kenangan Mantan Literan (1L Bottle)',
      description: 'Espresso blend khas nusantara dengan gula aren murni dan susu segar 1 Liter.',
      category: 'Coffee',
      images: [
        'https://assets.willow.app/reference_crops/10_ui_components.png',
      ],
      status: 'ACTIVE',
      skus: [
        {
          id: 'sku-kopimant-reg',
          sku: 'KK-MANTAN-REG',
          name: 'Regular Sugar (100%)',
          price: 85000,
          stock: 45,
          weightGrams: 1100,
          attributes: { sugar: 'Regular', size: '1L' },
        },
        {
          id: 'sku-kopimant-less',
          sku: 'KK-MANTAN-LESS',
          name: 'Less Sugar (50%)',
          price: 85000,
          stock: 30,
          weightGrams: 1100,
          attributes: { sugar: 'Less Sugar', size: '1L' },
        },
      ],
      minPrice: 85000,
      maxPrice: 85000,
      totalStock: 75,
      rating: 4.9,
      soldCount: 380,
      createdAt: now,
      updatedAt: now,
    }

    this.products.set(productId1, product1)
  }

  // ─────────────────────────────────────────────────────────────
  // Authorization & Lookup Helpers
  // ─────────────────────────────────────────────────────────────

  private assertActor(actor: Actor): string {
    const userId = actor?.userId?.trim()
    if (!userId) {
      throw new ForbiddenException('Authenticated user identity is required')
    }
    return userId
  }

  private findMerchantByIdOrThrow(id: string): Merchant {
    if (!id?.trim()) {
      throw new NotFoundException('Merchant not found')
    }
    const merchant = this.merchants.get(id)
    if (!merchant) {
      throw new NotFoundException(`Merchant '${id}' not found`)
    }
    return merchant
  }

  private findMerchantByIdOrSlugOrThrow(idOrSlug: string): Merchant {
    if (!idOrSlug?.trim()) {
      throw new NotFoundException('Merchant not found')
    }
    let merchant = this.merchants.get(idOrSlug)
    if (!merchant) {
      const idFromSlug = this.merchantsBySlug.get(idOrSlug)
      if (idFromSlug) {
        merchant = this.merchants.get(idFromSlug)
      }
    }

    if (!merchant) {
      throw new NotFoundException(`Merchant '${idOrSlug}' not found`)
    }
    return merchant
  }

  private sanitizeMerchantForActor(merchant: Merchant, userId: string): Merchant {
    return {
      ...merchant,
      bankAccount: merchant.ownerId === userId ? merchant.bankAccount : null,
    }
  }

  private assertMerchantOwner(merchant: Merchant, userId: string, message: string): void {
    if (merchant.ownerId !== userId) {
      throw new ForbiddenException(message)
    }
  }

  private findProductByIdOrThrow(id: string): Product {
    if (!id?.trim()) {
      throw new NotFoundException('Product not found')
    }
    const product = this.products.get(id)
    if (!product) {
      throw new NotFoundException(`Product ${id} not found`)
    }
    return product
  }

  private isProductVisibleToUser(product: Product, userId: string): boolean {
    if (product.status !== 'DRAFT' && product.status !== 'ARCHIVED') {
      return true
    }
    const merchant = this.merchants.get(product.merchantId)
    return merchant?.ownerId === userId
  }

  private findOrderByIdOrThrow(orderId: string): Order {
    if (!orderId?.trim()) {
      throw new NotFoundException('Order not found')
    }
    const order = this.orders.get(orderId)
    if (!order) {
      throw new NotFoundException(`Order ${orderId} not found`)
    }
    return order
  }

  private adjustSkuStockInternal(
    productId: string,
    skuIdOrCode: string,
    input: UpdateSkuStockInput,
  ): Product {
    if (!skuIdOrCode?.trim()) {
      throw new NotFoundException(`SKU not found on product ${productId}`)
    }

    const product = this.findProductByIdOrThrow(productId)
    const skuIndex = product.skus.findIndex((s) => s.id === skuIdOrCode || s.sku === skuIdOrCode)
    if (skuIndex === -1) {
      throw new NotFoundException(`SKU '${skuIdOrCode}' not found on product ${productId}`)
    }

    const sku = product.skus[skuIndex]!
    let newStock = sku.stock

    if (input.operation === 'SET') {
      newStock = input.stock
    } else if (input.operation === 'INCREMENT') {
      newStock += input.stock
    } else if (input.operation === 'DECREMENT') {
      if (newStock < input.stock) {
        throw new BadRequestException(`Insufficient stock. Current stock is ${newStock}, cannot decrement by ${input.stock}`)
      }
      newStock -= input.stock
    }

    const updatedSkus = [...product.skus]
    updatedSkus[skuIndex] = { ...sku, stock: newStock }

    const totalStock = updatedSkus.reduce((sum, s) => sum + s.stock, 0)
    const status = totalStock === 0 ? 'OUT_OF_STOCK' : (product.status === 'OUT_OF_STOCK' ? 'ACTIVE' : product.status)

    const updatedProduct: Product = {
      ...product,
      skus: updatedSkus,
      totalStock,
      status,
      updatedAt: new Date().toISOString(),
    }

    this.products.set(productId, updatedProduct)
    return updatedProduct
  }

  // ─────────────────────────────────────────────────────────────
  // 1. Merchant Onboarding & Storefront Operations
  // ─────────────────────────────────────────────────────────────

  async onboardMerchant(actor: Actor, input: OnboardMerchantInput): Promise<Merchant> {
    const userId = this.assertActor(actor)

    if (this.merchantsBySlug.has(input.slug)) {
      throw new ConflictException(`Store slug '${input.slug}' is already taken`)
    }

    const id = randomUUID()
    const now = new Date().toISOString()
    const merchant: Merchant = {
      id,
      ownerId: userId,
      name: input.name,
      slug: input.slug,
      category: input.category,
      description: input.description ?? null,
      logoUrl: input.logoUrl ?? null,
      bannerUrl: input.bannerUrl ?? null,
      address: input.address ?? null,
      city: input.city ?? null,
      postalCode: input.postalCode ?? null,
      phoneNumber: input.phoneNumber ?? null,
      bankAccount: input.bankAccount ?? null,
      status: 'ACTIVE',
      verified: false,
      rating: 5.0,
      totalSalesCount: 0,
      instantDeliveryEnabled: input.instantDeliveryEnabled ?? true,
      createdAt: now,
      updatedAt: now,
    }

    this.merchants.set(id, merchant)
    this.merchantsBySlug.set(merchant.slug, id)
    return merchant
  }

  async listMerchants(actor: Actor, query?: ListMerchantsQuery): Promise<Merchant[]> {
    const userId = this.assertActor(actor)
    let list = Array.from(this.merchants.values())

    if (query?.category) {
      list = list.filter((m) => m.category === query.category)
    }

    if (query?.search) {
      const s = query.search.toLowerCase()
      list = list.filter(
        (m) =>
          m.name.toLowerCase().includes(s) ||
          m.slug.toLowerCase().includes(s) ||
          (m.description?.toLowerCase().includes(s) ?? false),
      )
    }

    if (query?.verifiedOnly === 'true') {
      list = list.filter((m) => m.verified)
    }

    if (query?.city) {
      const c = query.city.toLowerCase()
      list = list.filter((m) => m.city?.toLowerCase().includes(c))
    }

    return list.map((m) => this.sanitizeMerchantForActor(m, userId))
  }

  async getMerchant(actor: Actor, idOrSlug: string): Promise<Merchant> {
    const userId = this.assertActor(actor)
    const merchant = this.findMerchantByIdOrSlugOrThrow(idOrSlug)
    return this.sanitizeMerchantForActor(merchant, userId)
  }

  async updateMerchant(actor: Actor, id: string, input: UpdateMerchantInput): Promise<Merchant> {
    const userId = this.assertActor(actor)
    const merchant = this.findMerchantByIdOrThrow(id)
    this.assertMerchantOwner(
      merchant,
      userId,
      'Only the merchant owner can update store details',
    )

    const updated: Merchant = {
      ...merchant,
      name: input.name ?? merchant.name,
      category: input.category ?? merchant.category,
      description: input.description !== undefined ? input.description : merchant.description,
      logoUrl: input.logoUrl !== undefined ? input.logoUrl : merchant.logoUrl,
      bannerUrl: input.bannerUrl !== undefined ? input.bannerUrl : merchant.bannerUrl,
      address: input.address !== undefined ? input.address : merchant.address,
      city: input.city !== undefined ? input.city : merchant.city,
      postalCode: input.postalCode !== undefined ? input.postalCode : merchant.postalCode,
      phoneNumber: input.phoneNumber !== undefined ? input.phoneNumber : merchant.phoneNumber,
      bankAccount: input.bankAccount !== undefined ? input.bankAccount : merchant.bankAccount,
      status: input.status ?? merchant.status,
      verified: input.verified !== undefined ? input.verified : merchant.verified,
      instantDeliveryEnabled:
        input.instantDeliveryEnabled !== undefined
          ? input.instantDeliveryEnabled
          : merchant.instantDeliveryEnabled,
      updatedAt: new Date().toISOString(),
    }

    this.merchants.set(merchant.id, updated)
    return updated
  }

  // ─────────────────────────────────────────────────────────────
  // 2. Product Catalog & SKU Inventory Operations
  // ─────────────────────────────────────────────────────────────

  async createProduct(actor: Actor, input: CreateProductInput): Promise<Product> {
    const userId = this.assertActor(actor)
    const merchant = this.findMerchantByIdOrThrow(input.merchantId)
    this.assertMerchantOwner(merchant, userId, 'Only the merchant owner can add products')

    const id = randomUUID()
    const now = new Date().toISOString()

    const skus: ProductSku[] = input.skus.map((s, idx) => ({
      id: `sku-${id.slice(0, 8)}-${idx + 1}`,
      sku: s.sku,
      name: s.name,
      price: s.price,
      stock: s.stock,
      weightGrams: s.weightGrams ?? 500,
      attributes: s.attributes ?? {},
    }))

    const prices = skus.map((s) => s.price)
    const minPrice = prices.length ? Math.min(...prices) : 0
    const maxPrice = prices.length ? Math.max(...prices) : 0
    const totalStock = skus.reduce((sum, s) => sum + s.stock, 0)

    const product: Product = {
      id,
      merchantId: merchant.id,
      title: input.title,
      description: input.description ?? null,
      category: input.category,
      images: input.images,
      status: totalStock > 0 ? 'ACTIVE' : 'OUT_OF_STOCK',
      skus,
      minPrice,
      maxPrice,
      totalStock,
      rating: 5.0,
      soldCount: 0,
      createdAt: now,
      updatedAt: now,
    }

    this.products.set(id, product)
    return product
  }

  async listProducts(actor: Actor, query?: ListProductsQuery): Promise<Product[]> {
    const userId = this.assertActor(actor)
    let list = Array.from(this.products.values()).filter((p) =>
      this.isProductVisibleToUser(p, userId),
    )

    if (query?.merchantId) {
      list = list.filter((p) => p.merchantId === query.merchantId)
    }

    if (query?.category) {
      const c = query.category.toLowerCase()
      list = list.filter((p) => p.category.toLowerCase().includes(c))
    }

    if (query?.status) {
      list = list.filter((p) => p.status === query.status)
    }

    if (query?.search) {
      const s = query.search.toLowerCase()
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(s) ||
          (p.description?.toLowerCase().includes(s) ?? false) ||
          p.skus.some((sku) => sku.name.toLowerCase().includes(s) || sku.sku.toLowerCase().includes(s)),
      )
    }

    if (query?.minPrice !== undefined) {
      list = list.filter((p) => p.maxPrice >= (query.minPrice ?? 0))
    }

    if (query?.maxPrice !== undefined) {
      list = list.filter((p) => p.minPrice <= (query.maxPrice ?? Infinity))
    }

    return list
  }

  async getProduct(actor: Actor, id: string): Promise<Product> {
    const userId = this.assertActor(actor)
    const product = this.findProductByIdOrThrow(id)
    if (!this.isProductVisibleToUser(product, userId)) {
      throw new NotFoundException(`Product ${id} not found`)
    }
    return product
  }

  async updateProduct(actor: Actor, id: string, input: UpdateProductInput): Promise<Product> {
    const userId = this.assertActor(actor)
    const product = this.findProductByIdOrThrow(id)
    const merchant = this.findMerchantByIdOrThrow(product.merchantId)
    this.assertMerchantOwner(merchant, userId, 'Only the merchant owner can update product details')

    let skus = product.skus
    if (input.skus) {
      skus = input.skus.map((s, idx) => ({
        id: `sku-${id.slice(0, 8)}-${idx + 1}`,
        sku: s.sku,
        name: s.name,
        price: s.price,
        stock: s.stock,
        weightGrams: s.weightGrams ?? 500,
        attributes: s.attributes ?? {},
      }))
    }

    const prices = skus.map((s) => s.price)
    const minPrice = prices.length ? Math.min(...prices) : 0
    const maxPrice = prices.length ? Math.max(...prices) : 0
    const totalStock = skus.reduce((sum, s) => sum + s.stock, 0)

    const updated: Product = {
      ...product,
      title: input.title ?? product.title,
      description: input.description !== undefined ? input.description : product.description,
      category: input.category ?? product.category,
      images: input.images ?? product.images,
      status: input.status ?? (totalStock === 0 ? 'OUT_OF_STOCK' : product.status),
      skus,
      minPrice,
      maxPrice,
      totalStock,
      updatedAt: new Date().toISOString(),
    }

    this.products.set(product.id, updated)
    return updated
  }

  async updateSkuStock(
    actor: Actor,
    productId: string,
    skuIdOrCode: string,
    input: UpdateSkuStockInput,
  ): Promise<Product> {
    const userId = this.assertActor(actor)
    const product = this.findProductByIdOrThrow(productId)
    const merchant = this.findMerchantByIdOrThrow(product.merchantId)
    this.assertMerchantOwner(merchant, userId, 'Only the merchant owner can manage inventory stock')

    return this.adjustSkuStockInternal(product.id, skuIdOrCode, input)
  }

  // ─────────────────────────────────────────────────────────────
  // 3. Shopping Cart Operations
  // ─────────────────────────────────────────────────────────────

  async getCart(actor: Actor): Promise<Cart> {
    const userId = this.assertActor(actor)
    let cart = this.carts.get(userId)
    if (!cart) {
      cart = {
        userId,
        items: [],
        totalItems: 0,
        totalPrice: 0,
        updatedAt: new Date().toISOString(),
      }
      this.carts.set(userId, cart)
    }
    return {
      ...cart,
      items: cart.items.map((item) => ({ ...item })),
    }
  }

  async addToCart(actor: Actor, input: AddToCartInput): Promise<Cart> {
    const userId = this.assertActor(actor)
    const product = this.findProductByIdOrThrow(input.productId)
    if (product.merchantId !== input.merchantId) {
      throw new BadRequestException(`Product ${product.id} does not belong to merchant ${input.merchantId}`)
    }
    if (product.status === 'DRAFT' || product.status === 'ARCHIVED') {
      throw new NotFoundException(`Product ${product.id} not found`)
    }

    const sku = product.skus.find((s) => s.id === input.skuId || s.sku === input.skuId)
    if (!sku) {
      throw new NotFoundException(`SKU '${input.skuId}' not found on product ${product.id}`)
    }

    if (sku.stock < input.quantity) {
      throw new BadRequestException(`Requested quantity (${input.quantity}) exceeds available stock (${sku.stock})`)
    }

    const cart = await this.getCart(actor)
    const existingIndex = cart.items.findIndex(
      (item) => item.productId === product.id && item.skuId === sku.id,
    )

    if (existingIndex >= 0) {
      const existing = cart.items[existingIndex]!
      const nextQty = existing.quantity + input.quantity
      if (sku.stock < nextQty) {
        throw new BadRequestException(`Total cart quantity (${nextQty}) exceeds available stock (${sku.stock})`)
      }
      cart.items[existingIndex] = {
        ...existing,
        quantity: nextQty,
        notes: input.notes ?? existing.notes,
      }
    } else {
      cart.items.push({
        id: `cart-item-${randomUUID().slice(0, 8)}`,
        merchantId: product.merchantId,
        productId: product.id,
        productTitle: product.title,
        productImage: product.images[0] ?? null,
        skuId: sku.id,
        skuName: sku.name,
        price: sku.price,
        weightGrams: sku.weightGrams,
        quantity: input.quantity,
        notes: input.notes ?? null,
      })
    }

    this.recalculateCart(cart)
    this.carts.set(userId, cart)
    return {
      ...cart,
      items: cart.items.map((item) => ({ ...item })),
    }
  }

  async updateCartItem(actor: Actor, itemId: string, input: UpdateCartItemInput): Promise<Cart> {
    const userId = this.assertActor(actor)
    if (!itemId?.trim()) {
      throw new NotFoundException('Cart item not found')
    }
    const cart = await this.getCart(actor)
    const itemIndex = cart.items.findIndex((item) => item.id === itemId)
    if (itemIndex === -1) {
      throw new NotFoundException(`Cart item ${itemId} not found`)
    }

    const item = cart.items[itemIndex]!
    const product = this.findProductByIdOrThrow(item.productId)
    const sku = product.skus.find((s) => s.id === item.skuId)
    if (sku && sku.stock < input.quantity) {
      throw new BadRequestException(`Requested quantity (${input.quantity}) exceeds available stock (${sku.stock})`)
    }

    cart.items[itemIndex] = {
      ...item,
      quantity: input.quantity,
      notes: input.notes !== undefined ? input.notes : item.notes,
    }

    this.recalculateCart(cart)
    this.carts.set(userId, cart)
    return {
      ...cart,
      items: cart.items.map((i) => ({ ...i })),
    }
  }

  async removeCartItem(actor: Actor, itemId: string): Promise<Cart> {
    const userId = this.assertActor(actor)
    if (!itemId?.trim()) {
      throw new NotFoundException('Cart item not found')
    }
    const cart = await this.getCart(actor)
    const exists = cart.items.some((item) => item.id === itemId)
    if (!exists) {
      throw new NotFoundException(`Cart item ${itemId} not found`)
    }
    cart.items = cart.items.filter((item) => item.id !== itemId)
    this.recalculateCart(cart)
    this.carts.set(userId, cart)
    return {
      ...cart,
      items: cart.items.map((item) => ({ ...item })),
    }
  }

  async clearCart(actor: Actor): Promise<Cart> {
    const userId = this.assertActor(actor)
    const cart = await this.getCart(actor)
    cart.items = []
    this.recalculateCart(cart)
    this.carts.set(userId, cart)
    return {
      ...cart,
      items: [],
    }
  }

  private recalculateCart(cart: Cart) {
    cart.totalItems = cart.items.reduce((sum, item) => sum + item.quantity, 0)
    cart.totalPrice = cart.items.reduce((sum, item) => sum + item.price * item.quantity, 0)
    cart.updatedAt = new Date().toISOString()
  }

  // ─────────────────────────────────────────────────────────────
  // 4. Order State Machine & Checkout Operations
  // ─────────────────────────────────────────────────────────────

  async checkout(actor: Actor, input: CheckoutOrderInput): Promise<Order> {
    const userId = this.assertActor(actor)

    // Check idempotency strictly scoped to authenticated buyer
    const idempotencyLookupKey = `${userId}:${input.idempotencyKey}`
    const existingOrderId = this.orderIdempotency.get(idempotencyLookupKey)
    if (existingOrderId) {
      const existingOrder = this.orders.get(existingOrderId)
      if (existingOrder && existingOrder.buyerId === userId) {
        return existingOrder
      }
    }

    const merchant = this.findMerchantByIdOrThrow(input.merchantId)

    const checkoutItems: OrderItem[] = []
    const requestedQtyBySku = new Map<string, { sku: ProductSku; qty: number }>()

    if (input.items && input.items.length > 0) {
      // Checkout with direct item selection
      for (const itemInput of input.items) {
        // Find active product belonging to this merchant holding this SKU
        let foundProduct: Product | undefined
        let foundSku: ProductSku | undefined
        for (const p of this.products.values()) {
          if (p.merchantId === merchant.id && p.status !== 'DRAFT' && p.status !== 'ARCHIVED') {
            const s = p.skus.find((sku) => sku.id === itemInput.skuId || sku.sku === itemInput.skuId)
            if (s) {
              foundProduct = p
              foundSku = s
              break
            }
          }
        }

        if (!foundProduct || !foundSku) {
          throw new NotFoundException(`SKU '${itemInput.skuId}' not found for merchant ${merchant.name}`)
        }

        const skuKey = `${foundProduct.id}:${foundSku.id}`
        const prevQty = requestedQtyBySku.get(skuKey)?.qty ?? 0
        const nextQty = prevQty + itemInput.quantity
        if (foundSku.stock < nextQty) {
          throw new BadRequestException(`Insufficient stock for SKU ${foundSku.name}. Requested ${nextQty}, available ${foundSku.stock}`)
        }
        requestedQtyBySku.set(skuKey, { sku: foundSku, qty: nextQty })

        checkoutItems.push({
          productId: foundProduct.id,
          productTitle: foundProduct.title,
          productImage: foundProduct.images[0] ?? null,
          skuId: foundSku.id,
          skuName: foundSku.name,
          price: foundSku.price,
          weightGrams: foundSku.weightGrams,
          quantity: itemInput.quantity,
          subtotal: foundSku.price * itemInput.quantity,
          notes: itemInput.notes ?? null,
        })
      }
    } else {
      // Checkout from authenticated caller's cart for this merchant
      const cart = await this.getCart(actor)
      const merchantCartItems = cart.items.filter((item) => item.merchantId === merchant.id)
      if (merchantCartItems.length === 0) {
        throw new BadRequestException(`No items found in cart for merchant '${merchant.name}'`)
      }

      for (const cartItem of merchantCartItems) {
        const product = this.findProductByIdOrThrow(cartItem.productId)
        if (product.merchantId !== merchant.id || product.status === 'DRAFT' || product.status === 'ARCHIVED') {
          throw new BadRequestException(`Item ${cartItem.productTitle} is no longer available from merchant '${merchant.name}'`)
        }
        const sku = product.skus.find((s) => s.id === cartItem.skuId)
        if (!sku || sku.stock < cartItem.quantity) {
          throw new BadRequestException(`Insufficient stock for item ${cartItem.productTitle}`)
        }

        checkoutItems.push({
          productId: product.id,
          productTitle: product.title,
          productImage: product.images[0] ?? cartItem.productImage,
          skuId: sku.id,
          skuName: sku.name,
          price: sku.price,
          weightGrams: sku.weightGrams,
          quantity: cartItem.quantity,
          subtotal: sku.price * cartItem.quantity,
          notes: cartItem.notes,
        })
      }

      // Remove checked out items from authenticated caller's cart
      cart.items = cart.items.filter((item) => item.merchantId !== merchant.id)
      this.recalculateCart(cart)
      this.carts.set(userId, cart)
    }

    // Decrement stock for all items
    for (const item of checkoutItems) {
      this.adjustSkuStockInternal(item.productId, item.skuId, {
        stock: item.quantity,
        operation: 'DECREMENT',
      })
    }

    const itemsSubtotal = checkoutItems.reduce((sum, item) => sum + item.subtotal, 0)
    const shippingFee = input.courier.shippingCost
    const platformFee = 1000 // Rp 1.000 platform app fee
    const totalAmount = itemsSubtotal + shippingFee + platformFee

    const id = randomUUID()
    const now = new Date().toISOString()
    const orderNumber = `ORD-${Date.now().toString().slice(-6)}-${Math.floor(1000 + Math.random() * 9000)}`
    const trackingNumber = `TRACK-${input.courier.courierCode.toUpperCase()}-${Date.now().toString().slice(-8)}`

    const initialMilestones: ShippingMilestone[] = [
      {
        id: randomUUID(),
        milestone: 'ORDER_CREATED',
        location: merchant.city ?? 'Origin Hub',
        description: 'Pesanan telah dibuat dan menunggu konfirmasi penjual.',
        timestamp: now,
      },
    ]

    const shipment: ShipmentTracking = {
      trackingNumber,
      courierCode: input.courier.courierCode,
      courierName: this.getCourierName(input.courier.courierCode),
      serviceName: input.courier.serviceName,
      shippingCost: shippingFee,
      estimatedDeliveryDays: '1-3 Hari',
      currentStatus: 'ORDER_CREATED',
      milestones: initialMilestones,
      recipientAddress: input.shippingAddress,
      senderAddress: {
        city: merchant.city ?? 'Jakarta Selatan',
        address: merchant.address ?? 'Merchant Fulfillment Center',
      },
    }

    const order: Order = {
      id,
      orderNumber,
      idempotencyKey: input.idempotencyKey,
      merchantId: merchant.id,
      merchantName: merchant.name,
      buyerId: userId,
      items: checkoutItems,
      itemsSubtotal,
      shippingFee,
      platformFee,
      totalAmount,
      paymentMethod: input.paymentMethod,
      paymentReference: `PAY-${randomUUID().slice(0, 8).toUpperCase()}`,
      status: 'PAID', // In Super-App internal payment flow, payment settles immediately on checkout
      cancellationReason: null,
      shippingAddress: input.shippingAddress,
      shipment,
      notes: input.notes ?? null,
      paidAt: now,
      shippedAt: null,
      deliveredAt: null,
      completedAt: null,
      cancelledAt: null,
      createdAt: now,
      updatedAt: now,
    }

    this.orders.set(id, order)
    this.orderIdempotency.set(idempotencyLookupKey, id)

    // Increment merchant total sales count
    const updatedMerchant: Merchant = {
      ...merchant,
      totalSalesCount: merchant.totalSalesCount + checkoutItems.reduce((sum, item) => sum + item.quantity, 0),
      updatedAt: now,
    }
    this.merchants.set(merchant.id, updatedMerchant)

    return order
  }

  async getOrder(actor: Actor, id: string): Promise<Order> {
    const userId = this.assertActor(actor)
    const order = this.findOrderByIdOrThrow(id)

    const merchant = this.merchants.get(order.merchantId)
    const isBuyer = order.buyerId === userId
    const isMerchantOwner = merchant?.ownerId === userId

    if (!isBuyer && !isMerchantOwner) {
      throw new ForbiddenException('You do not have permission to view this order')
    }

    return order
  }

  async listOrders(actor: Actor, query?: ListOrdersQuery): Promise<Order[]> {
    const userId = this.assertActor(actor)
    let list = Array.from(this.orders.values())

    if (query?.role === 'MERCHANT') {
      // Orders where the actor is the merchant owner
      const ownedMerchantIds = new Set(
        Array.from(this.merchants.values())
          .filter((m) => m.ownerId === userId)
          .map((m) => m.id),
      )

      if (query.merchantId && !ownedMerchantIds.has(query.merchantId)) {
        throw new ForbiddenException('Only the merchant owner can list orders for this storefront')
      }

      list = list.filter((o) => ownedMerchantIds.has(o.merchantId))
    } else {
      // Orders where the actor is the buyer
      list = list.filter((o) => o.buyerId === userId)
    }

    if (query?.merchantId) {
      list = list.filter((o) => o.merchantId === query.merchantId)
    }

    if (query?.status) {
      list = list.filter((o) => o.status === query.status)
    }

    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  }

  /**
   * Order State Machine Transitions (merchant owner only):
   * PENDING_PAYMENT -> PAID -> PROCESSING -> SHIPPED -> DELIVERED -> COMPLETED
   * Any state before SHIPPED -> CANCELLED (stock refunded)
   */
  async updateOrderStatus(actor: Actor, orderId: string, input: UpdateOrderStatusInput): Promise<Order> {
    const userId = this.assertActor(actor)
    const order = this.findOrderByIdOrThrow(orderId)
    const merchant = this.findMerchantByIdOrThrow(order.merchantId)

    // Authorization check runs before state machine validation so unauthorized callers cannot probe state
    this.assertMerchantOwner(merchant, userId, 'Only the merchant owner can update order status')

    this.assertValidStateTransition(order.status, input.status)
    return this.applyOrderStatusTransition(order, merchant, input)
  }

  async cancelOrder(actor: Actor, orderId: string, input: CancelOrderInput): Promise<Order> {
    const order = await this.getOrder(actor, orderId)
    if (order.status === 'SHIPPED' || order.status === 'DELIVERED' || order.status === 'COMPLETED') {
      throw new BadRequestException(`Cannot cancel order in '${order.status}' status`)
    }
    if (order.status === 'CANCELLED' || order.status === 'REFUNDED') {
      throw new BadRequestException(`Order is already ${order.status}`)
    }

    const merchant = this.findMerchantByIdOrThrow(order.merchantId)
    this.assertValidStateTransition(order.status, 'CANCELLED')

    return this.applyOrderStatusTransition(order, merchant, {
      status: 'CANCELLED',
      reason: input.reason,
    })
  }

  private applyOrderStatusTransition(
    order: Order,
    merchant: Merchant,
    input: UpdateOrderStatusInput,
  ): Order {
    const target = input.status
    if (order.status === target) {
      return order
    }

    const now = new Date().toISOString()
    const updatedShipment: ShipmentTracking = {
      ...order.shipment,
      milestones: [...order.shipment.milestones],
    }

    if (input.trackingNumber) {
      updatedShipment.trackingNumber = input.trackingNumber
    }
    if (input.courierCode) {
      updatedShipment.courierCode = input.courierCode
      updatedShipment.courierName = this.getCourierName(input.courierCode)
    }

    const updated: Order = {
      ...order,
      status: target,
      shipment: updatedShipment,
      updatedAt: now,
    }

    if (target === 'PROCESSING') {
      // Still in warehouse processing
    } else if (target === 'SHIPPED') {
      updated.shippedAt = now
      updated.shipment.currentStatus = 'IN_TRANSIT'
      updated.shipment.milestones.push({
        id: randomUUID(),
        milestone: 'IN_TRANSIT',
        location: merchant.city ?? 'Warehouse',
        description: 'Paket telah diserahkan ke kurir dan sedang dalam perjalanan.',
        timestamp: now,
      })
    } else if (target === 'DELIVERED') {
      updated.deliveredAt = now
      updated.shipment.currentStatus = 'DELIVERED'
      updated.shipment.milestones.push({
        id: randomUUID(),
        milestone: 'DELIVERED',
        location: order.shippingAddress.city,
        description: `Paket telah diterima oleh ${order.shippingAddress.recipientName}.`,
        timestamp: now,
      })
    } else if (target === 'COMPLETED') {
      updated.completedAt = now
    } else if (target === 'CANCELLED') {
      updated.cancelledAt = now
      updated.cancellationReason = input.reason ?? 'Dibatalkan oleh penjual/sistem'
      // Restore inventory stock
      for (const item of order.items) {
        this.adjustSkuStockInternal(item.productId, item.skuId, {
          stock: item.quantity,
          operation: 'INCREMENT',
        })
      }
    }

    this.orders.set(order.id, updated)
    return updated
  }

  private assertValidStateTransition(from: OrderStatus, to: OrderStatus) {
    if (from === to) return

    const allowedTransitions: Record<OrderStatus, OrderStatus[]> = {
      PENDING_PAYMENT: ['PAID', 'CANCELLED'],
      PAID: ['PROCESSING', 'CANCELLED', 'REFUNDED'],
      PROCESSING: ['SHIPPED', 'CANCELLED', 'REFUNDED'],
      SHIPPED: ['DELIVERED', 'REFUNDED'],
      DELIVERED: ['COMPLETED', 'REFUNDED'],
      COMPLETED: ['REFUNDED'],
      CANCELLED: [],
      REFUNDED: [],
    }

    const allowed = allowedTransitions[from] || []
    if (!allowed.includes(to)) {
      throw new BadRequestException(`Invalid order status transition from ${from} to ${to}`)
    }
  }

  // ─────────────────────────────────────────────────────────────
  // 5. Courier Shipping & Tracking Operations
  // ─────────────────────────────────────────────────────────────

  async calculateShippingRates(actor: Actor, input: CalculateShippingRatesInput): Promise<CourierOption[]> {
    this.assertActor(actor)
    const merchant = this.findMerchantByIdOrThrow(input.merchantId)
    const isSameCity = (merchant.city ?? '').toLowerCase() === input.destinationCity.toLowerCase()
    const weightKg = Math.ceil(input.totalWeightGrams / 1000)

    const options: CourierOption[] = [
      {
        courierCode: 'jne',
        courierName: 'JNE Express',
        serviceName: 'REG (Reguler)',
        etdDays: isSameCity ? '1-2 Hari' : '2-3 Hari',
        cost: isSameCity ? 9000 * weightKg : 18000 * weightKg,
        type: 'REGULAR',
      },
      {
        courierCode: 'jnt',
        courierName: 'J&T Express',
        serviceName: 'EZ Standard',
        etdDays: isSameCity ? '1-2 Hari' : '2-3 Hari',
        cost: isSameCity ? 10000 * weightKg : 19000 * weightKg,
        type: 'REGULAR',
      },
      {
        courierCode: 'sicepat',
        courierName: 'SiCepat Ekspres',
        serviceName: 'SIUNTUNG',
        etdDays: isSameCity ? '1-2 Hari' : '2-4 Hari',
        cost: isSameCity ? 8500 * weightKg : 17500 * weightKg,
        type: 'REGULAR',
      },
    ]

    if (isSameCity && merchant.instantDeliveryEnabled) {
      options.unshift(
        {
          courierCode: 'gojek',
          courierName: 'GoSend Instant',
          serviceName: 'Instant (1-2 Jam)',
          etdDays: '1-2 Jam',
          cost: 20000 + (weightKg > 1 ? (weightKg - 1) * 5000 : 0),
          type: 'INSTANT',
        },
        {
          courierCode: 'grab',
          courierName: 'GrabExpress Same Day',
          serviceName: 'Same Day (6 Jam)',
          etdDays: '6 Jam',
          cost: 15000 + (weightKg > 1 ? (weightKg - 1) * 3000 : 0),
          type: 'SAMEDAY',
        },
      )
    }

    return options
  }

  async getShipmentTracking(actor: Actor, orderId: string): Promise<ShipmentTracking> {
    const order = await this.getOrder(actor, orderId)
    return order.shipment
  }

  async addShipmentMilestone(
    actor: Actor,
    orderId: string,
    input: AddShipmentMilestoneInput,
  ): Promise<ShipmentTracking> {
    const userId = this.assertActor(actor)
    const order = this.findOrderByIdOrThrow(orderId)
    const merchant = this.findMerchantByIdOrThrow(order.merchantId)
    this.assertMerchantOwner(
      merchant,
      userId,
      'Only the merchant owner can update shipment milestones',
    )

    const now = new Date().toISOString()
    const newMilestone: ShippingMilestone = {
      id: randomUUID(),
      milestone: input.milestone,
      location: input.location,
      description: input.description,
      timestamp: now,
    }

    const updatedShipment: ShipmentTracking = {
      ...order.shipment,
      currentStatus: input.milestone,
      milestones: [...order.shipment.milestones, newMilestone],
    }

    const updatedOrder: Order = {
      ...order,
      shipment: updatedShipment,
      updatedAt: now,
      ...(input.milestone === 'DELIVERED' && order.status !== 'DELIVERED'
        ? { status: 'DELIVERED' as const, deliveredAt: now }
        : {}),
    }

    this.orders.set(order.id, updatedOrder)
    return updatedShipment
  }

  private getCourierName(code: string): string {
    const map: Record<string, string> = {
      jne: 'JNE Express',
      jnt: 'J&T Express',
      sicepat: 'SiCepat Ekspres',
      gojek: 'GoSend Instant',
      grab: 'GrabExpress',
      anteraja: 'AnterAja',
    }
    return map[code.toLowerCase()] || code.toUpperCase()
  }
}
