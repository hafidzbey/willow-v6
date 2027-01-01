import { describe, it, expect, beforeAll } from 'vitest'
import { CommerceService } from '../src/commerce/commerce.service'
import { CommerceController } from '../src/commerce/commerce.controller'
import {
  onboardMerchantSchema,
  createProductSchema,
} from '../src/commerce/dto'

describe('P7: Commerce & Merchant Storefront API', () => {
  let service: CommerceService
  let controller: CommerceController

  const merchantOwnerAuth = {
    userId: '00000000-0000-0000-0000-000000000001',
    sessionId: 'session-merchant-1', installationId: 'install-session-merchant-1',
  }

  const buyerAuth = {
    userId: '00000000-0000-0000-0000-000000000002',
    sessionId: 'session-buyer-1', installationId: 'install-session-buyer-1',
  }

  const otherUserAuth = {
    userId: '00000000-0000-0000-0000-000000000003',
    sessionId: 'session-other-1', installationId: 'install-session-other-1',
  }

  beforeAll(() => {
    service = new CommerceService()
    controller = new CommerceController(service)
  })

  // ─────────────────────────────────────────────────────────────
  // 1. Merchant Onboarding & Storefront Management
  // ─────────────────────────────────────────────────────────────
  describe('Merchant Onboarding & Storefront Lifecycle', () => {
    let createdMerchantId = ''
    const slug = 'toko-kue-lestari'

    it('validates onboardMerchantSchema strictly', () => {
      expect(() => onboardMerchantSchema.parse({})).toThrow()
      expect(() =>
        onboardMerchantSchema.parse({
          name: 'Toko Kue',
          slug: 'INVALID SLUG WITH SPACES',
          category: 'FOOD_BEVERAGE',
          instantDeliveryEnabled: true,
        }),
      ).toThrow()
      expect(() =>
        onboardMerchantSchema.parse({
          name: 'Toko Kue',
          slug: 'toko-kue',
          category: 'INVALID_CATEGORY',
        }),
      ).toThrow()

      const valid = onboardMerchantSchema.parse({
        name: 'Toko Kue Lestari',
        slug: 'toko-kue-lestari',
        category: 'FOOD_BEVERAGE',
        description: 'Aneka lapis legit, bolu gulung, dan kue basah tradisional.',
        city: 'Jakarta Selatan',
        phoneNumber: '+6281234567890',
        instantDeliveryEnabled: true,
      })
      expect(valid.name).toBe('Toko Kue Lestari')
      expect(valid.slug).toBe('toko-kue-lestari')
    })

    it('onboards a new merchant storefront via controller', async () => {
      const merchant = await controller.onboardMerchant(merchantOwnerAuth, {
        name: 'Toko Kue Lestari',
        slug,
        category: 'FOOD_BEVERAGE',
        description: 'Aneka lapis legit dan bolu gulung premium.',
        address: 'Jl. Wijaya II No. 12, Kebayoran Baru',
        city: 'Jakarta Selatan',
        postalCode: '12160',
        phoneNumber: '+6281234567890',
        bankAccount: {
          bankName: 'BCA',
          accountNumber: '5420192831',
          accountHolder: 'Lestari Handayani',
        },
        instantDeliveryEnabled: true,
      })

      expect(merchant.id).toBeDefined()
      expect(merchant.ownerId).toBe(merchantOwnerAuth.userId)
      expect(merchant.name).toBe('Toko Kue Lestari')
      expect(merchant.slug).toBe(slug)
      expect(merchant.category).toBe('FOOD_BEVERAGE')
      expect(merchant.status).toBe('ACTIVE')
      expect(merchant.verified).toBe(false)
      expect(merchant.totalSalesCount).toBe(0)

      createdMerchantId = merchant.id
    })

    it('rejects duplicate store slugs', async () => {
      await expect(
        controller.onboardMerchant(merchantOwnerAuth, {
          name: 'Duplicate Store',
          slug,
          category: 'FOOD_BEVERAGE',
          instantDeliveryEnabled: true,
        }),
      ).rejects.toThrow(/already taken/)
    })

    it('retrieves merchant by ID and slug', async () => {
      const byId = await controller.getMerchant(buyerAuth, createdMerchantId)
      expect(byId.name).toBe('Toko Kue Lestari')

      const bySlug = await controller.getMerchant(buyerAuth, slug)
      expect(bySlug.id).toBe(createdMerchantId)
      expect(bySlug.category).toBe('FOOD_BEVERAGE')
    })

    it('lists merchants with filtering by category, search keyword, and city', async () => {
      const all = await controller.listMerchants(buyerAuth, {})
      expect(all.length).toBeGreaterThanOrEqual(2) // 1 seeded + 1 created

      const fnb = await controller.listMerchants(buyerAuth, { category: 'FOOD_BEVERAGE' })
      expect(fnb.every((m) => m.category === 'FOOD_BEVERAGE')).toBe(true)

      const search = await controller.listMerchants(buyerAuth, { search: 'lestari' })
      expect(search.some((m) => m.slug === slug)).toBe(true)

      const city = await controller.listMerchants(buyerAuth, { city: 'Jakarta' })
      expect(city.length).toBeGreaterThanOrEqual(1)
    })

    it('updates merchant details by owner, forbidding non-owner', async () => {
      await expect(
        controller.updateMerchant(otherUserAuth, createdMerchantId, {
          description: 'Hacked description',
        }),
      ).rejects.toThrow(/Only the merchant owner/)

      const updated = await controller.updateMerchant(merchantOwnerAuth, createdMerchantId, {
        description: 'Pusat oleh-oleh bolu legit dan pastry Jakarta.',
        verified: true,
      })

      expect(updated.description).toBe('Pusat oleh-oleh bolu legit dan pastry Jakarta.')
      expect(updated.verified).toBe(true)
    })
  })

  // ─────────────────────────────────────────────────────────────
  // 2. Product Catalog & SKU Inventory
  // ─────────────────────────────────────────────────────────────
  describe('Product Catalog & SKU Inventory Operations', () => {
    let merchantId = ''
    let createdProductId = ''
    let sku1Id = ''

    beforeAll(async () => {
      const seeded = await controller.getMerchant(buyerAuth, 'kopi-kenangan-official')
      merchantId = seeded.id
    })

    it('validates createProductSchema and SKU constraints', () => {
      expect(() => createProductSchema.parse({})).toThrow()
      expect(() =>
        createProductSchema.parse({
          merchantId: 'invalid-uuid',
          title: 'Product Title',
          category: 'Category',
          images: [],
          skus: [],
        }),
      ).toThrow()

      const valid = createProductSchema.parse({
        merchantId: '44444444-1111-2222-3333-444444444441',
        title: 'Kopi Kenangan Mantan Can 250ml (Pack of 6)',
        category: 'Ready To Drink',
        images: ['https://assets.willow.app/reference_crops/10_ui_components.png'],
        skus: [
          {
            sku: 'KK-CAN-6',
            name: 'Original 6 Cans',
            price: 54000,
            stock: 100,
            weightGrams: 1600,
          },
        ],
      })
      expect(valid.skus).toHaveLength(1)
    })

    it('creates product with multiple SKUs and calculates price ranges', async () => {
      const product = await controller.createProduct(merchantOwnerAuth, {
        merchantId,
        title: 'Toast Cokelat Klasik & Smoked Beef Cheese',
        description: 'Roti panggang mentega renyah dengan topping manis dan gurih.',
        category: 'Bakery & Snacks',
        images: ['https://assets.willow.app/reference_crops/10_ui_components.png'],
        skus: [
          {
            sku: 'TOAST-COK-01',
            name: 'Toast Cokelat Klasik',
            price: 28000,
            stock: 25,
            weightGrams: 300,
            attributes: { variant: 'Chocolate' },
          },
          {
            sku: 'TOAST-BEEF-02',
            name: 'Toast Smoked Beef & Cheese',
            price: 36000,
            stock: 15,
            weightGrams: 350,
            attributes: { variant: 'Beef Cheese' },
          },
        ],
      })

      expect(product.id).toBeDefined()
      expect(product.merchantId).toBe(merchantId)
      expect(product.skus).toHaveLength(2)
      expect(product.minPrice).toBe(28000)
      expect(product.maxPrice).toBe(36000)
      expect(product.totalStock).toBe(40)
      expect(product.status).toBe('ACTIVE')

      createdProductId = product.id
      sku1Id = product.skus[0]!.id
    })

    it('lists products and filters by merchant, category, and price range', async () => {
      const all = await controller.listProducts(buyerAuth, { merchantId })
      expect(all.length).toBeGreaterThanOrEqual(2)

      const filtered = await controller.listProducts(buyerAuth, {
        merchantId,
        minPrice: 30000,
      })
      expect(filtered.every((p) => p.maxPrice >= 30000)).toBe(true)

      const searched = await controller.listProducts(buyerAuth, { search: 'Toast' })
      expect(searched.some((p) => p.id === createdProductId)).toBe(true)
    })

    it('updates product information and SKU stock', async () => {
      const updated = await controller.updateProduct(merchantOwnerAuth, createdProductId, {
        title: 'Toast Panggang Premium Kenangan (Updated)',
      })
      expect(updated.title).toBe('Toast Panggang Premium Kenangan (Updated)')

      // Test stock management (SET, INCREMENT, DECREMENT)
      const afterInc = await controller.updateSkuStock(merchantOwnerAuth, createdProductId, sku1Id, {
        stock: 5,
        operation: 'INCREMENT',
      })
      const sku1 = afterInc.skus.find((s) => s.id === sku1Id)
      expect(sku1?.stock).toBe(30) // 25 + 5

      const afterDec = await controller.updateSkuStock(merchantOwnerAuth, createdProductId, sku1Id, {
        stock: 10,
        operation: 'DECREMENT',
      })
      const sku1Dec = afterDec.skus.find((s) => s.id === sku1Id)
      expect(sku1Dec?.stock).toBe(20) // 30 - 10
    })

    it('rejects decrementing stock below zero', async () => {
      await expect(
        controller.updateSkuStock(merchantOwnerAuth, createdProductId, sku1Id, {
          stock: 9999,
          operation: 'DECREMENT',
        }),
      ).rejects.toThrow(/Insufficient stock/)
    })
  })

  // ─────────────────────────────────────────────────────────────
  // 3. Shopping Cart System
  // ─────────────────────────────────────────────────────────────
  describe('Shopping Cart Operations', () => {
    let merchantId = ''
    let productId = ''
    let skuId = ''
    let cartItemId = ''

    beforeAll(async () => {
      const prods = await controller.listProducts(buyerAuth, {})
      const target = prods.find((p) => p.skus.length > 0)!
      merchantId = target.merchantId
      productId = target.id
      skuId = target.skus[0]!.id
    })

    it('initializes empty cart and adds items', async () => {
      const initial = await controller.getCart(buyerAuth)
      expect(initial.userId).toBe(buyerAuth.userId)

      const cart = await controller.addToCart(buyerAuth, {
        merchantId,
        productId,
        skuId,
        quantity: 2,
        notes: 'Extra tissue dan sedotan ramah lingkungan',
      })

      expect(cart.items.length).toBeGreaterThan(0)
      expect(cart.totalItems).toBeGreaterThanOrEqual(2)
      expect(cart.totalPrice).toBeGreaterThan(0)

      const item = cart.items.find((i) => i.productId === productId && i.skuId === skuId)!
      expect(item).toBeDefined()
      expect(item.quantity).toBe(2)
      expect(item.notes).toBe('Extra tissue dan sedotan ramah lingkungan')

      cartItemId = item.id
    })

    it('updates item quantity in cart', async () => {
      const cart = await controller.updateCartItem(buyerAuth, cartItemId, {
        quantity: 3,
        notes: 'Updated note: sedotan kertas',
      })

      const item = cart.items.find((i) => i.id === cartItemId)!
      expect(item.quantity).toBe(3)
      expect(item.notes).toBe('Updated note: sedotan kertas')
    })

    it('removes item from cart and clears cart', async () => {
      const afterRemove = await controller.removeCartItem(buyerAuth, cartItemId)
      expect(afterRemove.items.some((i) => i.id === cartItemId)).toBe(false)

      // Add one more and clear
      await controller.addToCart(buyerAuth, {
        merchantId,
        productId,
        skuId,
        quantity: 1,
      })
      const cleared = await controller.clearCart(buyerAuth)
      expect(cleared.items).toHaveLength(0)
      expect(cleared.totalItems).toBe(0)
      expect(cleared.totalPrice).toBe(0)
    })
  })

  // ─────────────────────────────────────────────────────────────
  // 4. Order State Machine & Courier Tracking
  // ─────────────────────────────────────────────────────────────
  describe('Order State Machine & Courier Shipment Tracker', () => {
    let merchantId = ''
    let productId = ''
    let skuId = ''
    let createdOrderId = ''

    beforeAll(async () => {
      const prods = await controller.listProducts(buyerAuth, {})
      const target = prods.find((p) => p.skus.length > 0 && p.totalStock >= 10)!
      merchantId = target.merchantId
      productId = target.id
      skuId = target.skus[0]!.id
    })

    it('calculates shipping rates across instant, same day, and regular couriers', async () => {
      const rates = await controller.calculateShippingRates(buyerAuth, {
        merchantId,
        destinationCity: 'Jakarta Selatan',
        destinationPostalCode: '12190',
        totalWeightGrams: 1500,
      })

      expect(rates.length).toBeGreaterThanOrEqual(3)
      expect(rates.some((r) => r.type === 'INSTANT')).toBe(true)
      expect(rates.some((r) => r.type === 'REGULAR')).toBe(true)

      const instant = rates.find((r) => r.courierCode === 'gojek')
      expect(instant).toBeDefined()
      expect(instant?.cost).toBeGreaterThan(0)
    })

    it('checks out an order with idempotency and immediate stock deduction', async () => {
      const idempotencyKey = `idemp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

      const order = await controller.checkout(buyerAuth, {
        merchantId,
        idempotencyKey,
        items: [
          {
            skuId,
            quantity: 2,
            notes: 'Minta dipacking rapi untuk hadiah.',
          },
        ],
        shippingAddress: {
          recipientName: 'Budi Santoso',
          phone: '+6281899887766',
          addressLine: 'Jl. Jenderal Sudirman Kav. 52-53',
          city: 'Jakarta Selatan',
          postalCode: '12190',
        },
        courier: {
          courierCode: 'gojek',
          serviceName: 'GoSend Instant',
          shippingCost: 20000,
        },
        paymentMethod: 'WALLET',
        notes: 'Pintu gerbang warna hitam.',
      })

      expect(order.id).toBeDefined()
      expect(order.orderNumber).toContain('ORD-')
      expect(order.buyerId).toBe(buyerAuth.userId)
      expect(order.merchantId).toBe(merchantId)
      expect(order.status).toBe('PAID')
      expect(order.items).toHaveLength(1)
      expect(order.items[0]!.quantity).toBe(2)
      expect(order.shippingFee).toBe(20000)
      expect(order.platformFee).toBe(1000)
      expect(order.totalAmount).toBe(order.itemsSubtotal + 20000 + 1000)
      expect(order.shipment).toBeDefined()
      expect(order.shipment.trackingNumber).toBeDefined()

      createdOrderId = order.id

      // Retrying with same idempotency key returns the exact same order
      const retry = await controller.checkout(buyerAuth, {
        merchantId,
        idempotencyKey,
        items: [{ skuId, quantity: 2 }],
        shippingAddress: order.shippingAddress,
        courier: {
          courierCode: 'gojek',
          serviceName: 'GoSend Instant',
          shippingCost: 20000,
        },
        paymentMethod: 'WALLET',
      })
      expect(retry.id).toBe(order.id)
    })

    it('lists orders for buyer and merchant', async () => {
      const buyerOrders = await controller.listOrders(buyerAuth, { role: 'BUYER' })
      expect(buyerOrders.some((o) => o.id === createdOrderId)).toBe(true)

      const merchantOrders = await controller.listOrders(merchantOwnerAuth, { role: 'MERCHANT' })
      expect(merchantOrders.some((o) => o.id === createdOrderId)).toBe(true)
    })

    it('transitions order through state machine (PAID -> PROCESSING -> SHIPPED -> DELIVERED -> COMPLETED)', async () => {
      // 1. Move to PROCESSING
      const processing = await controller.updateOrderStatus(merchantOwnerAuth, createdOrderId, {
        status: 'PROCESSING',
      })
      expect(processing.status).toBe('PROCESSING')

      // 2. Move to SHIPPED
      const shipped = await controller.updateOrderStatus(merchantOwnerAuth, createdOrderId, {
        status: 'SHIPPED',
      })
      expect(shipped.status).toBe('SHIPPED')
      expect(shipped.shippedAt).toBeDefined()
      expect(shipped.shipment.currentStatus).toBe('IN_TRANSIT')

      // 3. Add shipment milestone
      const tracking = await controller.addShipmentMilestone(merchantOwnerAuth, createdOrderId, {
        milestone: 'OUT_FOR_DELIVERY',
        location: 'Hub Kurir Kebayoran Baru',
        description: 'Kurir sedang menuju alamat penerima.',
      })
      expect(tracking.currentStatus).toBe('OUT_FOR_DELIVERY')
      expect(tracking.milestones.length).toBeGreaterThanOrEqual(2)

      // 4. Move to DELIVERED
      const delivered = await controller.updateOrderStatus(merchantOwnerAuth, createdOrderId, {
        status: 'DELIVERED',
      })
      expect(delivered.status).toBe('DELIVERED')
      expect(delivered.deliveredAt).toBeDefined()

      // 5. Move to COMPLETED (merchant owner finalizes delivered order)
      const completed = await controller.updateOrderStatus(merchantOwnerAuth, createdOrderId, {
        status: 'COMPLETED',
      })
      expect(completed.status).toBe('COMPLETED')
      expect(completed.completedAt).toBeDefined()
    })

    it('rejects invalid state machine transitions for merchant owner', async () => {
      await expect(
        controller.updateOrderStatus(merchantOwnerAuth, createdOrderId, {
          status: 'PROCESSING',
        }),
      ).rejects.toThrow(/Invalid order status transition/)
    })

    it('handles cancellation and refunds inventory stock properly for unfulfilled orders', async () => {
      // Create new order to test cancellation
      const order = await controller.checkout(buyerAuth, {
        merchantId,
        idempotencyKey: `cancel-test-${Date.now()}`,
        items: [{ skuId, quantity: 3 }],
        shippingAddress: {
          recipientName: 'Citra Dewi',
          phone: '+6281233445566',
          addressLine: 'Jl. Radio Dalam No. 8',
          city: 'Jakarta Selatan',
          postalCode: '12140',
        },
        courier: {
          courierCode: 'jne',
          serviceName: 'REG (Reguler)',
          shippingCost: 9000,
        },
        paymentMethod: 'QRIS',
      })

      const initialProduct = await controller.getProduct(buyerAuth, productId)
      const initialStock = initialProduct.skus.find((s) => s.id === skuId)!.stock

      // Cancel order
      const cancelled = await controller.cancelOrder(buyerAuth, order.id, {
        reason: 'Ingin mengubah alamat pengiriman',
      })
      expect(cancelled.status).toBe('CANCELLED')
      expect(cancelled.cancellationReason).toBe('Ingin mengubah alamat pengiriman')
      expect(cancelled.cancelledAt).toBeDefined()

      // Verify stock was restored (+3)
      const restoredProduct = await controller.getProduct(buyerAuth, productId)
      const restoredStock = restoredProduct.skus.find((s) => s.id === skuId)!.stock
      expect(restoredStock).toBe(initialStock + 3)
    })
  })

  // ─────────────────────────────────────────────────────────────
  // 5. Issue #46: Authorization & IDOR Hardening Across All 22 Routes
  // ─────────────────────────────────────────────────────────────
  describe('Issue #46: Authorization & Cross-User / IDOR Hardening', () => {
    let isolatedService: CommerceService
    let isolatedController: CommerceController
    let merchantId = ''
    let productId = ''
    let skuId = ''

    const shippingAddress = {
      recipientName: 'Budi Santoso',
      phone: '+6281899887766',
      addressLine: 'Jl. Jenderal Sudirman Kav. 52-53',
      city: 'Jakarta Selatan',
      postalCode: '12190',
    }

    const courier = {
      courierCode: 'gojek',
      serviceName: 'GoSend Instant',
      shippingCost: 20000,
    }

    beforeAll(async () => {
      isolatedService = new CommerceService()
      isolatedController = new CommerceController(isolatedService)

      const merchant = await isolatedController.onboardMerchant(merchantOwnerAuth, {
        name: 'Authz Storefront',
        slug: 'authz-storefront',
        category: 'ELECTRONICS',
        city: 'Jakarta Selatan',
        bankAccount: {
          bankName: 'Mandiri',
          accountNumber: '1234567890',
          accountHolder: 'Owner Private Account',
        },
        instantDeliveryEnabled: true,
      })
      merchantId = merchant.id

      const product = await isolatedController.createProduct(merchantOwnerAuth, {
        merchantId,
        title: 'Wireless Earbuds Pro',
        category: 'Audio',
        images: ['https://assets.willow.app/reference_crops/10_ui_components.png'],
        skus: [
          {
            sku: 'EARBUDS-BLK-01',
            name: 'Matte Black',
            price: 450000,
            stock: 50,
            weightGrams: 250,
          },
        ],
      })
      productId = product.id
      skuId = product.skus[0]!.id
    })

    it('redacts merchant bankAccount from non-owners on GET /merchants and GET /merchants/:idOrSlug', async () => {
      const ownerView = await isolatedController.getMerchant(merchantOwnerAuth, merchantId)
      expect(ownerView.bankAccount?.accountNumber).toBe('1234567890')

      const buyerView = await isolatedController.getMerchant(buyerAuth, merchantId)
      expect(buyerView.bankAccount).toBeNull()

      const strangerList = await isolatedController.listMerchants(otherUserAuth, { search: 'authz' })
      expect(strangerList).toHaveLength(1)
      expect(strangerList[0]!.bankAccount).toBeNull()
    })

    it('refuses non-owners on PATCH /merchants/:id, POST /products, PATCH /products/:id, and PATCH /skus/:skuId/stock', async () => {
      // PATCH /commerce/merchants/:id
      await expect(
        isolatedController.updateMerchant(otherUserAuth, merchantId, { name: 'Hijacked' }),
      ).rejects.toThrow(/Only the merchant owner/)
      await expect(
        isolatedController.updateMerchant(buyerAuth, merchantId, { verified: true }),
      ).rejects.toThrow(/Only the merchant owner/)

      // Spoofed platformRole on non-owner must NOT bypass ownership check
      await expect(
        isolatedService.updateMerchant(
          { userId: otherUserAuth.userId, sessionId: 's', platformRole: 'PLATFORM_ADMIN' },
          merchantId,
          { name: 'Spoofed Admin Hijack' },
        ),
      ).rejects.toThrow(/Only the merchant owner/)

      // PATCH /commerce/merchants/:id with slug instead of UUID must not overwrite by slug
      await expect(
        isolatedController.updateMerchant(merchantOwnerAuth, 'authz-storefront', { name: 'Via Slug' }),
      ).rejects.toThrow(/not found/)

      // POST /commerce/products
      await expect(
        isolatedController.createProduct(otherUserAuth, {
          merchantId,
          title: 'Injected Product',
          category: 'Audio',
          images: ['https://assets.willow.app/reference_crops/10_ui_components.png'],
          skus: [{ sku: 'INJ-01', name: 'Bad', price: 1000, stock: 10, weightGrams: 100 }],
        }),
      ).rejects.toThrow(/Only the merchant owner/)

      // PATCH /commerce/products/:id
      await expect(
        isolatedController.updateProduct(otherUserAuth, productId, { title: 'Tampered Title' }),
      ).rejects.toThrow(/Only the merchant owner/)

      // PATCH /commerce/products/:id/skus/:skuId/stock
      await expect(
        isolatedController.updateSkuStock(otherUserAuth, productId, skuId, {
          stock: 0,
          operation: 'SET',
        }),
      ).rejects.toThrow(/Only the merchant owner/)
      await expect(
        isolatedService.updateSkuStock(
          { userId: buyerAuth.userId, sessionId: 's', platformRole: 'PLATFORM_ADMIN' },
          productId,
          skuId,
          { stock: 1000, operation: 'SET' },
        ),
      ).rejects.toThrow(/Only the merchant owner/)
    })

    it('hides DRAFT and ARCHIVED products from non-owners and blocks cart/checkout on them', async () => {
      const draftProduct = await isolatedController.createProduct(merchantOwnerAuth, {
        merchantId,
        title: 'Unreleased Prototype',
        category: 'Audio',
        images: ['https://assets.willow.app/reference_crops/10_ui_components.png'],
        skus: [{ sku: 'PROTO-01', name: 'V1', price: 999000, stock: 5, weightGrams: 300 }],
      })
      await isolatedController.updateProduct(merchantOwnerAuth, draftProduct.id, { status: 'DRAFT' })

      // Owner can still see it
      const ownerGet = await isolatedController.getProduct(merchantOwnerAuth, draftProduct.id)
      expect(ownerGet.status).toBe('DRAFT')
      const ownerList = await isolatedController.listProducts(merchantOwnerAuth, { merchantId })
      expect(ownerList.some((p) => p.id === draftProduct.id)).toBe(true)

      // Stranger/buyer cannot see, cart, or buy it
      await expect(isolatedController.getProduct(buyerAuth, draftProduct.id)).rejects.toThrow(/not found/)
      const buyerList = await isolatedController.listProducts(buyerAuth, { merchantId })
      expect(buyerList.some((p) => p.id === draftProduct.id)).toBe(false)

      await expect(
        isolatedController.addToCart(buyerAuth, {
          merchantId,
          productId: draftProduct.id,
          skuId: draftProduct.skus[0]!.id,
          quantity: 1,
        }),
      ).rejects.toThrow(/not found/)

      await expect(
        isolatedController.checkout(buyerAuth, {
          merchantId,
          idempotencyKey: 'draft-checkout-attempt-1',
          items: [{ skuId: draftProduct.skus[0]!.id, quantity: 1 }],
          shippingAddress,
          courier,
          paymentMethod: 'WALLET',
        }),
      ).rejects.toThrow(/not found/)
    })

    it('strictly isolates cart operations per authenticated user and validates product-merchant binding', async () => {
      // Mismatched merchantId vs product.merchantId is rejected
      const otherMerchant = await isolatedController.onboardMerchant(otherUserAuth, {
        name: 'Other Store',
        slug: 'other-store-isolation',
        category: 'OTHER',
        instantDeliveryEnabled: false,
      })

      await expect(
        isolatedController.addToCart(buyerAuth, {
          merchantId: otherMerchant.id,
          productId,
          skuId,
          quantity: 1,
        }),
      ).rejects.toThrow(/does not belong to merchant/)

      // Buyer adds an item to their cart
      const buyerCart = await isolatedController.addToCart(buyerAuth, {
        merchantId,
        productId,
        skuId,
        quantity: 2,
      })
      const buyerItemId = buyerCart.items[0]!.id

      // Other user sees only their own empty cart
      const otherCart = await isolatedController.getCart(otherUserAuth)
      expect(otherCart.userId).toBe(otherUserAuth.userId)
      expect(otherCart.items).toHaveLength(0)

      // Other user cannot PATCH or DELETE buyer's cart item (404)
      await expect(
        isolatedController.updateCartItem(otherUserAuth, buyerItemId, { quantity: 1 }),
      ).rejects.toThrow(/not found/)
      await expect(
        isolatedController.removeCartItem(otherUserAuth, buyerItemId),
      ).rejects.toThrow(/not found/)

      // Clearing other user's cart does not affect buyer's cart
      await isolatedController.clearCart(otherUserAuth)
      const buyerCartAfter = await isolatedController.getCart(buyerAuth)
      expect(buyerCartAfter.items).toHaveLength(1)
      expect(buyerCartAfter.items[0]!.id).toBe(buyerItemId)
      expect(buyerCartAfter.items[0]!.quantity).toBe(2)
    })

    it('scopes checkout idempotency per buyer and restricts order reads/tracking to buyer or merchant owner', async () => {
      const sharedIdempotencyKey = 'shared-idemp-key-123456'

      const buyerOrder = await isolatedController.checkout(buyerAuth, {
        merchantId,
        idempotencyKey: sharedIdempotencyKey,
        items: [{ skuId, quantity: 1 }],
        shippingAddress,
        courier,
        paymentMethod: 'WALLET',
      })
      expect(buyerOrder.buyerId).toBe(buyerAuth.userId)

      // Stranger using the exact same idempotency key does NOT receive buyer's order
      const otherOrder = await isolatedController.checkout(otherUserAuth, {
        merchantId,
        idempotencyKey: sharedIdempotencyKey,
        items: [{ skuId, quantity: 1 }],
        shippingAddress,
        courier,
        paymentMethod: 'QRIS',
      })
      expect(otherOrder.id).not.toBe(buyerOrder.id)
      expect(otherOrder.buyerId).toBe(otherUserAuth.userId)

      // GET /commerce/orders/:id — buyer and merchant owner succeed; third party refused (403)
      const byBuyer = await isolatedController.getOrder(buyerAuth, buyerOrder.id)
      expect(byBuyer.id).toBe(buyerOrder.id)

      const byMerchant = await isolatedController.getOrder(merchantOwnerAuth, buyerOrder.id)
      expect(byMerchant.id).toBe(buyerOrder.id)

      await expect(
        isolatedController.getOrder(otherUserAuth, buyerOrder.id),
      ).rejects.toThrow(/permission to view this order/)
      await expect(
        isolatedService.getOrder(
          { userId: otherUserAuth.userId, sessionId: 's', platformRole: 'PLATFORM_ADMIN' },
          buyerOrder.id,
        ),
      ).rejects.toThrow(/permission to view this order/)

      // GET /commerce/orders/:id/tracking — buyer and merchant owner succeed; third party refused (403)
      const trackingByBuyer = await isolatedController.getShipmentTracking(buyerAuth, buyerOrder.id)
      expect(trackingByBuyer.trackingNumber).toBe(buyerOrder.shipment.trackingNumber)

      const trackingByMerchant = await isolatedController.getShipmentTracking(merchantOwnerAuth, buyerOrder.id)
      expect(trackingByMerchant.trackingNumber).toBe(buyerOrder.shipment.trackingNumber)

      await expect(
        isolatedController.getShipmentTracking(otherUserAuth, buyerOrder.id),
      ).rejects.toThrow(/permission to view this order/)

      // GET /commerce/orders — buyer list only returns caller's own orders
      const buyerList = await isolatedController.listOrders(buyerAuth, { role: 'BUYER' })
      expect(buyerList.every((o) => o.buyerId === buyerAuth.userId)).toBe(true)
      expect(buyerList.some((o) => o.id === otherOrder.id)).toBe(false)

      // GET /commerce/orders?role=MERCHANT — stranger cannot query merchant's orders
      const strangerMerchantList = await isolatedController.listOrders(otherUserAuth, { role: 'MERCHANT' })
      expect(strangerMerchantList.some((o) => o.id === buyerOrder.id)).toBe(false)

      await expect(
        isolatedController.listOrders(otherUserAuth, { role: 'MERCHANT', merchantId }),
      ).rejects.toThrow(/Only the merchant owner/)

      const ownerMerchantList = await isolatedController.listOrders(merchantOwnerAuth, {
        role: 'MERCHANT',
        merchantId,
      })
      expect(ownerMerchantList.some((o) => o.id === buyerOrder.id)).toBe(true)
    })

    it('restricts PATCH /orders/:id/status and POST /orders/:id/tracking/milestones strictly to merchant owner', async () => {
      const order = await isolatedController.checkout(buyerAuth, {
        merchantId,
        idempotencyKey: 'status-authz-order-0001',
        items: [{ skuId, quantity: 1 }],
        shippingAddress,
        courier,
        paymentMethod: 'WALLET',
      })

      // Buyer is refused on PATCH /commerce/orders/:id/status (even for valid or invalid transitions)
      await expect(
        isolatedController.updateOrderStatus(buyerAuth, order.id, { status: 'PROCESSING' }),
      ).rejects.toThrow(/Only the merchant owner/)
      await expect(
        isolatedController.updateOrderStatus(buyerAuth, order.id, { status: 'SHIPPED' }),
      ).rejects.toThrow(/Only the merchant owner/)
      await expect(
        isolatedController.updateOrderStatus(buyerAuth, order.id, { status: 'DELIVERED' }),
      ).rejects.toThrow(/Only the merchant owner/)
      await expect(
        isolatedController.updateOrderStatus(buyerAuth, order.id, { status: 'COMPLETED' }),
      ).rejects.toThrow(/Only the merchant owner/)
      await expect(
        isolatedController.updateOrderStatus(buyerAuth, order.id, { status: 'REFUNDED' }),
      ).rejects.toThrow(/Only the merchant owner/)

      // Stranger is refused on PATCH /commerce/orders/:id/status
      await expect(
        isolatedController.updateOrderStatus(otherUserAuth, order.id, { status: 'PROCESSING' }),
      ).rejects.toThrow(/Only the merchant owner/)

      // Buyer and stranger are refused on POST /commerce/orders/:id/tracking/milestones
      await expect(
        isolatedController.addShipmentMilestone(buyerAuth, order.id, {
          milestone: 'DELIVERED',
          location: 'Jakarta',
          description: 'Buyer forged delivery',
        }),
      ).rejects.toThrow(/Only the merchant owner/)
      await expect(
        isolatedController.addShipmentMilestone(otherUserAuth, order.id, {
          milestone: 'IN_TRANSIT',
          location: 'Jakarta',
          description: 'Stranger forged milestone',
        }),
      ).rejects.toThrow(/Only the merchant owner/)

      // Merchant owner succeeds on status transitions and milestones
      const processing = await isolatedController.updateOrderStatus(merchantOwnerAuth, order.id, {
        status: 'PROCESSING',
      })
      expect(processing.status).toBe('PROCESSING')

      const milestone = await isolatedController.addShipmentMilestone(merchantOwnerAuth, order.id, {
        milestone: 'PICKED_UP',
        location: 'Jakarta Selatan',
        description: 'Kurir telah menjemput paket.',
      })
      expect(milestone.currentStatus).toBe('PICKED_UP')
    })

    it('restricts POST /orders/:id/cancel to buyer or merchant owner and refuses strangers', async () => {
      const orderForBuyerCancel = await isolatedController.checkout(buyerAuth, {
        merchantId,
        idempotencyKey: 'cancel-authz-buyer-0001',
        items: [{ skuId, quantity: 2 }],
        shippingAddress,
        courier,
        paymentMethod: 'WALLET',
      })

      const stockBeforeStrangerAttempt = (
        await isolatedController.getProduct(merchantOwnerAuth, productId)
      ).skus[0]!.stock

      // Stranger cannot cancel buyer's order and stock must remain unchanged
      await expect(
        isolatedController.cancelOrder(otherUserAuth, orderForBuyerCancel.id, {
          reason: 'Unauthorized cancel attempt',
        }),
      ).rejects.toThrow(/permission to view this order/)

      const stockAfterStrangerAttempt = (
        await isolatedController.getProduct(merchantOwnerAuth, productId)
      ).skus[0]!.stock
      expect(stockAfterStrangerAttempt).toBe(stockBeforeStrangerAttempt)

      // Buyer can cancel their own order and stock is restored (+2)
      const buyerCancelled = await isolatedController.cancelOrder(buyerAuth, orderForBuyerCancel.id, {
        reason: 'Changed mind',
      })
      expect(buyerCancelled.status).toBe('CANCELLED')
      const stockAfterBuyerCancel = (
        await isolatedController.getProduct(merchantOwnerAuth, productId)
      ).skus[0]!.stock
      expect(stockAfterBuyerCancel).toBe(stockBeforeStrangerAttempt + 2)

      // Merchant owner can also cancel an unfulfilled order
      const orderForMerchantCancel = await isolatedController.checkout(buyerAuth, {
        merchantId,
        idempotencyKey: 'cancel-authz-merchant-0002',
        items: [{ skuId, quantity: 1 }],
        shippingAddress,
        courier,
        paymentMethod: 'QRIS',
      })
      const merchantCancelled = await isolatedController.cancelOrder(
        merchantOwnerAuth,
        orderForMerchantCancel.id,
        { reason: 'Out of stock at fulfillment center' },
      )
      expect(merchantCancelled.status).toBe('CANCELLED')
    })

    it('rejects missing actor identity and empty resource IDs cleanly', async () => {
      const emptyActor = { userId: '   ', sessionId: 'empty', installationId: 'empty' }

      await expect(isolatedController.getCart(emptyActor)).rejects.toThrow(
        /Authenticated user identity is required/,
      )
      await expect(
        isolatedController.calculateShippingRates(emptyActor, {
          merchantId,
          destinationCity: 'Jakarta Selatan',
          destinationPostalCode: '12190',
          totalWeightGrams: 1000,
        }),
      ).rejects.toThrow(/Authenticated user identity is required/)

      await expect(isolatedController.getMerchant(buyerAuth, '')).rejects.toThrow(/not found/)
      await expect(isolatedController.getProduct(buyerAuth, '   ')).rejects.toThrow(/not found/)
      await expect(isolatedController.getOrder(buyerAuth, '')).rejects.toThrow(/not found/)
      await expect(isolatedController.removeCartItem(buyerAuth, '')).rejects.toThrow(/not found/)
    })
  })
})
