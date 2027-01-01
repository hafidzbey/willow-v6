import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { ConversationsService } from '../src/conversations/conversations.service'
import { MessagesService } from '../src/conversations/messages.service'
import { OutboxService } from '../src/outbox/outbox.service'
import { OutboxPublisher } from '../src/outbox/outbox.publisher'
import { AuthzService } from '../src/authz/authz.service'
import { MemoryConsistencyService } from '../src/ai/memory-consistency.service'
import { InProcessBroker, channels } from '../src/realtime/broker'
import type { PrismaService } from '../src/prisma/prisma.service'
import type { EventEnvelope } from '@willow/types'
import {
  unlimitedRateLimit,
  createTenant,
  createUser,
  prisma,
  resetDatabase,
  type TenantFixture,
} from './fixtures'

/**
 * §6.2 acceptance criteria, verbatim:
 *
 *   - sending the same client message twice never creates two server messages;
 *   - reconnect retrieves missing events in correct order without full-history reload;
 *   - a removed member cannot fetch new messages or media.
 *
 * Plus ADR-0003's own guarantee: an event committed to the outbox is published even if the
 * process dies before broadcasting it.
 */
describe('messaging (ADR-0003)', () => {
  const db = prisma as unknown as PrismaService
  const outbox = new OutboxService()
  const authz = new AuthzService(db)
  const messages = new MessagesService(db, outbox, authz, new MemoryConsistencyService(db), unlimitedRateLimit)
  const conversations = new ConversationsService(db, outbox, authz)

  let tenant: TenantFixture

  const actor = (userId: string) => ({ userId, sessionId: 'test-session' })

  beforeAll(async () => {
    await resetDatabase()
  })

  beforeEach(async () => {
    await resetDatabase()
    tenant = await createTenant('Starfindo')
  })

  afterAll(async () => {
    await resetDatabase()
    await prisma.$disconnect()
  })

  describe('idempotency', () => {
    it('the same client message sent twice yields one server message', async () => {
      const clientMessageId = randomUUID()

      const first = await messages.send(actor(tenant.ownerId), {
        conversationId: tenant.conversationId,
        clientMessageId,
        body: 'Sampel harus dikirim sebelum 1 Oktober.',
      })

      const retry = await messages.send(actor(tenant.ownerId), {
        conversationId: tenant.conversationId,
        clientMessageId,
        body: 'Sampel harus dikirim sebelum 1 Oktober.',
      })

      expect(first.deduplicated).toBe(false)
      expect(retry.deduplicated).toBe(true)
      expect(retry.message.id).toBe(first.message.id)
      expect(retry.message.seq).toBe(first.message.seq)

      const count = await prisma.message.count({ where: { conversationId: tenant.conversationId } })
      expect(count).toBe(1)
    })

    it('a retry consumes no sequence number and leaves no gap', async () => {
      const id = randomUUID()
      await messages.send(actor(tenant.ownerId), { conversationId: tenant.conversationId, clientMessageId: id, body: 'satu' })
      await messages.send(actor(tenant.ownerId), { conversationId: tenant.conversationId, clientMessageId: id, body: 'satu' })

      const next = await messages.send(actor(tenant.ownerId), {
        conversationId: tenant.conversationId,
        clientMessageId: randomUUID(),
        body: 'dua',
      })

      // Sequence 2, not 3: the retry never reached the counter.
      expect(next.message.seq).toBe(2)
      expect(await prisma.message.count({ where: { conversationId: tenant.conversationId } })).toBe(2)

      const conversation = await prisma.conversation.findUnique({
        where: { id: tenant.conversationId },
        select: { lastSeq: true },
      })
      expect(conversation?.lastSeq).toBe(2)
    })

    it('a fully synced client is never told it is behind', async () => {
      // The failure this guards against: lastSeq running ahead of real content makes a caught-up
      // client re-sync forever.
      const id = randomUUID()
      await messages.send(actor(tenant.ownerId), { conversationId: tenant.conversationId, clientMessageId: id, body: 'satu' })
      await messages.send(actor(tenant.ownerId), { conversationId: tenant.conversationId, clientMessageId: id, body: 'satu' })

      const page = await conversations.events(actor(tenant.memberId), tenant.conversationId, 1)
      expect(page.entries).toHaveLength(0)
      expect(page.hasMore).toBe(false)
    })

    it('different client ids produce different messages', async () => {
      await messages.send(actor(tenant.ownerId), { conversationId: tenant.conversationId, clientMessageId: randomUUID(), body: 'a' })
      await messages.send(actor(tenant.ownerId), { conversationId: tenant.conversationId, clientMessageId: randomUUID(), body: 'b' })

      expect(await prisma.message.count({ where: { conversationId: tenant.conversationId } })).toBe(2)
    })
  })

  describe('ordering', () => {
    it('assigns strictly increasing sequences under concurrent sends', async () => {
      // Ten sends issued at once. The row lock taken by the sequence allocation is what stops
      // two of them reading the same value.
      const results = await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          messages.send(actor(tenant.ownerId), {
            conversationId: tenant.conversationId,
            clientMessageId: randomUUID(),
            body: `pesan ${i}`,
          }),
        ),
      )

      const sequences = results.map((r) => r.message.seq).sort((a, b) => a - b)
      expect(new Set(sequences).size).toBe(10)
      expect(sequences).toEqual([...Array(10)].map((_, i) => i + 1))
    })

    it('records the conversation last_seq alongside the messages', async () => {
      await messages.send(actor(tenant.ownerId), { conversationId: tenant.conversationId, clientMessageId: randomUUID(), body: 'x' })

      const conversation = await prisma.conversation.findUnique({
        where: { id: tenant.conversationId },
        select: { lastSeq: true },
      })
      expect(conversation?.lastSeq).toBe(1)
    })
  })

  describe('cursor sync', () => {
    it('replays only the gap, in order, without a full reload', async () => {
      for (let i = 1; i <= 6; i += 1) {
        await messages.send(actor(tenant.ownerId), {
          conversationId: tenant.conversationId,
          clientMessageId: randomUUID(),
          body: `pesan ${i}`,
        })
      }

      // A client that already holds up to seq 3 reconnects.
      const page = await conversations.events(actor(tenant.memberId), tenant.conversationId, 3)

      expect(page.entries.map((e) => e.seq)).toEqual([4, 5, 6])
      expect(page.latestSeq).toBe(6)
      expect(page.hasMore).toBe(false)
    })

    it('returns nothing when the client is already current', async () => {
      await messages.send(actor(tenant.ownerId), { conversationId: tenant.conversationId, clientMessageId: randomUUID(), body: 'x' })

      const page = await conversations.events(actor(tenant.memberId), tenant.conversationId, 1)
      expect(page.entries).toHaveLength(0)
      expect(page.hasMore).toBe(false)
    })

    it('interleaves membership events with messages on the same sequence', async () => {
      await messages.send(actor(tenant.ownerId), { conversationId: tenant.conversationId, clientMessageId: randomUUID(), body: 'sebelum' })
      await conversations.removeMember(actor(tenant.ownerId), tenant.conversationId, tenant.memberId)
      await messages.send(actor(tenant.ownerId), { conversationId: tenant.conversationId, clientMessageId: randomUUID(), body: 'sesudah' })

      const page = await conversations.events(actor(tenant.ownerId), tenant.conversationId, 0)
      const kinds = page.entries.map((e) => e.kind)

      expect(kinds).toEqual(['message', 'event', 'message'])
    })

    /**
     * A guest replays from where history was granted and no further back. The guest row and the
     * room membership are written here because no route creates either (issue #56) — a guest is not
     * a `WorkspaceMember`, and the room route adds members by workspace membership.
     */
    const guestInRoom = async (historyFromSeq: number | null) => {
      const guestId = await createUser('Buyer')
      await prisma.guest.create({
        data: {
          organizationId: tenant.organizationId,
          workspaceId: tenant.workspaceId,
          userId: guestId,
          invitedById: tenant.ownerId,
          historyFromSeq,
        },
      })
      await prisma.conversationMember.create({
        data: { conversationId: tenant.conversationId, userId: guestId },
      })
      return guestId
    }

    it('a guest with no granted start replays only the newest sequence', async () => {
      for (let i = 1; i <= 3; i += 1) {
        await messages.send(actor(tenant.ownerId), {
          conversationId: tenant.conversationId,
          clientMessageId: randomUUID(),
          body: `pesan ${i}`,
        })
      }
      const guestId = await guestInRoom(null)

      const guestPage = await conversations.events(actor(guestId), tenant.conversationId, 0)
      const memberPage = await conversations.events(actor(tenant.memberId), tenant.conversationId, 0)

      // No grant means no pre-join history at all, which for a sync that has to return *something*
      // leaves the newest sequence — anything earlier is what the guest did not see.
      expect(guestPage.entries.map((e) => e.seq)).toEqual([3])
      // Same room, same cursor: the difference is the guest row and not an empty conversation.
      expect(memberPage.entries.map((e) => e.seq)).toEqual([1, 2, 3])
    })

    it('a guest granted a start replays from there, and the cursor cannot move the floor back', async () => {
      for (let i = 1; i <= 4; i += 1) {
        await messages.send(actor(tenant.ownerId), {
          conversationId: tenant.conversationId,
          clientMessageId: randomUUID(),
          body: `pesan ${i}`,
        })
      }
      const guestId = await guestInRoom(3)

      // Asking from the beginning is the strongest thing a guest can ask for, and the floor still
      // holds: the cursor raises the floor, never lowers it.
      const page = await conversations.events(actor(guestId), tenant.conversationId, 0)
      expect(page.entries.map((e) => e.seq)).toEqual([3, 4])
    })
  })

  describe('receipts', () => {
    it('advances forward', async () => {
      await messages.send(actor(tenant.ownerId), { conversationId: tenant.conversationId, clientMessageId: randomUUID(), body: 'x' })

      const result = await conversations.advanceReceipt(actor(tenant.memberId), tenant.conversationId, 1, 'READ')
      expect(result.advanced).toBe(true)
      expect(result.lastReadSeq).toBe(1)
    })

    it('never moves backwards when a late event arrives out of order', async () => {
      for (let i = 0; i < 3; i += 1) {
        await messages.send(actor(tenant.ownerId), { conversationId: tenant.conversationId, clientMessageId: randomUUID(), body: `p${i}` })
      }

      await conversations.advanceReceipt(actor(tenant.memberId), tenant.conversationId, 3, 'READ')
      const late = await conversations.advanceReceipt(actor(tenant.memberId), tenant.conversationId, 1, 'DELIVERED')

      expect(late.advanced).toBe(false)
      expect(late.lastReadSeq).toBe(3)
    })
  })

  describe('removal revokes access', () => {
    it('a removed member cannot fetch new messages', async () => {
      await conversations.removeMember(actor(tenant.ownerId), tenant.conversationId, tenant.memberId)

      await expect(
        conversations.events(actor(tenant.memberId), tenant.conversationId, 0),
      ).rejects.toMatchObject({ response: { error: 'NOT_FOUND' } })
    })

    it('a removed member cannot send', async () => {
      await conversations.removeMember(actor(tenant.ownerId), tenant.conversationId, tenant.memberId)

      await expect(
        messages.send(actor(tenant.memberId), {
          conversationId: tenant.conversationId,
          clientMessageId: randomUUID(),
          body: 'masih boleh?',
        }),
      ).rejects.toMatchObject({ response: { error: 'NOT_FOUND' } })
    })

    it('queues a revocation event so an open socket is dropped', async () => {
      await conversations.removeMember(actor(tenant.ownerId), tenant.conversationId, tenant.memberId)

      const event = await prisma.transactionalOutbox.findFirst({
        where: { eventType: 'conversation.member_removed', conversationId: tenant.conversationId },
      })

      expect(event).not.toBeNull()
      expect((event?.payload as { userId: string }).userId).toBe(tenant.memberId)
    })
  })

  describe('transactional outbox', () => {
    it('writes the event in the same transaction as the message', async () => {
      const result = await messages.send(actor(tenant.ownerId), {
        conversationId: tenant.conversationId,
        clientMessageId: randomUUID(),
        body: 'halo',
      })

      const event = await prisma.transactionalOutbox.findFirst({
        where: { eventType: 'message.created', conversationSeq: result.message.seq },
      })

      expect(event).not.toBeNull()
      expect(event?.status).toBe('PENDING')
    })

    it('publishes pending events and marks them published', async () => {
      const broker = new InProcessBroker()
      const received: EventEnvelope[] = []
      await broker.subscribe(channels.conversation(tenant.conversationId), (e) => received.push(e))

      await messages.send(actor(tenant.ownerId), { conversationId: tenant.conversationId, clientMessageId: randomUUID(), body: 'satu' })
      await messages.send(actor(tenant.ownerId), { conversationId: tenant.conversationId, clientMessageId: randomUUID(), body: 'dua' })

      const publisher = new OutboxPublisher(db, broker)
      const published = await publisher.tick()

      expect(published).toBe(2)
      expect(received.map((e) => e.type)).toEqual(['message.created', 'message.created'])
      expect(received.map((e) => e.conversationSeq)).toEqual([1, 2])
      expect(await prisma.transactionalOutbox.count({ where: { status: 'PENDING' } })).toBe(0)
    })

    it('survives a crash between commit and broadcast', async () => {
      // The message commits, but the process dies before the publisher runs. On recovery the
      // event is still in the outbox and is published — this is the whole reason it exists.
      await messages.send(actor(tenant.ownerId), { conversationId: tenant.conversationId, clientMessageId: randomUUID(), body: 'penting' })

      expect(await prisma.transactionalOutbox.count({ where: { status: 'PENDING' } })).toBe(1)

      const broker = new InProcessBroker()
      const received: EventEnvelope[] = []
      await broker.subscribe(channels.conversation(tenant.conversationId), (e) => received.push(e))

      const publisher = new OutboxPublisher(db, broker)
      await publisher.tick()

      expect(received).toHaveLength(1)
    })

    it('retries with backoff when the broker fails, and does not lose the event', async () => {
      await messages.send(actor(tenant.ownerId), { conversationId: tenant.conversationId, clientMessageId: randomUUID(), body: 'x' })

      const failing = new InProcessBroker()
      failing.publish = async () => {
        throw new Error('broker unreachable')
      }

      const publisher = new OutboxPublisher(db, failing)
      const published = await publisher.tick()

      expect(published).toBe(0)

      const row = await prisma.transactionalOutbox.findFirst()
      expect(row?.status).toBe('PENDING')
      expect(row?.attempts).toBe(1)
      expect(row?.lastError).toMatch(/broker unreachable/)
      expect(row?.availableAt.getTime()).toBeGreaterThan(Date.now())
    })

    it('carries an eventId so a client can discard an at-least-once replay', async () => {
      const broker = new InProcessBroker()
      const received: EventEnvelope[] = []
      await broker.subscribe(channels.conversation(tenant.conversationId), (e) => received.push(e))

      await messages.send(actor(tenant.ownerId), { conversationId: tenant.conversationId, clientMessageId: randomUUID(), body: 'x' })
      await new OutboxPublisher(db, broker).tick()

      expect(received[0]?.eventId).toMatch(/^[0-9a-f-]{36}$/)
      expect(received[0]?.schemaVersion).toBe(1)
    })
  })

  describe('cross-tenant isolation still holds', () => {
    it('a member of another organization cannot send into this conversation', async () => {
      const other = await createTenant('ASKI')

      await expect(
        messages.send(actor(other.ownerId), {
          conversationId: tenant.conversationId,
          clientMessageId: randomUUID(),
          body: 'menyusup',
        }),
      ).rejects.toMatchObject({ response: { error: 'NOT_FOUND' } })
    })
  })

  /**
   * Editing and deleting were implemented, guarded and audited, and untested — because nothing
   * could reach them: the only message routes were `GET`/`POST /conversations/:id/messages`.
   * `MessagesController` adds the two routes, and these are the rules behind them.
   */
  describe('editing and deleting', () => {
    const send = async (userId: string, body: string) =>
      (
        await messages.send(actor(userId), {
          conversationId: tenant.conversationId,
          clientMessageId: randomUUID(),
          body,
        })
      ).message

    it("the author's edit replaces the body and keeps the previous one", async () => {
      const sent = await send(tenant.ownerId, 'Sampel dikirim tanggal 1.')
      const edited = await messages.edit(actor(tenant.ownerId), sent.id, 'Sampel dikirim tanggal 3.')

      expect(edited.body).toBe('Sampel dikirim tanggal 3.')
      expect(edited.editedAt).not.toBeNull()

      const history = await prisma.messageEdit.findMany({ where: { messageId: sent.id } })
      expect(history).toHaveLength(1)
      expect(history[0]?.previousBody).toBe('Sampel dikirim tanggal 1.')

      const event = await prisma.transactionalOutbox.findFirst({
        where: { eventType: 'message.updated', conversationSeq: sent.seq },
      })
      expect(event).not.toBeNull()
    })

    it("editing someone else's message is refused, and changes nothing", async () => {
      const sent = await send(tenant.memberId, 'Milik member.')

      await expect(
        messages.edit(actor(tenant.ownerId), sent.id, 'Ditulis ulang oleh orang lain.'),
      ).rejects.toMatchObject({ response: { error: 'FORBIDDEN' } })

      const unchanged = await prisma.message.findUnique({ where: { id: sent.id } })
      expect(unchanged?.body).toBe('Milik member.')
      expect(unchanged?.editedAt).toBeNull()
    })

    it('refuses an edit that is only whitespace', async () => {
      const sent = await send(tenant.ownerId, 'isi')

      await expect(messages.edit(actor(tenant.ownerId), sent.id, '   ')).rejects.toMatchObject({
        response: { error: 'EMPTY_MESSAGE' },
      })
    })

    it('the author deletes their own message: the content goes, the audit stays', async () => {
      const sent = await send(tenant.ownerId, 'Sampel ini salah.')
      await messages.deleteForEveryone(actor(tenant.ownerId), sent.id)

      const deleted = await prisma.message.findUnique({ where: { id: sent.id } })
      expect(deleted?.body).toBeNull()
      expect(deleted?.deletedAt).not.toBeNull()

      const tombstone = await prisma.messageTombstone.findUnique({ where: { messageId: sent.id } })
      expect(tombstone?.deletedById).toBe(tenant.ownerId)

      const event = await prisma.transactionalOutbox.findFirst({
        where: { eventType: 'message.deleted', conversationSeq: sent.seq },
      })
      expect(event).not.toBeNull()
    })

    it("a member cannot delete someone else's message", async () => {
      const sent = await send(tenant.ownerId, 'Milik owner.')

      await expect(
        messages.deleteForEveryone(actor(tenant.memberId), sent.id),
      ).rejects.toMatchObject({ response: { error: 'FORBIDDEN' } })

      const untouched = await prisma.message.findUnique({ where: { id: sent.id } })
      expect(untouched?.deletedAt).toBeNull()
    })

    it('a deleted message can be neither edited nor deleted again', async () => {
      const sent = await send(tenant.ownerId, 'sekali saja')
      await messages.deleteForEveryone(actor(tenant.ownerId), sent.id)

      await expect(messages.edit(actor(tenant.ownerId), sent.id, 'lagi')).rejects.toMatchObject({
        response: { error: 'NOT_FOUND' },
      })
      await expect(
        messages.deleteForEveryone(actor(tenant.ownerId), sent.id),
      ).rejects.toMatchObject({ response: { error: 'NOT_FOUND' } })
    })
  })
})
