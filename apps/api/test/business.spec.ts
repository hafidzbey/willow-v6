import { describe, it, expect, beforeAll } from 'vitest'
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common'
import { GUARDS_METADATA } from '@nestjs/common/constants'
import { AuthGuard } from '../src/auth/auth.guard'
import { BusinessService } from '../src/business/business.service'
import { BusinessController } from '../src/business/business.controller'
import {
  createBusinessAccountSchema,
  publishArticleSchema,
  createSupportTicketSchema,
} from '../src/business/dto'

describe('P5: Business Accounts & Customer Operations', () => {
  let service: BusinessService
  let controller: BusinessController

  const ownerAuth = {
    userId: '00000000-0000-0000-0000-000000000001',
    sessionId: 'session-owner-1',
    installationId: 'install-session-owner-1',
  }

  const customerAuth = {
    userId: '00000000-0000-0000-0000-000000000002',
    sessionId: 'session-cust-1',
    installationId: 'install-session-cust-1',
  }

  const agentAuth = {
    userId: '00000000-0000-0000-0000-000000000003',
    sessionId: 'session-agent-1',
    installationId: 'install-session-agent-1',
  }

  const otherOwnerAuth = {
    userId: '00000000-0000-0000-0000-000000000004',
    sessionId: 'session-other-owner',
    installationId: 'install-session-other-owner',
  }

  const strangerAuth = {
    userId: '00000000-0000-0000-0000-999999999999',
    sessionId: 'session-stranger',
    installationId: 'install-session-stranger',
  }

  beforeAll(() => {
    service = new BusinessService()
    controller = new BusinessController(service)
  })

  it('enforces AuthGuard at class level for all 18 business routes', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, BusinessController) as unknown[] | undefined
    expect(guards).toContain(AuthGuard)
  })

  // ─────────────────────────────────────────────────────────────
  // 1. Official & Business Account Management
  // ─────────────────────────────────────────────────────────────
  describe('Official / Business Account Lifecycle', () => {
    let createdBusinessId = ''

    it('validates createBusinessAccountSchema strictly and strips caller-supplied ownerId', () => {
      expect(() => createBusinessAccountSchema.parse({})).toThrow()
      expect(() =>
        createBusinessAccountSchema.parse({
          name: 'A', // Too short
          category: 'TECH',
        }),
      ).toThrow()
      expect(() =>
        createBusinessAccountSchema.parse({
          name: 'Willow Official Store',
          category: 'INVALID_CAT',
        }),
      ).toThrow()

      const valid = createBusinessAccountSchema.parse({
        name: 'Kopi Kenangan Official',
        category: 'FNB',
        description: 'Pesan kopi favoritmu langsung di Willow Super-App',
        website: 'https://kopikenangan.com',
        contactEmail: 'order@kopikenangan.com',
        contactPhone: '+6281234567890',
        greetingMessage: 'Selamat datang di Official Store Kopi Kenangan!',
        ownerId: strangerAuth.userId,
        userId: strangerAuth.userId,
      })
      expect(valid.name).toBe('Kopi Kenangan Official')
      expect('ownerId' in valid).toBe(false)
      expect('userId' in valid).toBe(false)
    })

    it('creates a new business account via controller bound strictly to authenticated user', async () => {
      const account = await controller.createAccount(ownerAuth, {
        name: 'Kopi Kenangan Official',
        category: 'FNB',
        description: 'Pesan kopi favoritmu langsung di Willow Super-App',
        website: 'https://kopikenangan.com',
        contactEmail: 'order@kopikenangan.com',
        contactPhone: '+6281234567890',
        greetingMessage: 'Selamat datang di Official Store Kopi Kenangan!',
      })

      expect(account.id).toBeDefined()
      expect(account.ownerId).toBe(ownerAuth.userId)
      expect(account.name).toBe('Kopi Kenangan Official')
      expect(account.category).toBe('FNB')
      expect(account.verified).toBe(false)
      expect(account.followerCount).toBe(0)

      createdBusinessId = account.id
    })

    it('lists registered business accounts with filter and search', async () => {
      const all = await controller.listAccounts(ownerAuth, {})
      expect(all.length).toBeGreaterThanOrEqual(2)

      const fnb = await controller.listAccounts(ownerAuth, { category: 'FNB' })
      expect(fnb.some((a) => a.id === createdBusinessId)).toBe(true)

      const search = await controller.listAccounts(ownerAuth, { search: 'kenangan' })
      expect(search.some((a) => a.id === createdBusinessId)).toBe(true)
    })

    it('retrieves business account details by ID and returns 404 for unknown/blank ID', async () => {
      const account = await controller.getAccount(ownerAuth, createdBusinessId)
      expect(account.id).toBe(createdBusinessId)
      expect(account.name).toBe('Kopi Kenangan Official')

      await expect(controller.getAccount(strangerAuth, 'missing-business-id')).rejects.toBeInstanceOf(
        NotFoundException,
      )
      await expect(controller.getAccount(strangerAuth, '   ')).rejects.toBeInstanceOf(NotFoundException)
    })

    it('updates business account by owner', async () => {
      const updated = await controller.updateAccount(ownerAuth, createdBusinessId, {
        description: 'Deskripsi terupdate untuk official account',
        verified: true,
      })

      expect(updated.description).toBe('Deskripsi terupdate untuk official account')
      expect(updated.verified).toBe(true)
    })

    it('forbids unauthorized non-owner (customer, stranger, or registered agent) from updating business account', async () => {
      await controller.registerAgent(ownerAuth, createdBusinessId, agentAuth.userId)

      await expect(
        controller.updateAccount(customerAuth, createdBusinessId, {
          name: 'Hacked Store',
        }),
      ).rejects.toThrow('Only the business owner or platform administrator')

      await expect(
        controller.updateAccount(agentAuth, createdBusinessId, {
          name: 'Agent Hijack Store',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException)

      await expect(
        controller.updateAccount(strangerAuth, 'non-existent-id', {
          name: 'Ghost Store',
        }),
      ).rejects.toBeInstanceOf(NotFoundException)
    })
  })

  // ─────────────────────────────────────────────────────────────
  // 2. Follower Subscription System
  // ─────────────────────────────────────────────────────────────
  describe('Follower Subscription System', () => {
    const defaultBusinessId = '11111111-2222-3333-4444-555555555555'

    it('subscribes a user to official business account announcements', async () => {
      const initialFollowers = await controller.getFollowers(ownerAuth, defaultBusinessId)
      const initialCount = initialFollowers.length

      const res = await controller.subscribe(customerAuth, defaultBusinessId)
      expect(res.subscribed).toBe(true)
      expect(res.followerCount).toBe(initialCount + 1)

      const followers = await controller.getFollowers(ownerAuth, defaultBusinessId)
      expect(followers).toContain(customerAuth.userId)
    })

    it('forbids followers, strangers, and other business owners from enumerating account followers (IDOR)', async () => {
      // Even an active follower must not enumerate other followers' userIds
      await expect(controller.getFollowers(customerAuth, defaultBusinessId)).rejects.toBeInstanceOf(
        ForbiddenException,
      )
      await expect(controller.getFollowers(strangerAuth, defaultBusinessId)).rejects.toBeInstanceOf(
        ForbiddenException,
      )

      // Owner of a different business account must also be refused
      const otherBiz = await controller.createAccount(otherOwnerAuth, {
        name: 'Other Official Store',
        category: 'RETAIL',
      })
      expect(otherBiz.ownerId).toBe(otherOwnerAuth.userId)
      await expect(controller.getFollowers(otherOwnerAuth, defaultBusinessId)).rejects.toBeInstanceOf(
        ForbiddenException,
      )

      // Unknown business ID returns 404
      await expect(controller.getFollowers(ownerAuth, 'unknown-business-id')).rejects.toBeInstanceOf(
        NotFoundException,
      )
    })

    it('unsubscribes a user from official business account and returns 404 for unknown account', async () => {
      const res = await controller.unsubscribe(customerAuth, defaultBusinessId)
      expect(res.subscribed).toBe(false)

      const followers = await controller.getFollowers(ownerAuth, defaultBusinessId)
      expect(followers).not.toContain(customerAuth.userId)

      await expect(controller.subscribe(customerAuth, 'unknown-business-id')).rejects.toBeInstanceOf(
        NotFoundException,
      )
      await expect(controller.unsubscribe(customerAuth, 'unknown-business-id')).rejects.toBeInstanceOf(
        NotFoundException,
      )
    })
  })

  // ─────────────────────────────────────────────────────────────
  // 3. Article Broadcast Feed
  // ─────────────────────────────────────────────────────────────
  describe('Article Broadcast Feed', () => {
    const defaultBusinessId = '11111111-2222-3333-4444-555555555555'
    let publishedArticleId = ''

    it('validates publishArticleSchema strictly', () => {
      expect(() => publishArticleSchema.parse({})).toThrow()
      expect(() =>
        publishArticleSchema.parse({
          title: 'Hi', // Too short
          content: 'test', // Too short
        }),
      ).toThrow()

      const valid = publishArticleSchema.parse({
        title: 'Promo Spesial Super-App Weekend',
        summary: 'Dapatkan cashback QRIS hingga 50% di merchant pilihan.',
        content: 'Nikmati promo potongan harga spesial akhir pekan untuk semua transaksi Willow Pay QRIS.',
        coverImageUrl: 'https://assets.willow.app/promo.png',
        tags: ['promo', 'qris', 'weekend'],
      })
      expect(valid.title).toBe('Promo Spesial Super-App Weekend')
    })

    it('publishes broadcast article by official account owner', async () => {
      const article = await controller.publishArticle(ownerAuth, defaultBusinessId, {
        title: 'Peluncuran Fitur Baru Willow Customer Ops',
        summary: 'Layanan pelanggan kini langsung terhubung ke official account.',
        content: 'Dengan fitur baru ini, pengguna dapat langsung membuka tiket bantuan interaktif kepada official store.',
        coverImageUrl: 'https://assets.willow.app/ops.png',
        tags: ['fitur', 'bantuan'],
      })

      expect(article.id).toBeDefined()
      expect(article.businessId).toBe(defaultBusinessId)
      expect(article.title).toBe('Peluncuran Fitur Baru Willow Customer Ops')
      expect(article.viewCount).toBe(0)

      publishedArticleId = article.id
    })

    it('forbids unauthorized follower, stranger, or another business owner from publishing broadcast articles', async () => {
      await expect(
        controller.publishArticle(customerAuth, defaultBusinessId, {
          title: 'Spam Article',
          content: 'Spam content broadcast unauthorized attempt.',
        }),
      ).rejects.toThrow('Not authorized to publish broadcasts')

      await expect(
        controller.publishArticle(otherOwnerAuth, defaultBusinessId, {
          title: 'Cross-Business Article',
          content: 'Unauthorized cross-business broadcast attempt.',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException)

      await expect(
        controller.publishArticle(ownerAuth, 'unknown-business-id', {
          title: 'Missing Business Article',
          content: 'Attempting to publish to non-existent business.',
        }),
      ).rejects.toBeInstanceOf(NotFoundException)
    })

    it('lists published articles, tracks article reads, and returns 404 for unknown article ID', async () => {
      const articles = await controller.listArticles(customerAuth, {
        businessId: defaultBusinessId,
      })
      expect(articles.length).toBeGreaterThanOrEqual(2)

      const article = await controller.getArticle(customerAuth, publishedArticleId)
      expect(article.id).toBe(publishedArticleId)
      expect(article.viewCount).toBeGreaterThanOrEqual(1)

      await expect(controller.getArticle(customerAuth, 'unknown-article-id')).rejects.toBeInstanceOf(
        NotFoundException,
      )
    })
  })

  // ─────────────────────────────────────────────────────────────
  // 4. Customer Support Agent Routing Inbox
  // ─────────────────────────────────────────────────────────────
  describe('Customer Support Agent Routing & Inbox', () => {
    const defaultBusinessId = '11111111-2222-3333-4444-555555555555'
    let ticketId = ''

    it('registers support agent by owner and allows owner or registered agent to list agents and followers', async () => {
      const res = await controller.registerAgent(ownerAuth, defaultBusinessId, agentAuth.userId)
      expect(res.success).toBe(true)

      const ownerAgents = await controller.listAgents(ownerAuth, defaultBusinessId)
      expect(ownerAgents).toContain(agentAuth.userId)

      // Registered agent can also read team agents, followers, and publish broadcasts
      const agentView = await controller.listAgents(agentAuth, defaultBusinessId)
      expect(agentView).toContain(agentAuth.userId)

      const agentFollowers = await controller.getFollowers(agentAuth, defaultBusinessId)
      expect(Array.isArray(agentFollowers)).toBe(true)

      const agentBroadcast = await controller.publishArticle(agentAuth, defaultBusinessId, {
        title: 'Pengumuman Pemeliharaan Terjadwal',
        content: 'Layanan dukungan aktif 24/7 selama pemeliharaan sistem.',
      })
      expect(agentBroadcast.businessId).toBe(defaultBusinessId)
    })

    it('forbids strangers, customers, and non-owner agents from registering or enumerating agents', async () => {
      // Stranger and customer cannot register agents (403 even with invalid body)
      await expect(
        controller.registerAgent(strangerAuth, defaultBusinessId, 'not-a-uuid'),
      ).rejects.toBeInstanceOf(ForbiddenException)

      await expect(
        controller.registerAgent(customerAuth, defaultBusinessId, strangerAuth.userId),
      ).rejects.toBeInstanceOf(ForbiddenException)

      // Registered agent cannot escalate privileges to register additional agents
      await expect(
        controller.registerAgent(agentAuth, defaultBusinessId, strangerAuth.userId),
      ).rejects.toBeInstanceOf(ForbiddenException)

      // Owner sending invalid agentUserId gets 400 BadRequestException
      await expect(
        controller.registerAgent(ownerAuth, defaultBusinessId, 'not-a-uuid'),
      ).rejects.toBeInstanceOf(BadRequestException)
      await expect(
        controller.registerAgent(ownerAuth, defaultBusinessId, ''),
      ).rejects.toBeInstanceOf(BadRequestException)

      // Unknown business ID returns 404
      await expect(
        controller.registerAgent(ownerAuth, 'unknown-business-id', agentAuth.userId),
      ).rejects.toBeInstanceOf(NotFoundException)

      // Unauthorized users cannot list agents (IDOR)
      await expect(controller.listAgents(customerAuth, defaultBusinessId)).rejects.toBeInstanceOf(
        ForbiddenException,
      )
      await expect(controller.listAgents(strangerAuth, defaultBusinessId)).rejects.toBeInstanceOf(
        ForbiddenException,
      )
      await expect(controller.listAgents(otherOwnerAuth, defaultBusinessId)).rejects.toBeInstanceOf(
        ForbiddenException,
      )
      await expect(controller.listAgents(ownerAuth, 'unknown-business-id')).rejects.toBeInstanceOf(
        NotFoundException,
      )
    })

    it('validates createSupportTicketSchema strictly and strips caller-supplied customerId', () => {
      expect(() => createSupportTicketSchema.parse({})).toThrow()
      expect(() =>
        createSupportTicketSchema.parse({
          businessId: 'invalid-uuid',
          subject: 'No',
          initialMessage: '',
        }),
      ).toThrow()

      const valid = createSupportTicketSchema.parse({
        businessId: defaultBusinessId,
        subject: 'Pertanyaan Transaksi QRIS',
        initialMessage: 'Halo, pembayaran QRIS saya terpotong tapi status masih pending.',
        priority: 'HIGH',
        customerId: strangerAuth.userId,
        userId: strangerAuth.userId,
      })
      expect(valid.priority).toBe('HIGH')
      expect('customerId' in valid).toBe(false)
      expect('userId' in valid).toBe(false)
    })

    it('creates support ticket with automated routing and bot greeting', async () => {
      const ticket = await controller.createTicket(customerAuth, {
        businessId: defaultBusinessId,
        subject: 'Kendala Verifikasi Top-Up Saldo',
        initialMessage: 'Saya melakukan transfer bank tapi saldo belum masuk.',
        priority: 'HIGH',
      })

      expect(ticket.id).toBeDefined()
      expect(ticket.businessId).toBe(defaultBusinessId)
      expect(ticket.customerId).toBe(customerAuth.userId)
      expect(ticket.priority).toBe('HIGH')
      expect(ticket.status).toBe('ASSIGNED')
      // Includes customer message + bot greeting message
      expect(ticket.messages.length).toBe(2)
      expect(ticket.messages[0]?.senderId).toBe(customerAuth.userId)
      expect(ticket.messages[0]?.senderType).toBe('CUSTOMER')
      expect(ticket.messages[1]?.senderType).toBe('BOT')

      ticketId = ticket.id
    })

    it('customer and support agent can list support tickets while strangers and other owners see nothing', async () => {
      const custTickets = await controller.listTickets(customerAuth, {})
      expect(custTickets.some((t) => t.id === ticketId)).toBe(true)

      const agentTickets = await controller.listTickets(agentAuth, {
        businessId: defaultBusinessId,
      })
      expect(agentTickets.some((t) => t.id === ticketId)).toBe(true)

      const ownerTickets = await controller.listTickets(ownerAuth, {
        businessId: defaultBusinessId,
      })
      expect(ownerTickets.some((t) => t.id === ticketId)).toBe(true)

      // Stranger querying the exact businessId or assignedAgentId must receive zero tickets
      const strangerByBiz = await controller.listTickets(strangerAuth, {
        businessId: defaultBusinessId,
      })
      expect(strangerByBiz).toEqual([])

      const strangerByAgent = await controller.listTickets(strangerAuth, {
        assignedAgentId: ownerAuth.userId,
      })
      expect(strangerByAgent).toEqual([])

      // Owner of a different business must not see defaultBusinessId's tickets
      const otherOwnerTickets = await controller.listTickets(otherOwnerAuth, {
        businessId: defaultBusinessId,
      })
      expect(otherOwnerTickets).toEqual([])
    })

    it('forbids senderType spoofing in ticket messages while allowing legitimate agent & customer exchange', async () => {
      // Customer must NOT be able to spoof AGENT or BOT messages (or flip status to IN_PROGRESS)
      await expect(
        controller.sendMessage(customerAuth, ticketId, {
          content: 'Fake agent approval',
          senderType: 'AGENT',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException)

      await expect(
        controller.sendMessage(customerAuth, ticketId, {
          content: 'Fake bot message',
          senderType: 'BOT',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException)

      // Status must remain ASSIGNED after failed customer spoof
      const beforeAgentReply = await controller.getTicket(customerAuth, ticketId)
      expect(beforeAgentReply.status).toBe('ASSIGNED')

      // Agent must NOT be able to spoof CUSTOMER messages on a customer's ticket
      await expect(
        controller.sendMessage(agentAuth, ticketId, {
          content: 'Fake customer message',
          senderType: 'CUSTOMER',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException)

      // Stranger and other business owner cannot post to ticket at all
      await expect(
        controller.sendMessage(strangerAuth, ticketId, {
          content: 'Intruder message',
          senderType: 'CUSTOMER',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException)

      await expect(
        controller.sendMessage(otherOwnerAuth, ticketId, {
          content: 'Cross-business staff message',
          senderType: 'AGENT',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException)

      // Valid agent reply
      const agentMsg = await controller.sendMessage(agentAuth, ticketId, {
        content: 'Halo, terima kasih telah menghubungi kami. Boleh sertakan bukti transfer atau reference ID?',
        senderType: 'AGENT',
      })
      expect(agentMsg.id).toBeDefined()
      expect(agentMsg.senderId).toBe(agentAuth.userId)
      expect(agentMsg.senderType).toBe('AGENT')

      // Valid customer response
      const custMsg = await controller.sendMessage(customerAuth, ticketId, {
        content: 'Ini nomor referensinya: PAY-1726543200-ABCDEF12.',
        senderType: 'CUSTOMER',
      })
      expect(custMsg.id).toBeDefined()
      expect(custMsg.senderId).toBe(customerAuth.userId)
      expect(custMsg.senderType).toBe('CUSTOMER')

      const thread = await controller.getTicket(customerAuth, ticketId)
      expect(thread.messages.length).toBe(4)
      expect(thread.status).toBe('IN_PROGRESS')
    })

    it('reassigns support ticket only by owner/agent to a registered staff member', async () => {
      // Customer cannot assign their own ticket
      await expect(
        controller.assignAgent(customerAuth, ticketId, { agentId: agentAuth.userId }),
      ).rejects.toBeInstanceOf(ForbiddenException)

      // Stranger and other business owner cannot assign ticket
      await expect(
        controller.assignAgent(strangerAuth, ticketId, { agentId: agentAuth.userId }),
      ).rejects.toBeInstanceOf(ForbiddenException)
      await expect(
        controller.assignAgent(otherOwnerAuth, ticketId, { agentId: otherOwnerAuth.userId }),
      ).rejects.toBeInstanceOf(ForbiddenException)

      // Owner cannot assign ticket to an unregistered stranger
      await expect(
        controller.assignAgent(ownerAuth, ticketId, { agentId: strangerAuth.userId }),
      ).rejects.toBeInstanceOf(BadRequestException)

      // Valid reassignment by owner to registered agent
      const reassigned = await controller.assignAgent(ownerAuth, ticketId, {
        agentId: agentAuth.userId,
      })
      expect(reassigned.assignedAgentId).toBe(agentAuth.userId)
      expect(reassigned.status).toBe('ASSIGNED')
    })

    it('updates ticket status only by owner/agent and refuses customer, stranger, and other owners', async () => {
      await expect(
        controller.updateTicketStatus(customerAuth, ticketId, { status: 'CLOSED' }),
      ).rejects.toBeInstanceOf(ForbiddenException)

      await expect(
        controller.updateTicketStatus(strangerAuth, ticketId, { status: 'CLOSED' }),
      ).rejects.toBeInstanceOf(ForbiddenException)

      await expect(
        controller.updateTicketStatus(otherOwnerAuth, ticketId, { status: 'RESOLVED' }),
      ).rejects.toBeInstanceOf(ForbiddenException)

      const resolved = await controller.updateTicketStatus(agentAuth, ticketId, {
        status: 'RESOLVED',
        resolutionNotes: 'Saldo telah berhasil dikreditkan ke dompet pengguna.',
      })

      expect(resolved.status).toBe('RESOLVED')
      expect(resolved.resolutionNotes).toBe('Saldo telah berhasil dikreditkan ke dompet pengguna.')
    })

    it('forbids unrelated third party and cross-business owner from viewing private support ticket thread', async () => {
      await expect(controller.getTicket(strangerAuth, ticketId)).rejects.toThrow(
        'Not authorized to access this support ticket',
      )
      await expect(controller.getTicket(otherOwnerAuth, ticketId)).rejects.toBeInstanceOf(
        ForbiddenException,
      )
      await expect(controller.getTicket(ownerAuth, 'unknown-ticket-id')).rejects.toBeInstanceOf(
        NotFoundException,
      )
    })
  })
})
