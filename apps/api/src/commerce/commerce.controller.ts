import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  HttpCode,
} from '@nestjs/common'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { ZodValidationPipe } from '../common/zod-validation.pipe'
import { CommerceService } from './commerce.service'
import {
  onboardMerchantSchema,
  updateMerchantSchema,
  listMerchantsQuerySchema,
  createProductSchema,
  updateProductSchema,
  updateSkuStockSchema,
  listProductsQuerySchema,
  addToCartSchema,
  updateCartItemSchema,
  checkoutOrderSchema,
  updateOrderStatusSchema,
  cancelOrderSchema,
  listOrdersQuerySchema,
  calculateShippingRatesSchema,
  addShipmentMilestoneSchema,
  type OnboardMerchantInput,
  type UpdateMerchantInput,
  type ListMerchantsQuery,
  type CreateProductInput,
  type UpdateProductInput,
  type UpdateSkuStockInput,
  type ListProductsQuery,
  type AddToCartInput,
  type UpdateCartItemInput,
  type CheckoutOrderInput,
  type UpdateOrderStatusInput,
  type CancelOrderInput,
  type ListOrdersQuery,
  type CalculateShippingRatesInput,
  type AddShipmentMilestoneInput,
} from './dto'

@Controller('commerce')
@UseGuards(AuthGuard)
export class CommerceController {
  constructor(private readonly commerce: CommerceService) {}

  // ── 1. Merchant Onboarding & Storefront ───────────────────────────

  @Post('merchants')
  @HttpCode(201)
  async onboardMerchant(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(onboardMerchantSchema)) body: OnboardMerchantInput,
  ) {
    return this.commerce.onboardMerchant(auth, body)
  }

  @Get('merchants')
  async listMerchants(
    @CurrentUser() auth: AuthContext,
    @Query(new ZodValidationPipe(listMerchantsQuerySchema)) query: ListMerchantsQuery,
  ) {
    return this.commerce.listMerchants(auth, query)
  }

  @Get('merchants/:idOrSlug')
  async getMerchant(
    @CurrentUser() auth: AuthContext,
    @Param('idOrSlug') idOrSlug: string,
  ) {
    return this.commerce.getMerchant(auth, idOrSlug)
  }

  @Patch('merchants/:id')
  async updateMerchant(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateMerchantSchema)) body: UpdateMerchantInput,
  ) {
    return this.commerce.updateMerchant(auth, id, body)
  }

  // ── 2. Product Catalog & SKU Inventory ────────────────────────────

  @Post('products')
  @HttpCode(201)
  async createProduct(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(createProductSchema)) body: CreateProductInput,
  ) {
    return this.commerce.createProduct(auth, body)
  }

  @Get('products')
  async listProducts(
    @CurrentUser() auth: AuthContext,
    @Query(new ZodValidationPipe(listProductsQuerySchema)) query: ListProductsQuery,
  ) {
    return this.commerce.listProducts(auth, query)
  }

  @Get('products/:id')
  async getProduct(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.commerce.getProduct(auth, id)
  }

  @Patch('products/:id')
  async updateProduct(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateProductSchema)) body: UpdateProductInput,
  ) {
    return this.commerce.updateProduct(auth, id, body)
  }

  @Patch('products/:id/skus/:skuId/stock')
  async updateSkuStock(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Param('skuId') skuId: string,
    @Body(new ZodValidationPipe(updateSkuStockSchema)) body: UpdateSkuStockInput,
  ) {
    return this.commerce.updateSkuStock(auth, id, skuId, body)
  }

  // ── 3. Shopping Cart ──────────────────────────────────────────────

  @Get('cart')
  async getCart(@CurrentUser() auth: AuthContext) {
    return this.commerce.getCart(auth)
  }

  @Post('cart/items')
  @HttpCode(201)
  async addToCart(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(addToCartSchema)) body: AddToCartInput,
  ) {
    return this.commerce.addToCart(auth, body)
  }

  @Patch('cart/items/:itemId')
  async updateCartItem(
    @CurrentUser() auth: AuthContext,
    @Param('itemId') itemId: string,
    @Body(new ZodValidationPipe(updateCartItemSchema)) body: UpdateCartItemInput,
  ) {
    return this.commerce.updateCartItem(auth, itemId, body)
  }

  @Delete('cart/items/:itemId')
  @HttpCode(200)
  async removeCartItem(
    @CurrentUser() auth: AuthContext,
    @Param('itemId') itemId: string,
  ) {
    return this.commerce.removeCartItem(auth, itemId)
  }

  @Delete('cart')
  @HttpCode(200)
  async clearCart(@CurrentUser() auth: AuthContext) {
    return this.commerce.clearCart(auth)
  }

  // ── 4. Order State Machine & Checkout ─────────────────────────────

  @Post('orders/checkout')
  @HttpCode(201)
  async checkout(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(checkoutOrderSchema)) body: CheckoutOrderInput,
  ) {
    return this.commerce.checkout(auth, body)
  }

  @Get('orders')
  async listOrders(
    @CurrentUser() auth: AuthContext,
    @Query(new ZodValidationPipe(listOrdersQuerySchema)) query: ListOrdersQuery,
  ) {
    return this.commerce.listOrders(auth, query)
  }

  @Get('orders/:id')
  async getOrder(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.commerce.getOrder(auth, id)
  }

  @Patch('orders/:id/status')
  async updateOrderStatus(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateOrderStatusSchema)) body: UpdateOrderStatusInput,
  ) {
    return this.commerce.updateOrderStatus(auth, id, body)
  }

  @Post('orders/:id/cancel')
  @HttpCode(200)
  async cancelOrder(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(cancelOrderSchema)) body: CancelOrderInput,
  ) {
    return this.commerce.cancelOrder(auth, id, body)
  }

  // ── 5. Courier Shipping & Tracking ────────────────────────────────

  @Post('shipping/rates')
  @HttpCode(200)
  async calculateShippingRates(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(calculateShippingRatesSchema)) body: CalculateShippingRatesInput,
  ) {
    return this.commerce.calculateShippingRates(auth, body)
  }

  @Get('orders/:id/tracking')
  async getShipmentTracking(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.commerce.getShipmentTracking(auth, id)
  }

  @Post('orders/:id/tracking/milestones')
  @HttpCode(201)
  async addShipmentMilestone(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addShipmentMilestoneSchema)) body: AddShipmentMilestoneInput,
  ) {
    return this.commerce.addShipmentMilestone(auth, id, body)
  }
}
