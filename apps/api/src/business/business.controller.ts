import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
  HttpCode,
} from '@nestjs/common'
import { AuthGuard } from '../auth/auth.guard'
import { CurrentUser, type AuthContext } from '../auth/current-user.decorator'
import { ZodValidationPipe } from '../common/zod-validation.pipe'
import { BusinessService } from './business.service'
import {
  createBusinessAccountSchema,
  updateBusinessAccountSchema,
  listBusinessAccountsQuerySchema,
  publishArticleSchema,
  listArticlesQuerySchema,
  createSupportTicketSchema,
  assignAgentSchema,
  sendSupportMessageSchema,
  updateTicketStatusSchema,
  listSupportTicketsQuerySchema,
  type CreateBusinessAccountInput,
  type UpdateBusinessAccountInput,
  type ListBusinessAccountsQuery,
  type PublishArticleInput,
  type ListArticlesQuery,
  type CreateSupportTicketInput,
  type AssignAgentInput,
  type SendSupportMessageInput,
  type UpdateTicketStatusInput,
  type ListSupportTicketsQuery,
} from './dto'

@Controller('business')
@UseGuards(AuthGuard)
export class BusinessController {
  constructor(private readonly business: BusinessService) {}

  // ── 1. Business Accounts ──────────────────────────────────────────

  @Post('accounts')
  @HttpCode(201)
  async createAccount(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(createBusinessAccountSchema)) body: CreateBusinessAccountInput,
  ) {
    return this.business.createAccount(auth, body)
  }

  @Get('accounts')
  async listAccounts(
    @CurrentUser() _auth: AuthContext,
    @Query(new ZodValidationPipe(listBusinessAccountsQuerySchema)) query: ListBusinessAccountsQuery,
  ) {
    return this.business.listAccounts(query)
  }

  @Get('accounts/:id')
  async getAccount(
    @CurrentUser() _auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.business.getAccount(id)
  }

  @Patch('accounts/:id')
  async updateAccount(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateBusinessAccountSchema)) body: UpdateBusinessAccountInput,
  ) {
    return this.business.updateAccount(auth, id, body)
  }

  // ── 2. Follower Subscriptions ─────────────────────────────────────

  @Post('accounts/:id/subscribe')
  @HttpCode(200)
  async subscribe(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.business.subscribe(auth, id)
  }

  @Post('accounts/:id/unsubscribe')
  @HttpCode(200)
  async unsubscribe(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.business.unsubscribe(auth, id)
  }

  @Get('accounts/:id/followers')
  async getFollowers(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.business.getFollowers(auth, id)
  }

  // ── 3. Articles & Broadcast Feed ──────────────────────────────────

  @Post('accounts/:id/articles')
  @HttpCode(201)
  async publishArticle(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(publishArticleSchema)) body: PublishArticleInput,
  ) {
    return this.business.publishArticle(auth, id, body)
  }

  @Get('articles')
  async listArticles(
    @CurrentUser() _auth: AuthContext,
    @Query(new ZodValidationPipe(listArticlesQuerySchema)) query: ListArticlesQuery,
  ) {
    return this.business.listArticles(query)
  }

  @Get('articles/:id')
  async getArticle(
    @CurrentUser() _auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.business.getArticle(id)
  }

  // ── 4. Customer Support Agent Routing & Inbox ─────────────────────

  @Post('accounts/:id/agents')
  @HttpCode(201)
  async registerAgent(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body('agentUserId') agentUserId: string,
  ) {
    return this.business.registerAgent(auth, id, agentUserId)
  }

  @Get('accounts/:id/agents')
  async listAgents(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.business.listAgents(auth, id)
  }

  @Post('support/tickets')
  @HttpCode(201)
  async createTicket(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(createSupportTicketSchema)) body: CreateSupportTicketInput,
  ) {
    return this.business.createSupportTicket(auth, body)
  }

  @Get('support/tickets')
  async listTickets(
    @CurrentUser() auth: AuthContext,
    @Query(new ZodValidationPipe(listSupportTicketsQuerySchema)) query: ListSupportTicketsQuery,
  ) {
    return this.business.listSupportTickets(auth, query)
  }

  @Get('support/tickets/:id')
  async getTicket(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
  ) {
    return this.business.getSupportTicket(auth, id)
  }

  @Patch('support/tickets/:id/assign')
  async assignAgent(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(assignAgentSchema)) body: AssignAgentInput,
  ) {
    return this.business.assignAgent(auth, id, body)
  }

  @Post('support/tickets/:id/messages')
  @HttpCode(201)
  async sendMessage(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(sendSupportMessageSchema)) body: SendSupportMessageInput,
  ) {
    return this.business.sendSupportMessage(auth, id, body)
  }

  @Patch('support/tickets/:id/status')
  async updateTicketStatus(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateTicketStatusSchema)) body: UpdateTicketStatusInput,
  ) {
    return this.business.updateTicketStatus(auth, id, body)
  }
}
