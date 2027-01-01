import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import type { Actor } from '../authz/authz.service'
import {
  registerAgentSchema,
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

export interface BusinessAccount {
  id: string
  ownerId: string
  name: string
  category: string
  description: string | null
  logoUrl: string | null
  website: string | null
  contactEmail: string | null
  contactPhone: string | null
  address: string | null
  greetingMessage: string | null
  verified: boolean
  followerCount: number
  createdAt: string
  updatedAt: string
}

export interface BusinessArticle {
  id: string
  businessId: string
  title: string
  summary: string | null
  content: string
  coverImageUrl: string | null
  author: string | null
  tags: string[]
  publishedAt: string
  viewCount: number
  readCount: number
}

export interface SupportMessage {
  id: string
  ticketId: string
  senderId: string
  senderType: 'CUSTOMER' | 'AGENT' | 'BOT'
  content: string
  createdAt: string
}

export interface SupportTicket {
  id: string
  businessId: string
  customerId: string
  assignedAgentId: string | null
  subject: string
  status: 'OPEN' | 'ASSIGNED' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED'
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'
  resolutionNotes: string | null
  createdAt: string
  updatedAt: string
  messages: SupportMessage[]
}

@Injectable()
export class BusinessService {
  // In-memory repositories for Super-App Business Accounts, Subscriptions, Broadcasts, and Customer Support
  private readonly accounts = new Map<string, BusinessAccount>()
  private readonly subscriptions = new Map<string, Set<string>>() // businessId -> Set of follower userIds
  private readonly articles = new Map<string, BusinessArticle>()
  private readonly tickets = new Map<string, SupportTicket>()
  private readonly agents = new Map<string, Set<string>>() // businessId -> Set of agent userIds

  constructor() {
    this.seedDefaults()
  }

  private seedDefaults() {
    const defaultBusinessId = '11111111-2222-3333-4444-555555555555'
    const defaultOwnerId = '00000000-0000-0000-0000-000000000001'

    const officialAccount: BusinessAccount = {
      id: defaultBusinessId,
      ownerId: defaultOwnerId,
      name: 'Willow Official News & Services',
      category: 'TECH',
      description: 'Akun Resmi Berita, Pengumuman, dan Layanan Dukungan Platform Willow Super-App.',
      logoUrl: 'https://assets.willow.app/branding/willow_symbol_gradient_512.png',
      website: 'https://willow.app',
      contactEmail: 'support@willow.app',
      contactPhone: '+6281100001111',
      address: 'Pacific Century Place Lt. 21, SCBD, Jakarta Selatan',
      greetingMessage: 'Halo! Selamat datang di Layanan Resmi Willow. Silakan pilih menu bantuan atau tunggu agen kami.',
      verified: true,
      followerCount: 1250,
      createdAt: new Date(Date.now() - 30 * 86400 * 1000).toISOString(),
      updatedAt: new Date(Date.now() - 30 * 86400 * 1000).toISOString(),
    }

    this.accounts.set(defaultBusinessId, officialAccount)
    this.subscriptions.set(defaultBusinessId, new Set<string>(['user-test-sub-1', 'user-test-sub-2']))
    this.agents.set(defaultBusinessId, new Set<string>([defaultOwnerId]))

    // Seed broadcast article
    const articleId = '22222222-3333-4444-5555-666666666666'
    this.articles.set(articleId, {
      id: articleId,
      businessId: defaultBusinessId,
      title: 'Selamat Datang di Willow Super-App v2.0',
      summary: 'Temukan kemudahan pesan instan kerja, dompet digital QRIS, dan ekosistem mini apps dalam satu aplikasi.',
      content: 'Kami dengan bangga mengumumkan rilis Willow Super-App v2.0 dengan peningkatan performa, keamanan privasi, dan integrasi pembayaran lokal.',
      coverImageUrl: 'https://assets.willow.app/reference_crops/01_brand_cover.png',
      author: 'Willow Editorial Team',
      tags: ['superapp', 'update', 'pengumuman'],
      publishedAt: new Date(Date.now() - 2 * 86400 * 1000).toISOString(),
      viewCount: 4320,
      readCount: 3105,
    })
  }

  // ── Authorization Helpers ────────────────────────────────────────────

  private assertActor(actor: Actor): void {
    if (!actor?.userId || !actor.userId.trim()) {
      throw new ForbiddenException('Authenticated user context is required')
    }
  }

  private isBusinessOwnerOrAdmin(actor: Actor, account: BusinessAccount): boolean {
    return account.ownerId === actor.userId || actor.platformRole === 'PLATFORM_ADMIN'
  }

  private isBusinessStaff(actor: Actor, businessId: string): boolean {
    if (actor.platformRole === 'PLATFORM_ADMIN') return true
    const account = this.accounts.get(businessId)
    if (!account) return false
    if (account.ownerId === actor.userId) return true
    const agents = this.agents.get(businessId)
    return agents?.has(actor.userId) ?? false
  }

  private isRegisteredStaffUser(userId: string, businessId: string): boolean {
    const account = this.accounts.get(businessId)
    if (!account) return false
    if (account.ownerId === userId) return true
    const agents = this.agents.get(businessId)
    return agents?.has(userId) ?? false
  }

  // ── 1. Official / Business Account Lifecycle ─────────────────────────

  async createAccount(actor: Actor, input: CreateBusinessAccountInput): Promise<BusinessAccount> {
    this.assertActor(actor)
    const id = randomUUID()
    const now = new Date().toISOString()
    const account: BusinessAccount = {
      id,
      ownerId: actor.userId,
      name: input.name,
      category: input.category,
      description: input.description ?? null,
      logoUrl: input.logoUrl ?? null,
      website: input.website ?? null,
      contactEmail: input.contactEmail ?? null,
      contactPhone: input.contactPhone ?? null,
      address: input.address ?? null,
      greetingMessage: input.greetingMessage ?? null,
      verified: false,
      followerCount: 0,
      createdAt: now,
      updatedAt: now,
    }

    this.accounts.set(id, account)
    this.subscriptions.set(id, new Set<string>())
    this.agents.set(id, new Set<string>([actor.userId]))

    return account
  }

  async listAccounts(query?: ListBusinessAccountsQuery): Promise<BusinessAccount[]> {
    let list = Array.from(this.accounts.values())

    if (query?.category) {
      list = list.filter((a) => a.category.toUpperCase() === query.category?.toUpperCase())
    }

    if (query?.search) {
      const s = query.search.toLowerCase()
      list = list.filter((a) => a.name.toLowerCase().includes(s) || (a.description?.toLowerCase().includes(s) ?? false))
    }

    if (query?.verifiedOnly === 'true') {
      list = list.filter((a) => a.verified)
    }

    return list
  }

  async getAccount(id: string): Promise<BusinessAccount> {
    if (!id || !id.trim()) {
      throw new NotFoundException('Business account not found')
    }
    const account = this.accounts.get(id)
    if (!account) {
      throw new NotFoundException(`Business account ${id} not found`)
    }
    return account
  }

  async updateAccount(actor: Actor, id: string, input: UpdateBusinessAccountInput): Promise<BusinessAccount> {
    this.assertActor(actor)
    const account = await this.getAccount(id)
    if (!this.isBusinessOwnerOrAdmin(actor, account)) {
      throw new ForbiddenException('Only the business owner or platform administrator can update this account')
    }

    const updated: BusinessAccount = {
      ...account,
      name: input.name ?? account.name,
      category: input.category ?? account.category,
      description: input.description !== undefined ? input.description : account.description,
      logoUrl: input.logoUrl !== undefined ? input.logoUrl : account.logoUrl,
      website: input.website !== undefined ? input.website : account.website,
      contactEmail: input.contactEmail !== undefined ? input.contactEmail : account.contactEmail,
      contactPhone: input.contactPhone !== undefined ? input.contactPhone : account.contactPhone,
      address: input.address !== undefined ? input.address : account.address,
      greetingMessage: input.greetingMessage !== undefined ? input.greetingMessage : account.greetingMessage,
      verified: input.verified !== undefined ? input.verified : account.verified,
      updatedAt: new Date().toISOString(),
    }

    this.accounts.set(id, updated)
    return updated
  }

  // ── 2. Follower Subscription System ──────────────────────────────────

  async subscribe(actor: Actor, businessId: string): Promise<{ subscribed: boolean; followerCount: number }> {
    this.assertActor(actor)
    const account = await this.getAccount(businessId)
    let followers = this.subscriptions.get(businessId)
    if (!followers) {
      followers = new Set<string>()
      this.subscriptions.set(businessId, followers)
    }

    followers.add(actor.userId)
    account.followerCount = followers.size
    this.accounts.set(businessId, account)

    return {
      subscribed: true,
      followerCount: account.followerCount,
    }
  }

  async unsubscribe(actor: Actor, businessId: string): Promise<{ subscribed: boolean; followerCount: number }> {
    this.assertActor(actor)
    const account = await this.getAccount(businessId)
    const followers = this.subscriptions.get(businessId)
    if (followers) {
      followers.delete(actor.userId)
      account.followerCount = followers.size
      this.accounts.set(businessId, account)
    }

    return {
      subscribed: false,
      followerCount: account.followerCount,
    }
  }

  async isFollowing(userId: string, businessId: string): Promise<boolean> {
    const followers = this.subscriptions.get(businessId)
    return followers ? followers.has(userId) : false
  }

  async getFollowers(actor: Actor, businessId: string): Promise<string[]> {
    this.assertActor(actor)
    const account = await this.getAccount(businessId)
    if (!this.isBusinessStaff(actor, account.id)) {
      throw new ForbiddenException('Only the business owner or support agents can view business followers')
    }
    const followers = this.subscriptions.get(businessId)
    return followers ? Array.from(followers) : []
  }

  // ── 3. Article Broadcast / Official Feed ─────────────────────────────

  async publishArticle(actor: Actor, businessId: string, input: PublishArticleInput): Promise<BusinessArticle> {
    this.assertActor(actor)
    const account = await this.getAccount(businessId)
    if (!this.isBusinessStaff(actor, account.id)) {
      throw new ForbiddenException('Not authorized to publish broadcasts for this business account')
    }

    const id = randomUUID()
    const article: BusinessArticle = {
      id,
      businessId,
      title: input.title,
      summary: input.summary ?? null,
      content: input.content,
      coverImageUrl: input.coverImageUrl ?? null,
      author: input.author ?? account.name,
      tags: input.tags ?? [],
      publishedAt: new Date().toISOString(),
      viewCount: 0,
      readCount: 0,
    }

    this.articles.set(id, article)
    return article
  }

  async listArticles(query?: ListArticlesQuery): Promise<BusinessArticle[]> {
    let list = Array.from(this.articles.values())
    if (query?.businessId) {
      list = list.filter((a) => a.businessId === query.businessId)
    }
    list.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
    if (query?.limit) {
      list = list.slice(0, query.limit)
    }
    return list
  }

  async getArticle(id: string): Promise<BusinessArticle> {
    if (!id || !id.trim()) {
      throw new NotFoundException('Article not found')
    }
    const article = this.articles.get(id)
    if (!article) {
      throw new NotFoundException(`Article ${id} not found`)
    }
    // Increment view count
    article.viewCount += 1
    return article
  }

  // ── 4. Customer Support Agent Routing Inbox ──────────────────────────

  async registerAgent(actor: Actor, businessId: string, agentUserId: string): Promise<{ success: boolean }> {
    this.assertActor(actor)
    const account = await this.getAccount(businessId)
    if (!this.isBusinessOwnerOrAdmin(actor, account)) {
      throw new ForbiddenException('Only the business owner can register support agents')
    }

    const parsed = registerAgentSchema.safeParse({ agentUserId })
    if (!parsed.success) {
      throw new BadRequestException('agentUserId must be a valid UUID')
    }

    let agentSet = this.agents.get(businessId)
    if (!agentSet) {
      agentSet = new Set<string>()
      this.agents.set(businessId, agentSet)
    }
    agentSet.add(parsed.data.agentUserId)
    return { success: true }
  }

  async listAgents(actor: Actor, businessId: string): Promise<string[]> {
    this.assertActor(actor)
    const account = await this.getAccount(businessId)
    if (!this.isBusinessStaff(actor, account.id)) {
      throw new ForbiddenException('Only the business owner or support agents can view business agents')
    }
    const agentSet = this.agents.get(businessId)
    return agentSet ? Array.from(agentSet) : []
  }

  async createSupportTicket(actor: Actor, input: CreateSupportTicketInput): Promise<SupportTicket> {
    this.assertActor(actor)
    const account = await this.getAccount(input.businessId)
    const ticketId = randomUUID()
    const now = new Date().toISOString()

    const initialMessage: SupportMessage = {
      id: randomUUID(),
      ticketId,
      senderId: actor.userId,
      senderType: 'CUSTOMER',
      content: input.initialMessage,
      createdAt: now,
    }

    // Auto routing: pick an available agent or leave unassigned in inbox pool
    const agents = this.agents.get(input.businessId)
    let assignedAgentId: string | null = null
    if (agents && agents.size > 0) {
      // Pick first agent or owner as default router
      assignedAgentId = Array.from(agents)[0] ?? null
    }

    const ticket: SupportTicket = {
      id: ticketId,
      businessId: input.businessId,
      customerId: actor.userId,
      assignedAgentId,
      subject: input.subject,
      status: assignedAgentId ? 'ASSIGNED' : 'OPEN',
      priority: input.priority,
      resolutionNotes: null,
      createdAt: now,
      updatedAt: now,
      messages: [initialMessage],
    }

    // If business has greeting message, add automated bot greeting
    if (account.greetingMessage) {
      const greetingMsg: SupportMessage = {
        id: randomUUID(),
        ticketId,
        senderId: account.id,
        senderType: 'BOT',
        content: account.greetingMessage,
        createdAt: new Date(Date.now() + 50).toISOString(),
      }
      ticket.messages.push(greetingMsg)
    }

    this.tickets.set(ticketId, ticket)
    return ticket
  }

  async listSupportTickets(actor: Actor, query?: ListSupportTicketsQuery): Promise<SupportTicket[]> {
    this.assertActor(actor)

    // Access control first: caller only sees tickets they created or tickets belonging to a
    // business account where they are the owner, a registered support agent, or platform admin.
    let list = Array.from(this.tickets.values()).filter(
      (t) => t.customerId === actor.userId || this.isBusinessStaff(actor, t.businessId),
    )

    if (query?.businessId) {
      list = list.filter((t) => t.businessId === query.businessId)
    }

    if (query?.status) {
      list = list.filter((t) => t.status === query.status)
    }

    if (query?.assignedAgentId) {
      list = list.filter((t) => t.assignedAgentId === query.assignedAgentId)
    }

    return list
  }

  async getSupportTicket(actor: Actor, id: string): Promise<SupportTicket> {
    this.assertActor(actor)
    if (!id || !id.trim()) {
      throw new NotFoundException('Support ticket not found')
    }
    const ticket = this.tickets.get(id)
    if (!ticket) {
      throw new NotFoundException(`Support ticket ${id} not found`)
    }

    if (ticket.customerId !== actor.userId && !this.isBusinessStaff(actor, ticket.businessId)) {
      throw new ForbiddenException('Not authorized to access this support ticket')
    }

    return ticket
  }

  async assignAgent(actor: Actor, ticketId: string, input: AssignAgentInput): Promise<SupportTicket> {
    const ticket = await this.getSupportTicket(actor, ticketId)
    if (!this.isBusinessStaff(actor, ticket.businessId)) {
      throw new ForbiddenException('Only support agents or business owners can reassign tickets')
    }

    if (!this.isRegisteredStaffUser(input.agentId, ticket.businessId)) {
      throw new BadRequestException(
        'Assigned agent must be the business owner or a registered agent of this business account',
      )
    }

    ticket.assignedAgentId = input.agentId
    ticket.status = 'ASSIGNED'
    ticket.updatedAt = new Date().toISOString()
    this.tickets.set(ticketId, ticket)
    return ticket
  }

  async sendSupportMessage(actor: Actor, ticketId: string, input: SendSupportMessageInput): Promise<SupportMessage> {
    const ticket = await this.getSupportTicket(actor, ticketId)
    const isStaff = this.isBusinessStaff(actor, ticket.businessId)
    const isCustomer = ticket.customerId === actor.userId

    if ((input.senderType === 'AGENT' || input.senderType === 'BOT') && !isStaff) {
      throw new ForbiddenException('Only support agents or business owners can send agent or bot messages')
    }
    if (input.senderType === 'CUSTOMER' && !isCustomer) {
      throw new ForbiddenException('Only the ticket creator can send customer messages')
    }

    const now = new Date().toISOString()

    const msg: SupportMessage = {
      id: randomUUID(),
      ticketId,
      senderId: actor.userId,
      senderType: input.senderType,
      content: input.content,
      createdAt: now,
    }

    ticket.messages.push(msg)
    if (input.senderType === 'AGENT' && ticket.status === 'ASSIGNED') {
      ticket.status = 'IN_PROGRESS'
    }
    ticket.updatedAt = now
    this.tickets.set(ticketId, ticket)

    return msg
  }

  async updateTicketStatus(actor: Actor, ticketId: string, input: UpdateTicketStatusInput): Promise<SupportTicket> {
    const ticket = await this.getSupportTicket(actor, ticketId)
    if (!this.isBusinessStaff(actor, ticket.businessId)) {
      throw new ForbiddenException('Only agents or owners can update ticket status')
    }

    ticket.status = input.status
    if (input.resolutionNotes !== undefined) {
      ticket.resolutionNotes = input.resolutionNotes
    }
    ticket.updatedAt = new Date().toISOString()
    this.tickets.set(ticketId, ticket)
    return ticket
  }
}
