import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { CatchUpService } from '../src/ai/catch-up.service'
import { ConsentService } from '../src/ai/consent.service'
import { KillSwitchService, GLOBAL_SCOPE_ID } from '../src/ai/kill-switch.service'
import { MessagesService } from '../src/conversations/messages.service'
import { OutboxService } from '../src/outbox/outbox.service'
import { AuthzService } from '../src/authz/authz.service'
import { MemoryConsistencyService } from '../src/ai/memory-consistency.service'
import { LocalDeterministicProvider } from '../src/ai/local-provider'
import { routeTier } from '../src/ai/routing'
import { summarySchema } from '../src/ai/schemas'
import type { PrismaService } from '../src/prisma/prisma.service'
import { unlimitedRateLimit, createPersonalConversation, createTenant, prisma, resetDatabase, type TenantFixture } from './fixtures'

const db = prisma as unknown as PrismaService
const authz = new AuthzService(db)
const killSwitch = new KillSwitchService(db, authz)
const memory = new MemoryConsistencyService(db)
const consent = new ConsentService(db, authz, memory)
const catchUp = new CatchUpService(db, authz, killSwitch, unlimitedRateLimit)
const messages = new MessagesService(db, new OutboxService(), authz, memory, unlimitedRateLimit)

const actor = (userId: string) => ({ userId, sessionId: 'test-session' })

/** Messages that carry the cues an Indonesian work group actually uses. */
const WORK_MESSAGES = [
  'Total USD 14.200 masih di dalam anggaran. Saya setujui booth 9m² di hall utama.',
  'Sampel harus sudah di Panama paling lambat 10 Oktober, jadi pengiriman terakhir 1 Oktober.',
  'Ada permintaan diskon 8%. Margin turun dari 18% ke 11%.',
  'Agenda Miami dan Washington DC belum dikunci.',
  'Perlu persetujuan anggaran pendampingan Rp120 juta.',
]

async function seedMessages(tenant: TenantFixture, bodies: string[]) {
  for (const body of bodies) {
    await messages.send(actor(tenant.ownerId), {
      conversationId: tenant.conversationId,
      clientMessageId: randomUUID(),
      body,
    })
  }
}

describe('model routing (§43)', () => {
  it('keeps cheap tasks cheap regardless of context size', () => {
    expect(routeTier({ kind: 'worth_indexing', messageCount: 5 })).toBe('cheap')
    expect(routeTier({ kind: 'worth_indexing', messageCount: 5_000 })).toBe('cheap')
  })

  it('escalates a large summary from medium to premium', () => {
    expect(routeTier({ kind: 'summarize', messageCount: 10 })).toBe('medium')
    expect(routeTier({ kind: 'summarize', messageCount: 200 })).toBe('premium')
  })

  it('degrades gracefully under budget pressure rather than failing', () => {
    expect(routeTier({ kind: 'document_analysis', messageCount: 10, degraded: true })).toBe('medium')
    expect(routeTier({ kind: 'summarize', messageCount: 10, degraded: true })).toBe('cheap')
    expect(routeTier({ kind: 'worth_indexing', messageCount: 10, degraded: true })).toBe('cheap')
  })
})

describe('deterministic provider', () => {
  const provider = new LocalDeterministicProvider()

  const context = WORK_MESSAGES.map((body, i) => ({
    id: `00000000-0000-4000-8000-00000000000${i}`,
    seq: i + 1,
    authorId: 'u1',
    authorName: 'Alya',
    at: new Date(0).toISOString(),
    body,
  }))

  it('returns byte-identical output for identical input', async () => {
    const a = await provider.extractStructuredData({
      kind: 'summarize', tier: 'medium', messages: context, language: 'id',
      schemaId: 'willow.summary', schemaVersion: '1.0',
    })
    const b = await provider.extractStructuredData({
      kind: 'summarize', tier: 'medium', messages: context, language: 'id',
      schemaId: 'willow.summary', schemaVersion: '1.0',
    })

    expect(JSON.stringify(a.value)).toBe(JSON.stringify(b.value))
  })

  it('produces output that validates against the versioned schema', async () => {
    const result = await provider.extractStructuredData({
      kind: 'summarize', tier: 'medium', messages: context, language: 'id',
      schemaId: 'willow.summary', schemaVersion: '1.0',
    })
    expect(() => summarySchema.parse(result.value)).not.toThrow()
  })

  it('cites the message each claim came from', async () => {
    const result = await provider.extractStructuredData({
      kind: 'summarize', tier: 'medium', messages: context, language: 'id',
      schemaId: 'willow.summary', schemaVersion: '1.0',
    })
    const summary = summarySchema.parse(result.value)
    const known = new Set(context.map((m) => m.id))

    for (const section of Object.values(summary)) {
      for (const claim of section) {
        expect(claim.sourceMessageIds.length).toBeGreaterThan(0)
        for (const id of claim.sourceMessageIds) expect(known.has(id)).toBe(true)
      }
    }
  })

  it('produces nothing from a conversation with nothing in it', async () => {
    const chatter = ['ok', 'siap', 'otw', '👍'].map((body, i) => ({
      id: `00000000-0000-4000-8000-1000000000${i}`,
      seq: i + 1, authorId: 'u1', authorName: 'Budi', at: new Date(0).toISOString(), body,
    }))

    const result = await provider.extractStructuredData({
      kind: 'summarize', tier: 'medium', messages: chatter, language: 'id',
      schemaId: 'willow.summary', schemaVersion: '1.0',
    })
    const summary = summarySchema.parse(result.value)

    expect(Object.values(summary).every((s) => s.length === 0)).toBe(true)
  })

  it('reports usage so the ledger can be written', async () => {
    const result = await provider.extractStructuredData({
      kind: 'summarize', tier: 'medium', messages: context, language: 'id',
      schemaId: 'willow.summary', schemaVersion: '1.0',
    })
    expect(result.usage.provider).toBe('local-deterministic')
    expect(result.usage.inputTokens).toBeGreaterThan(0)
    expect(result.usage.costUsd).toBe(0)
  })
})

describe('Catch Up (§6.4 P0)', () => {
  let tenant: TenantFixture

  beforeAll(async () => { await resetDatabase() })
  beforeEach(async () => {
    await resetDatabase()
    tenant = await createTenant('ASKI')
    await consent.grant(actor(tenant.ownerId), tenant.conversationId)
  })
  afterAll(async () => { await resetDatabase(); await prisma.$disconnect() })

  it('summarises with source chips that resolve to real messages', async () => {
    await seedMessages(tenant, WORK_MESSAGES)

    const result = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)

    expect(result.grounded).toBe(true)
    expect(result.citations.length).toBeGreaterThan(0)

    const ids = [...new Set(result.citations.map((c) => c.messageId))]
    const found = await prisma.message.count({ where: { id: { in: ids } } })
    expect(found).toBe(ids.length)
  })

  it('returns "not enough evidence" rather than inventing prose', async () => {
    await seedMessages(tenant, ['ok', 'siap', 'otw'])

    const result = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)

    expect(result.grounded).toBe(false)
    expect(result.reason).toMatch(/Bukti tidak cukup/)
    expect(result.citations).toHaveLength(0)
  })

  it('is incremental — a second run starts where the first stopped', async () => {
    await seedMessages(tenant, WORK_MESSAGES)
    const first = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)
    expect(first.fromSeq).toBe(0)
    expect(first.toSeq).toBe(WORK_MESSAGES.length)

    await seedMessages(tenant, ['Saya setujui revisi MoU.'])
    const second = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)

    expect(second.fromSeq).toBe(WORK_MESSAGES.length)
    expect(second.toSeq).toBe(WORK_MESSAGES.length + 1)
  })

  it('says so when there is nothing new', async () => {
    await seedMessages(tenant, WORK_MESSAGES)
    await catchUp.run(actor(tenant.ownerId), tenant.conversationId)

    const again = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)
    expect(again.reason).toMatch(/Tidak ada yang baru/)
  })

  it('writes a usage ledger row for every run', async () => {
    await seedMessages(tenant, WORK_MESSAGES)
    await catchUp.run(actor(tenant.ownerId), tenant.conversationId)

    const ledger = await prisma.aiUsageLedger.findFirst({ where: { feature: 'catch_up' } })
    expect(ledger).not.toBeNull()
    expect(ledger?.provider).toBe('local-deterministic')
    expect(ledger?.organizationId).toBe(tenant.organizationId)
  })

  it('never sends an excluded message to the provider', async () => {
    const sent = await messages.send(actor(tenant.ownerId), {
      conversationId: tenant.conversationId,
      clientMessageId: randomUUID(),
      body: 'Saya setujui rahasia yang tidak boleh diringkas.',
    })
    await seedMessages(tenant, [WORK_MESSAGES[0]!])

    await consent.setMessageExclusion(actor(tenant.ownerId), sent.message.id, true)

    const result = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)
    const citedIds = result.citations.map((c) => c.messageId)

    expect(citedIds).not.toContain(sent.message.id)
  })

  it('only the author may exclude their own message', async () => {
    const sent = await messages.send(actor(tenant.ownerId), {
      conversationId: tenant.conversationId, clientMessageId: randomUUID(), body: 'punya saya',
    })

    await expect(
      consent.setMessageExclusion(actor(tenant.memberId), sent.message.id, true),
    ).rejects.toMatchObject({ response: { error: 'FORBIDDEN' } })
  })
})

describe('the four gates before a provider is reached', () => {
  let tenant: TenantFixture

  beforeEach(async () => {
    await resetDatabase()
    tenant = await createTenant('Starfindo')
  })
  afterAll(async () => { await resetDatabase(); await prisma.$disconnect() })

  it('gate 1 — an outsider cannot invoke AI', async () => {
    await consent.grant(actor(tenant.ownerId), tenant.conversationId)
    await expect(
      catchUp.run(actor(tenant.outsiderId), tenant.conversationId),
    ).rejects.toMatchObject({ response: { error: 'NOT_FOUND' } })
  })

  it('a personal conversation has no AI action at all, so gate 1 refuses it first', async () => {
    // This case is answered by the authorization boundary, not by the privacy-mode gate: ADR-0002
    // keeps every organization role out of a personal room, so `ai.invoke` is not an action that
    // exists there. `privacy-modes.spec.ts` exercises the mode gate itself on an organization
    // Private Room, where `ai.invoke` is allowed and the service still refuses.
    const personalId = await createPersonalConversation(tenant.ownerId, tenant.memberId)
    await expect(
      catchUp.run(actor(tenant.ownerId), personalId),
    ).rejects.toMatchObject({ response: { error: 'ACTION_NOT_AVAILABLE' } })
  })

  it('consent cannot even be granted on a personal conversation, for the same reason', async () => {
    const personalId = await createPersonalConversation(tenant.ownerId, tenant.memberId)
    await expect(consent.grant(actor(tenant.ownerId), personalId)).rejects.toThrow()
  })

  it('gate 3 — without consent, nothing runs', async () => {
    await seedMessages(tenant, WORK_MESSAGES)
    await expect(
      catchUp.run(actor(tenant.ownerId), tenant.conversationId),
    ).rejects.toMatchObject({ response: { error: 'AI_CONSENT_REQUIRED' } })
  })

  it('gate 3 — revoking consent stops future runs', async () => {
    await consent.grant(actor(tenant.ownerId), tenant.conversationId)
    await seedMessages(tenant, WORK_MESSAGES)
    await catchUp.run(actor(tenant.ownerId), tenant.conversationId)

    await consent.revoke(actor(tenant.ownerId), tenant.conversationId)
    await seedMessages(tenant, ['Saya setujui hal lain.'])

    await expect(
      catchUp.run(actor(tenant.ownerId), tenant.conversationId),
    ).rejects.toMatchObject({ response: { error: 'AI_CONSENT_REQUIRED' } })
  })
})

describe('H-07 emergency kill switch', () => {
  let tenant: TenantFixture

  beforeEach(async () => {
    await resetDatabase()
    tenant = await createTenant('ASKI')
    await consent.grant(actor(tenant.ownerId), tenant.conversationId)
    await seedMessages(tenant, WORK_MESSAGES)
  })
  afterAll(async () => { await resetDatabase(); await prisma.$disconnect() })

  it('organization scope stops processing', async () => {
    await killSwitch.set(actor(tenant.ownerId), {
      scope: 'ORGANIZATION', scopeId: tenant.organizationId, flag: 'ai.all', engaged: true,
    })

    await expect(
      catchUp.run(actor(tenant.ownerId), tenant.conversationId),
    ).rejects.toMatchObject({ response: { error: 'AI_NOT_AVAILABLE' } })
  })

  it('workspace scope stops processing', async () => {
    await killSwitch.set(actor(tenant.ownerId), {
      scope: 'WORKSPACE', scopeId: tenant.workspaceId, flag: 'ai.all', engaged: true,
    })

    await expect(
      catchUp.run(actor(tenant.ownerId), tenant.conversationId),
    ).rejects.toMatchObject({ response: { error: 'AI_NOT_AVAILABLE' } })
  })

  it('feature scope stops only that feature', async () => {
    await killSwitch.set(actor(tenant.ownerId), {
      scope: 'ORGANIZATION', scopeId: tenant.organizationId, flag: 'ai.summary', engaged: true,
    })

    await expect(
      catchUp.run(actor(tenant.ownerId), tenant.conversationId),
    ).rejects.toMatchObject({ response: { error: 'AI_NOT_AVAILABLE' } })
  })

  it('releasing the flag restores processing', async () => {
    await killSwitch.set(actor(tenant.ownerId), {
      scope: 'ORGANIZATION', scopeId: tenant.organizationId, flag: 'ai.all', engaged: true,
    })
    await killSwitch.set(actor(tenant.ownerId), {
      scope: 'ORGANIZATION', scopeId: tenant.organizationId, flag: 'ai.all', engaged: false,
    })

    const result = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)
    expect(result.grounded).toBe(true)
  })

  it('engaging a flag DELETES NOTHING — messages and artifacts survive', async () => {
    // The binding condition from the founder amendment: a kill switch that destroys work is an
    // incident, not a control.
    const before = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)
    const messagesBefore = await prisma.message.count({ where: { conversationId: tenant.conversationId } })
    const artifactsBefore = await prisma.aiArtifact.count()
    const sourcesBefore = await prisma.aiArtifactSource.count()

    await killSwitch.set(actor(tenant.ownerId), {
      scope: 'ORGANIZATION', scopeId: tenant.organizationId, flag: 'ai.all', engaged: true,
      reason: 'insiden keamanan',
    })

    expect(await prisma.message.count({ where: { conversationId: tenant.conversationId } })).toBe(messagesBefore)
    expect(await prisma.aiArtifact.count()).toBe(artifactsBefore)
    expect(await prisma.aiArtifactSource.count()).toBe(sourcesBefore)

    const artifact = await prisma.aiArtifact.findUnique({ where: { id: before.artifactId } })
    expect(artifact).not.toBeNull()
    expect(artifact?.grounded).toBe(true)
  })

  it('every flag change is audited with its previous value', async () => {
    await killSwitch.set(actor(tenant.ownerId), {
      scope: 'ORGANIZATION', scopeId: tenant.organizationId, flag: 'ai.all', engaged: true,
      reason: 'insiden keamanan',
    })

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'ai.killSwitch.engaged' },
      orderBy: { createdAt: 'desc' },
    })

    expect(audit).not.toBeNull()
    const metadata = audit?.metadata as Record<string, unknown>
    expect(metadata.flag).toBe('ai.all')
    expect(metadata.previous).toBe(false)
    expect(metadata.next).toBe(true)
    expect(metadata.reason).toBe('insiden keamanan')
  })

  it('a plain member cannot engage the switch', async () => {
    await expect(
      killSwitch.set(actor(tenant.memberId), {
        scope: 'ORGANIZATION', scopeId: tenant.organizationId, flag: 'ai.all', engaged: true,
      }),
    ).rejects.toMatchObject({ response: { error: 'NOT_FOUND' } })
  })

  it('the global flag is a single row, so releasing it truly releases it', async () => {
    // NULL scope ids would be distinct in a unique index, allowing two global rows — and
    // releasing one would leave AI down with the switch appearing off.
    await prisma.emergencyFlag.create({
      data: { scope: 'GLOBAL', scopeId: GLOBAL_SCOPE_ID, flag: 'ai.all', engaged: true, updatedById: tenant.ownerId },
    })

    await expect(
      prisma.emergencyFlag.create({
        data: { scope: 'GLOBAL', scopeId: GLOBAL_SCOPE_ID, flag: 'ai.all', engaged: true, updatedById: tenant.ownerId },
      }),
    ).rejects.toThrow()

    expect(await prisma.emergencyFlag.count({ where: { scope: 'GLOBAL', flag: 'ai.all' } })).toBe(1)
  })
})
