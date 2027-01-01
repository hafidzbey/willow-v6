import { randomUUID } from 'node:crypto'
import { describe, it, expect, beforeAll } from 'vitest'
import { MessagesService } from '../src/conversations/messages.service'
import { OutboxService } from '../src/outbox/outbox.service'
import { AuthzService } from '../src/authz/authz.service'
import { MemoryConsistencyService } from '../src/ai/memory-consistency.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import { unlimitedRateLimit, createTenant, prisma, resetDatabase } from './fixtures'

describe('Message Reactions API', () => {
  const db = prisma as unknown as PrismaService
  const outbox = new OutboxService()
  const authz = new AuthzService(db)
  const messages = new MessagesService(db, outbox, authz, new MemoryConsistencyService(db), unlimitedRateLimit)

  let convId = ''
  let ownerId = ''
  let memberId = ''
  let messageId = ''

  beforeAll(async () => {
    await resetDatabase()
    const tenant = await createTenant('ReactionTenant')
    convId = tenant.conversationId
    ownerId = tenant.ownerId
    memberId = tenant.memberId

    const sendRes = await messages.send(
      { userId: ownerId, sessionId: 's-1' },
      {
        conversationId: convId,
        clientMessageId: randomUUID(),
        body: 'Pesan untuk uji reaksi',
      },
    )
    messageId = sendRes.message.id
  })

  it('adds an emoji reaction from a conversation member', async () => {
    const actor = { userId: memberId, sessionId: 's-2', installationId: 'install-s-2' }
    const result = await messages.addReaction(actor, convId, messageId, '👍')
    expect(result.added).toBe(true)

    const count = await db.messageReaction.count({
      where: { messageId, userId: memberId, emoji: '👍' },
    })
    expect(count).toBe(1)
  })

  it('toggles reaction off when the same emoji is sent again', async () => {
    const actor = { userId: memberId, sessionId: 's-2', installationId: 'install-s-2' }
    const result = await messages.addReaction(actor, convId, messageId, '👍')
    expect(result.added).toBe(false)

    const count = await db.messageReaction.count({
      where: { messageId, userId: memberId, emoji: '👍' },
    })
    expect(count).toBe(0)
  })

  it('explicitly removes reaction via removeReaction', async () => {
    const actor = { userId: ownerId, sessionId: 's-1' }
    await messages.addReaction(actor, convId, messageId, '❤️')

    await messages.removeReaction(actor, convId, messageId, '❤️')
    const count = await db.messageReaction.count({
      where: { messageId, userId: ownerId, emoji: '❤️' },
    })
    expect(count).toBe(0)
  })
})
