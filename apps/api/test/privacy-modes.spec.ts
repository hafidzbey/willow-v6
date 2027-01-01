import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { env } from '@willow/config'
import { CatchUpService } from '../src/ai/catch-up.service'
import { ConsentService } from '../src/ai/consent.service'
import { KillSwitchService } from '../src/ai/kill-switch.service'
import { MemoryConsistencyService } from '../src/ai/memory-consistency.service'
import { MessagesService } from '../src/conversations/messages.service'
import { OutboxService } from '../src/outbox/outbox.service'
import { AuthzService } from '../src/authz/authz.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import { unlimitedRateLimit, createPersonalConversation, createTenant, prisma, resetDatabase, type TenantFixture } from './fixtures'

/**
 * The room privacy modes, enforced where it matters (P-01, ADR-0004).
 *
 * ADR-0004 decides four modes and states which of them AI may read. The creation half is covered
 * in `tenancy-api.spec.ts`; this file is about the other half, the one the ADR calls the reason
 * the modes exist at all: content in a room whose mode forbids AI must not reach a provider, and
 * the two gates that stop it must be independent, so a bug in one does not leak.
 *
 * The four gates, in the order `CatchUpService.run` applies them: membership (authz), privacy
 * mode, the workspace administrator's AI toggle, then consent bound to the policy text in force.
 * The emergency kill switch is the fifth and is covered in `ai.spec.ts`.
 *
 * Layers are asserted separately on purpose: the organization `PRIVATE_ROOM` exercises the
 * service gate, and the personal room exercises the authorization boundary plus the two database
 * constraints underneath, because `ai.spec.ts`'s "a personal conversation is refused" case is
 * answered by the authorization layer before the service gate is reached.
 */

const db = prisma as unknown as PrismaService
const authz = new AuthzService(db)
const killSwitch = new KillSwitchService(db, authz)
const memory = new MemoryConsistencyService(db)
const consent = new ConsentService(db, authz, memory)
const catchUp = new CatchUpService(db, authz, killSwitch, unlimitedRateLimit)
const messages = new MessagesService(db, new OutboxService(), authz, memory, unlimitedRateLimit)

const actor = (userId: string) => ({ userId, sessionId: 'test-session' })

/** The code an AppError carries, whether it was thrown directly or wrapped by Nest. */
const codeOf = (error: unknown): string | undefined =>
  (error as { code?: string })?.code ?? (error as { response?: { error?: string } })?.response?.error

async function refusal(work: Promise<unknown>): Promise<string | undefined> {
  try {
    await work
    return undefined
  } catch (error) {
    return codeOf(error)
  }
}

/** A room in a workspace that is not an AI Workspace, with both fixtures as members. */
async function privateRoom(tenant: TenantFixture): Promise<string> {
  const room = await prisma.conversation.create({
    data: {
      type: 'GROUP',
      scope: 'ORGANIZATION',
      privacyMode: 'PRIVATE_ROOM',
      organizationId: tenant.organizationId,
      workspaceId: tenant.workspaceId,
      members: { create: [{ userId: tenant.ownerId }, { userId: tenant.memberId }] },
    },
    select: { id: true },
  })
  return room.id
}

describe('privacy modes and AI (P-01, ADR-0004)', () => {
  let tenant: TenantFixture

  beforeEach(async () => {
    await resetDatabase()
    tenant = await createTenant('Starfindo')
  })

  afterAll(async () => {
    await resetDatabase()
    await prisma.$disconnect()
  })

  it('refuses AI in an organization Private Room, with the caller otherwise entitled to invoke it', async () => {
    const room = await privateRoom(tenant)

    expect(await refusal(catchUp.run(actor(tenant.ownerId), room))).toBe('AI_NOT_AVAILABLE')

    // The other half, so the clause is about the mode and not about a caller who cannot invoke
    // AI anywhere: the same person, in the same workspace, is served by the AI Workspace room.
    await consent.grant(actor(tenant.ownerId), tenant.conversationId)
    await messages.send(actor(tenant.ownerId), {
      conversationId: tenant.conversationId,
      clientMessageId: randomUUID(),
      body: 'Saya setujui anggaran USD 14.200 untuk booth 9m².',
    })
    const ran = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)
    expect(ran.artifactId).not.toBe('')
    expect(ran.grounded).toBe(true)
    expect(ran.summary.decisions.length + ran.summary.approvals.length).toBeGreaterThan(0)
  })

  it('refuses consent on a Private Room, and writes no row for the attempt', async () => {
    const room = await privateRoom(tenant)

    expect(await refusal(consent.grant(actor(tenant.ownerId), room))).toBe('AI_NOT_AVAILABLE')
    expect(await prisma.aiProcessingConsent.count({ where: { conversationId: room } })).toBe(0)
    expect(await consent.status(actor(tenant.ownerId), room)).toMatchObject({ granted: false })
  })

  it('the database refuses a consent row planted on a conversation whose mode forbids AI', async () => {
    const room = await privateRoom(tenant)

    // Past the service, straight at the table: this is the layer that has to hold when a future
    // service forgets, and it is why the ADR can call the gate independent rather than tidy.
    await expect(
      prisma.aiProcessingConsent.create({
        data: {
          conversationId: room,
          userId: tenant.ownerId,
          policyVersion: env().CONSENT_POLICY_VERSION,
        },
      }),
    ).rejects.toThrow(/requires privacy_mode = AI_WORKSPACE/)

    expect(await prisma.aiProcessingConsent.count({ where: { conversationId: room } })).toBe(0)
  })

  it('a personal conversation is refused by the authorization layer, and cannot be moved to AI by an update', async () => {
    const personal = await createPersonalConversation(tenant.ownerId, tenant.memberId)

    // ADR-0002: no organization role reaches a personal room, so the AI action is not available
    // on it at all, before any AI-specific gate runs.
    expect(await refusal(catchUp.run(actor(tenant.ownerId), personal))).toBe('ACTION_NOT_AVAILABLE')
    expect(await refusal(consent.grant(actor(tenant.ownerId), personal))).toBe('ACTION_NOT_AVAILABLE')

    // And a consent row cannot be planted on it either.
    await expect(
      prisma.aiProcessingConsent.create({
        data: {
          conversationId: personal,
          userId: tenant.ownerId,
          policyVersion: env().CONSENT_POLICY_VERSION,
        },
      }),
    ).rejects.toThrow(/not permitted on a personal conversation/)

    // The mode itself is locked by a CHECK constraint, not only by the creation path: flipping a
    // personal room to AI Workspace with a raw update is refused too.
    await expect(
      prisma.$executeRaw`UPDATE "conversations" SET privacy_mode = 'AI_WORKSPACE' WHERE id = ${personal}::uuid`,
    ).rejects.toThrow(/personal_conversation_ai_off/)

    const after = await prisma.conversation.findUniqueOrThrow({
      where: { id: personal },
      select: { privacyMode: true },
    })
    expect(after.privacyMode).toBe('PRIVATE_ROOM')
  })

  it('a consent given under different policy text does not count, and does not have to be deleted to stop counting', async () => {
    await consent.grant(actor(tenant.ownerId), tenant.conversationId)
    await messages.send(actor(tenant.ownerId), {
      conversationId: tenant.conversationId,
      clientMessageId: randomUUID(),
      body: 'Sampel harus dikirim 1 Oktober agar sampai di Panama 10 Oktober.',
    })

    // What a policy-text change looks like to a row written under the previous text.
    await prisma.aiProcessingConsent.updateMany({
      where: { conversationId: tenant.conversationId, userId: tenant.ownerId },
      data: { policyVersion: '2000-01-01.1' },
    })

    expect(await refusal(catchUp.run(actor(tenant.ownerId), tenant.conversationId))).toBe(
      'AI_CONSENT_REQUIRED',
    )
    expect(await consent.status(actor(tenant.ownerId), tenant.conversationId)).toMatchObject({
      granted: false,
      policyVersion: env().CONSENT_POLICY_VERSION,
    })
    // Re-prompting is a new row, not a rewrite: the record of what was agreed to stays legible.
    expect(await prisma.aiProcessingConsent.count({ where: { conversationId: tenant.conversationId } })).toBe(1)

    await consent.grant(actor(tenant.ownerId), tenant.conversationId)
    expect(await prisma.aiProcessingConsent.count({ where: { conversationId: tenant.conversationId } })).toBe(2)
    expect(await catchUp.run(actor(tenant.ownerId), tenant.conversationId)).toBeTruthy()
  })

  it('says which members have agreed rather than assuming the room did', async () => {
    await consent.grant(actor(tenant.ownerId), tenant.conversationId)

    const status = await consent.status(actor(tenant.memberId), tenant.conversationId)
    const byUser = new Map(status.members.map((member) => [member.userId, member.consented]))

    expect(byUser.get(tenant.ownerId)).toBe(true)
    expect(byUser.get(tenant.memberId)).toBe(false)
    // The reader's own answer, which is what re-prompts them in the room.
    expect(status.granted).toBe(false)
  })

  it("the administrator's AI toggle stops processing a room that has consent", async () => {
    await consent.grant(actor(tenant.ownerId), tenant.conversationId)
    await messages.send(actor(tenant.ownerId), {
      conversationId: tenant.conversationId,
      clientMessageId: randomUUID(),
      body: 'Margin turun dari 18% ke 11% setelah diskon 8%.',
    })

    await prisma.workspacePolicy.update({
      where: { workspaceId: tenant.workspaceId },
      data: { aiEnabled: false },
    })

    // The toggle is a governance control, not the consent gate, and the answer says which one it
    // is — a person who has already agreed should not be told to agree again.
    expect(await refusal(catchUp.run(actor(tenant.ownerId), tenant.conversationId))).toBe(
      'AI_NOT_AVAILABLE',
    )
  })

  it('a refused run reaches no provider and writes nothing', async () => {
    const room = await privateRoom(tenant)
    await messages.send(actor(tenant.ownerId), {
      conversationId: room,
      clientMessageId: randomUUID(),
      body: 'Jangan pernah diringkas.',
    })

    const before = {
      artifacts: await prisma.aiArtifact.count(),
      ledger: await prisma.aiUsageLedger.count(),
    }

    expect(await refusal(catchUp.run(actor(tenant.ownerId), room))).toBe('AI_NOT_AVAILABLE')

    expect({
      artifacts: await prisma.aiArtifact.count(),
      ledger: await prisma.aiUsageLedger.count(),
    }).toEqual(before)
  })
})
