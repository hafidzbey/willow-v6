import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { AuthzService } from '../src/authz/authz.service'
import { ContactsService } from '../src/contacts/contacts.service'
import { ConversationsService } from '../src/conversations/conversations.service'
import { MessagesService } from '../src/conversations/messages.service'
import { GroupsService } from '../src/groups/groups.service'
import { MemoryConsistencyService } from '../src/ai/memory-consistency.service'
import { OutboxService } from '../src/outbox/outbox.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import { unlimitedRateLimit, createUser, prisma, resetDatabase } from './fixtures'

/**
 * A block reaches the direct chat the two people already share (#37, `I-09`).
 *
 * Before this, `BlockedUser` was consulted when opening a direct chat, adding someone to a group and
 * reading a profile — and not when sending, which is the one path that carries messages. A person
 * who blocked somebody kept receiving them.
 *
 * Blocking is one-directional: the blocked person cannot write to the blocker, and the blocker can
 * still write, because the block is a decision about what reaches *them*.
 *
 * Groups are deliberately out of scope. Whether a block reaches into a group both people are already
 * in is #38, a founder decision; the last case pins today's answer so that decision changes it on
 * purpose rather than by accident.
 */
describe('a block stops sending into an existing direct chat (#37)', () => {
  const db = prisma as unknown as PrismaService
  const outbox = new OutboxService()
  const authz = new AuthzService(db)
  const messages = new MessagesService(db, outbox, authz, new MemoryConsistencyService(db), unlimitedRateLimit)
  const conversations = new ConversationsService(db, outbox, authz)
  const contacts = new ContactsService(db, unlimitedRateLimit)
  const groups = new GroupsService(db, outbox, authz)

  const actor = (userId: string) => ({ userId, sessionId: 'test-session' })

  let ana: string
  let budi: string
  let roomId: string

  const send = (from: string, conversationId = roomId) =>
    messages.send(actor(from), { conversationId, clientMessageId: randomUUID(), body: 'halo' })

  beforeEach(async () => {
    await resetDatabase()
    ana = await createUser('Ana')
    budi = await createUser('Budi')
    const room = await conversations.create(actor(ana), {
      scope: 'PERSONAL',
      privacyMode: 'PRIVATE_ROOM',
      memberIds: [budi],
    })
    roomId = room.id
  })

  afterAll(async () => {
    await resetDatabase()
    await prisma.$disconnect()
  })

  it('refuses the blocked person, and stores nothing', async () => {
    await send(ana)
    await contacts.block(budi, ana)

    await expect(send(ana)).rejects.toMatchObject({ code: 'NOT_FOUND' })

    // No row means no outbox event either: both are written in the same transaction, so the
    // realtime stream has nothing to deliver.
    expect(await prisma.message.count({ where: { conversationId: roomId } })).toBe(1)
  })

  it('answers the same way as a person who is not there, so the block is not disclosed', async () => {
    await contacts.block(budi, ana)

    const refusal = await send(ana).catch((error: unknown) => error)
    expect(refusal).toMatchObject({ code: 'NOT_FOUND', message: 'That person isn’t here anymore.' })
  })

  it('still lets the person who blocked write, because a block is one-directional', async () => {
    await contacts.block(budi, ana)

    const sent = await send(budi)
    expect(sent.deduplicated).toBe(false)
  })

  it('lets the blocked person write again once the block is lifted', async () => {
    await contacts.block(budi, ana)
    await expect(send(ana)).rejects.toMatchObject({ code: 'NOT_FOUND' })

    await contacts.unblock(budi, ana)
    const sent = await send(ana)
    expect(sent.deduplicated).toBe(false)
  })

  it('stops the blocked person editing what they already sent', async () => {
    const before = await send(ana)
    await contacts.block(budi, ana)

    await expect(messages.edit(actor(ana), before.message.id, 'diubah')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    const stored = await prisma.message.findUniqueOrThrow({ where: { id: before.message.id } })
    expect(stored.body).toBe('halo')
  })

  it('does not reach into a group both people are in — that is #38, and undecided', async () => {
    const cita = await createUser('Cita')
    const group = await groups.create(actor(ana), { name: 'Bertiga', memberIds: [budi, cita] })
    await contacts.block(budi, ana)

    const sent = await send(ana, group.conversationId)
    expect(sent.deduplicated).toBe(false)
  })
})
