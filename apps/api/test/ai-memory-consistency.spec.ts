import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { CatchUpService } from '../src/ai/catch-up.service'
import { ConsentService } from '../src/ai/consent.service'
import { KillSwitchService } from '../src/ai/kill-switch.service'
import { MemoryConsistencyService } from '../src/ai/memory-consistency.service'
import { MessagesService } from '../src/conversations/messages.service'
import { ConversationsService } from '../src/conversations/conversations.service'
import { OutboxService } from '../src/outbox/outbox.service'
import { AuthzService } from '../src/authz/authz.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import { unlimitedRateLimit, createTenant, createUser, prisma, resetDatabase, type TenantFixture } from './fixtures'

const db = prisma as unknown as PrismaService
const authz = new AuthzService(db)
const memory = new MemoryConsistencyService(db)
const killSwitch = new KillSwitchService(db, authz)
const consent = new ConsentService(db, authz, memory)
const outbox = new OutboxService()
const messages = new MessagesService(db, outbox, authz, memory, unlimitedRateLimit)
const conversations = new ConversationsService(db, outbox, authz)
const catchUp = new CatchUpService(db, authz, killSwitch, unlimitedRateLimit)

const actor = (userId: string) => ({ userId, sessionId: 'test-session' })

const DECISION = 'Total USD 14.200 masih di dalam anggaran. Saya setujui booth 9m² di hall utama.'
const TASK = 'Sampel harus sudah di Panama paling lambat 10 Oktober.'
const RISK = 'Ada permintaan diskon 8%. Margin turun dari 18% ke 11%.'

async function send(tenant: TenantFixture, userId: string, body: string) {
  return messages.send(actor(userId), {
    conversationId: tenant.conversationId,
    clientMessageId: randomUUID(),
    body,
  })
}

let tenant: TenantFixture

beforeEach(async () => {
  await resetDatabase()
  tenant = await createTenant('ASKI')
  await consent.grant(actor(tenant.ownerId), tenant.conversationId)
})

afterAll(async () => {
  await resetDatabase()
  await prisma.$disconnect()
})

/**
 * Remediation item 3 — the full semantics of "exclude from AI".
 *
 * A flag that only affects future context is not an exclusion; it is a preference. These
 * assertions are what make it retroactive.
 */
describe('exclude from AI memory — full semantics', () => {
  it('an excluded message never reaches the provider context', async () => {
    const secret = await send(tenant, tenant.ownerId, DECISION)
    await send(tenant, tenant.ownerId, TASK)

    await consent.setMessageExclusion(actor(tenant.ownerId), secret.message.id, true)

    const result = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)
    const text = JSON.stringify(result.summary)

    expect(text).not.toContain('booth 9m²')
    expect(text).toContain('Panama')
  })

  it('does not appear in structured memory', async () => {
    const secret = await send(tenant, tenant.ownerId, DECISION)
    await consent.setMessageExclusion(actor(tenant.ownerId), secret.message.id, true)
    await send(tenant, tenant.ownerId, TASK)

    const result = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)

    for (const section of Object.values(result.summary)) {
      for (const claim of section) {
        expect(claim.sourceMessageIds).not.toContain(secret.message.id)
      }
    }
  })

  it('never becomes an artifact source', async () => {
    const secret = await send(tenant, tenant.ownerId, DECISION)
    await consent.setMessageExclusion(actor(tenant.ownerId), secret.message.id, true)
    await send(tenant, tenant.ownerId, TASK)
    await catchUp.run(actor(tenant.ownerId), tenant.conversationId)

    const sources = await prisma.aiArtifactSource.findMany({
      where: { messageId: secret.message.id },
    })
    expect(sources).toHaveLength(0)
  })

  it('does not reappear in the next catch-up', async () => {
    const secret = await send(tenant, tenant.ownerId, DECISION)
    await consent.setMessageExclusion(actor(tenant.ownerId), secret.message.id, true)

    await send(tenant, tenant.ownerId, TASK)
    await catchUp.run(actor(tenant.ownerId), tenant.conversationId)

    await send(tenant, tenant.ownerId, RISK)
    const second = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)

    expect(JSON.stringify(second.summary)).not.toContain('booth 9m²')
  })

  it('invalidates memory that already drew on the message, and rewinds the cursor', async () => {
    // This is the assertion that makes exclusion retroactive rather than forward-only.
    const secret = await send(tenant, tenant.ownerId, DECISION)
    const first = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)

    expect(first.citations.some((c) => c.messageId === secret.message.id)).toBe(true)

    const cursorBefore = await prisma.memoryProcessorCursor.findUnique({
      where: { conversationId: tenant.conversationId },
    })
    expect(cursorBefore?.processedToSeq).toBe(1)

    await consent.setMessageExclusion(actor(tenant.ownerId), secret.message.id, true)

    const artifact = await prisma.aiArtifact.findUnique({ where: { id: first.artifactId } })
    expect(artifact?.invalidatedAt).not.toBeNull()
    expect(artifact?.invalidationReason).toBe('message_excluded')

    const cursorAfter = await prisma.memoryProcessorCursor.findUnique({
      where: { conversationId: tenant.conversationId },
    })
    expect(cursorAfter?.processedToSeq).toBe(0)
  })

  it('cannot be opened through a source chip on the current artifact', async () => {
    const secret = await send(tenant, tenant.ownerId, DECISION)
    await catchUp.run(actor(tenant.ownerId), tenant.conversationId)
    await consent.setMessageExclusion(actor(tenant.ownerId), secret.message.id, true)

    // The artifact that cited it is invalidated, so there is no current artifact serving it.
    const current = await memory.currentArtifact(tenant.conversationId)
    expect(current).toBeNull()

    await send(tenant, tenant.ownerId, TASK)
    await catchUp.run(actor(tenant.ownerId), tenant.conversationId)

    const rebuilt = await memory.currentArtifact(tenant.conversationId)
    expect(rebuilt?.citations.map((c) => c.messageId)).not.toContain(secret.message.id)
  })
})

/**
 * Who may exclude, and how a conflict resolves.
 * The reasoning is documented on `ConsentService.setMessageExclusion`.
 */
describe('exclusion authority', () => {
  it('the author may exclude their own message', async () => {
    const mine = await send(tenant, tenant.memberId, DECISION)
    const result = await consent.setMessageExclusion(actor(tenant.memberId), mine.message.id, true)
    expect(result.excludedByRole).toBe('AUTHOR')
  })

  it('a workspace administrator may exclude anyone’s message', async () => {
    const theirs = await send(tenant, tenant.memberId, DECISION)
    const result = await consent.setMessageExclusion(actor(tenant.ownerId), theirs.message.id, true)
    expect(result.excludedByRole).toBe('ADMIN')
  })

  it('an unrelated member may exclude nothing', async () => {
    const outsiderInRoom = await createUser('Bystander')
    await prisma.workspaceMember.create({
      data: { workspaceId: tenant.workspaceId, userId: outsiderInRoom, role: 'MEMBER' },
    })
    await prisma.conversationMember.create({
      data: { conversationId: tenant.conversationId, userId: outsiderInRoom },
    })

    const theirs = await send(tenant, tenant.memberId, DECISION)

    await expect(
      consent.setMessageExclusion(actor(outsiderInRoom), theirs.message.id, false),
    ).rejects.toMatchObject({ response: { error: 'FORBIDDEN' } })
  })

  it('an author cannot reverse an administrator’s exclusion', async () => {
    const theirs = await send(tenant, tenant.memberId, DECISION)
    await consent.setMessageExclusion(actor(tenant.ownerId), theirs.message.id, true)

    await expect(
      consent.setMessageExclusion(actor(tenant.memberId), theirs.message.id, false),
    ).rejects.toMatchObject({ response: { error: 'EXCLUSION_LOCKED' } })
  })

  it('an administrator can reverse an author’s exclusion', async () => {
    const theirs = await send(tenant, tenant.memberId, DECISION)
    await consent.setMessageExclusion(actor(tenant.memberId), theirs.message.id, true)

    const result = await consent.setMessageExclusion(actor(tenant.ownerId), theirs.message.id, false)
    expect(result.excludedFromAi).toBe(false)
  })

  it('exclusion wins while it is active — the message stays out either way', async () => {
    const theirs = await send(tenant, tenant.memberId, DECISION)
    await consent.setMessageExclusion(actor(tenant.ownerId), theirs.message.id, true)
    await send(tenant, tenant.ownerId, TASK)

    const result = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)
    expect(JSON.stringify(result.summary)).not.toContain('booth 9m²')
  })

  it('records the exclusion in the audit log', async () => {
    const mine = await send(tenant, tenant.ownerId, DECISION)
    await consent.setMessageExclusion(actor(tenant.ownerId), mine.message.id, true)

    const audit = await prisma.auditLog.findFirst({ where: { action: 'ai.message.excluded' } })
    expect(audit).not.toBeNull()
    expect((audit?.metadata as Record<string, unknown>).role).toBe('ADMIN')
  })
})

/**
 * Remediation item 4 — changes after the cursor has passed.
 *
 * The cursor must never cause memory to retain content that has since been edited, deleted,
 * excluded, or become inaccessible.
 */
describe('changes after the cursor has passed', () => {
  it('an edited message invalidates memory and rewinds the cursor', async () => {
    const sent = await send(tenant, tenant.ownerId, DECISION)
    const first = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)

    await messages.edit(actor(tenant.ownerId), sent.message.id, 'Saya setujui angka yang berbeda.')

    const artifact = await prisma.aiArtifact.findUnique({ where: { id: first.artifactId } })
    expect(artifact?.invalidatedAt).not.toBeNull()
    expect(artifact?.invalidationReason).toBe('message_edited')

    const cursor = await prisma.memoryProcessorCursor.findUnique({
      where: { conversationId: tenant.conversationId },
    })
    expect(cursor?.processedToSeq).toBe(0)
  })

  it('memory rebuilt after an edit reflects the new text, not the old', async () => {
    const sent = await send(tenant, tenant.ownerId, DECISION)
    await catchUp.run(actor(tenant.ownerId), tenant.conversationId)

    await messages.edit(actor(tenant.ownerId), sent.message.id, 'Saya setujui anggaran yang direvisi.')
    const rebuilt = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)

    const text = JSON.stringify(rebuilt.summary)
    expect(text).toContain('direvisi')
    expect(text).not.toContain('booth 9m²')
  })

  it('a deleted message invalidates memory and does not survive in the rebuild', async () => {
    const sent = await send(tenant, tenant.ownerId, DECISION)
    await send(tenant, tenant.ownerId, TASK)
    const first = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)

    await messages.deleteForEveryone(actor(tenant.ownerId), sent.message.id)

    const artifact = await prisma.aiArtifact.findUnique({ where: { id: first.artifactId } })
    expect(artifact?.invalidationReason).toBe('message_deleted')

    const rebuilt = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)
    expect(JSON.stringify(rebuilt.summary)).not.toContain('booth 9m²')
  })

  it('a source chip never resolves to a deleted message', async () => {
    const sent = await send(tenant, tenant.ownerId, DECISION)
    await catchUp.run(actor(tenant.ownerId), tenant.conversationId)
    await messages.deleteForEveryone(actor(tenant.ownerId), sent.message.id)

    await send(tenant, tenant.ownerId, TASK)
    await catchUp.run(actor(tenant.ownerId), tenant.conversationId)

    const current = await memory.currentArtifact(tenant.conversationId)
    expect(current?.citations.map((c) => c.messageId)).not.toContain(sent.message.id)
  })

  it('a revoked member cannot run catch-up, and existing memory is untouched', async () => {
    await send(tenant, tenant.ownerId, DECISION)
    const first = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)

    await conversations.removeMember(actor(tenant.ownerId), tenant.conversationId, tenant.memberId)

    await expect(
      catchUp.run(actor(tenant.memberId), tenant.conversationId),
    ).rejects.toMatchObject({ response: { error: 'NOT_FOUND' } })

    // Removing a person does not erase work the room has already produced.
    const artifact = await prisma.aiArtifact.findUnique({ where: { id: first.artifactId } })
    expect(artifact?.invalidatedAt).toBeNull()
  })

  it('the same request repeated is idempotent — one artifact, not two', async () => {
    await send(tenant, tenant.ownerId, DECISION)

    const first = await catchUp.run(actor(tenant.ownerId), tenant.conversationId, { sinceSeq: 0 })
    const repeat = await catchUp.run(actor(tenant.ownerId), tenant.conversationId, { sinceSeq: 0 })

    expect(repeat.artifactId).toBe(first.artifactId)
    expect(await prisma.aiArtifact.count({ where: { invalidatedAt: null } })).toBe(1)
  })

  it('two concurrent catch-ups produce one artifact, not two', async () => {
    await send(tenant, tenant.ownerId, DECISION)
    await send(tenant, tenant.ownerId, TASK)

    const [a, b] = await Promise.all([
      catchUp.run(actor(tenant.ownerId), tenant.conversationId, { sinceSeq: 0 }),
      catchUp.run(actor(tenant.ownerId), tenant.conversationId, { sinceSeq: 0 }),
    ])

    expect(a.artifactId).toBe(b.artifactId)
    expect(await prisma.aiJob.count()).toBe(1)
  })
})

/**
 * Not yet testable, and recorded rather than skipped.
 *
 * "A file or source is no longer accessible" cannot be exercised: files, ingestion and document
 * citations are Phase 2 and do not exist. `MemoryConsistencyService` carries a
 * `source_inaccessible` reason for it, and the test belongs with the file pipeline.
 */
describe.todo('a file source that becomes inaccessible invalidates memory (Phase 2)')
