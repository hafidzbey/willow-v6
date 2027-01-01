import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { CatchUpService } from '../src/ai/catch-up.service'
import { ConsentService } from '../src/ai/consent.service'
import { KillSwitchService, GLOBAL_SCOPE_ID } from '../src/ai/kill-switch.service'
import { MemoryConsistencyService } from '../src/ai/memory-consistency.service'
import { MessagesService } from '../src/conversations/messages.service'
import { OutboxService } from '../src/outbox/outbox.service'
import { AuthzService } from '../src/authz/authz.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import { unlimitedRateLimit, createTenant, createUser, prisma, resetDatabase, type TenantFixture } from './fixtures'

const db = prisma as unknown as PrismaService
const authz = new AuthzService(db)
const memory = new MemoryConsistencyService(db)
const killSwitch = new KillSwitchService(db, authz)
const consent = new ConsentService(db, authz, memory)
const messages = new MessagesService(db, new OutboxService(), authz, memory, unlimitedRateLimit)
const catchUp = new CatchUpService(db, authz, killSwitch, unlimitedRateLimit)

const actor = (userId: string) => ({ userId, sessionId: 'test-session' })
const DECISION = 'Saya setujui anggaran booth 9m² di hall utama.'

let tenant: TenantFixture
let platformOperator: string

beforeEach(async () => {
  await resetDatabase()
  tenant = await createTenant('ASKI')
  await consent.grant(actor(tenant.ownerId), tenant.conversationId)
  await messages.send(actor(tenant.ownerId), {
    conversationId: tenant.conversationId,
    clientMessageId: randomUUID(),
    body: DECISION,
  })

  platformOperator = await createUser('PlatformAdmin')
  await prisma.platformAdministrator.create({
    data: { userId: platformOperator, role: 'PLATFORM_ADMIN' },
  })
})

afterAll(async () => {
  await resetDatabase()
  await prisma.$disconnect()
})

/** Remediation item 5 — kill switch enforcement. */
describe('scope precedence — every engaged scope denies', () => {
  it('a narrow scope cannot override a global kill switch', async () => {
    // The failure this guards against: an organization admin "re-enabling" AI during a
    // platform-wide incident by flipping their own flag.
    await killSwitch.set(actor(platformOperator), {
      scope: 'GLOBAL', flag: 'ai.all', engaged: true, reason: 'insiden platform',
    })

    await killSwitch.set(actor(tenant.ownerId), {
      scope: 'ORGANIZATION', scopeId: tenant.organizationId, flag: 'ai.all', engaged: false,
    })
    await killSwitch.set(actor(tenant.ownerId), {
      scope: 'WORKSPACE', scopeId: tenant.workspaceId, flag: 'ai.all', engaged: false,
    })

    await expect(
      catchUp.run(actor(tenant.ownerId), tenant.conversationId),
    ).rejects.toMatchObject({ response: { error: 'AI_NOT_AVAILABLE' } })

    const decision = await killSwitch.check({
      feature: 'summary',
      organizationId: tenant.organizationId,
      workspaceId: tenant.workspaceId,
      provider: 'local-deterministic',
    })
    expect(decision.blocked).toBe(true)
    expect(decision.scope).toBe('global')
  })

  it('a workspace flag denies even when organization and global are clear', async () => {
    await killSwitch.set(actor(tenant.ownerId), {
      scope: 'WORKSPACE', scopeId: tenant.workspaceId, flag: 'ai.all', engaged: true,
    })

    const decision = await killSwitch.check({
      feature: 'summary',
      organizationId: tenant.organizationId,
      workspaceId: tenant.workspaceId,
      provider: 'local-deterministic',
    })
    expect(decision.blocked).toBe(true)
    expect(decision.scope).toBe('workspace')
  })

  it('several engaged scopes all deny, and the broadest is reported', async () => {
    await killSwitch.set(actor(platformOperator), { scope: 'GLOBAL', flag: 'ai.all', engaged: true })
    await killSwitch.set(actor(tenant.ownerId), {
      scope: 'ORGANIZATION', scopeId: tenant.organizationId, flag: 'ai.all', engaged: true,
    })

    const decision = await killSwitch.check({
      feature: 'summary',
      organizationId: tenant.organizationId,
      workspaceId: tenant.workspaceId,
      provider: 'local-deterministic',
    })
    // Broadest wins so the reported cause is the one an administrator would recognise.
    expect(decision.scope).toBe('global')
  })

  it('a feature flag denies only its own feature', async () => {
    await killSwitch.set(actor(tenant.ownerId), {
      scope: 'ORGANIZATION', scopeId: tenant.organizationId, flag: 'ai.transcription', engaged: true,
    })

    const summary = await killSwitch.check({
      feature: 'summary', organizationId: tenant.organizationId,
      workspaceId: tenant.workspaceId, provider: 'local-deterministic',
    })
    const transcription = await killSwitch.check({
      feature: 'transcription', organizationId: tenant.organizationId,
      workspaceId: tenant.workspaceId, provider: 'local-deterministic',
    })

    expect(summary.blocked).toBe(false)
    expect(transcription.blocked).toBe(true)
    expect(transcription.scope).toBe('feature')
  })

  it('a provider flag denies only that provider', async () => {
    await killSwitch.set(actor(platformOperator), {
      scope: 'GLOBAL', flag: 'provider.local-deterministic', engaged: true,
    })

    const blocked = await killSwitch.check({
      feature: 'summary', organizationId: tenant.organizationId,
      workspaceId: tenant.workspaceId, provider: 'local-deterministic',
    })
    const other = await killSwitch.check({
      feature: 'summary', organizationId: tenant.organizationId,
      workspaceId: tenant.workspaceId, provider: 'anthropic',
    })

    expect(blocked.blocked).toBe(true)
    expect(blocked.scope).toBe('provider')
    expect(other.blocked).toBe(false)
  })

  it('an organization flag does not affect another organization', async () => {
    const other = await createTenant('Starfindo')

    await killSwitch.set(actor(tenant.ownerId), {
      scope: 'ORGANIZATION', scopeId: tenant.organizationId, flag: 'ai.all', engaged: true,
    })

    const mine = await killSwitch.check({
      feature: 'summary', organizationId: tenant.organizationId,
      workspaceId: tenant.workspaceId, provider: 'local-deterministic',
    })
    const theirs = await killSwitch.check({
      feature: 'summary', organizationId: other.organizationId,
      workspaceId: other.workspaceId, provider: 'local-deterministic',
    })

    expect(mine.blocked).toBe(true)
    expect(theirs.blocked).toBe(false)
  })
})

describe('authority to change flags', () => {
  it('only a platform operator may engage the global flag', async () => {
    await expect(
      killSwitch.set(actor(tenant.ownerId), { scope: 'GLOBAL', flag: 'ai.all', engaged: true }),
    ).rejects.toMatchObject({ response: { error: 'NOT_FOUND' } })

    const allowed = await killSwitch.set(actor(platformOperator), {
      scope: 'GLOBAL', flag: 'ai.all', engaged: true,
    })
    expect(allowed.engaged).toBe(true)
  })

  it('a support operator cannot engage the global flag', async () => {
    const support = await createUser('Support')
    await prisma.platformAdministrator.create({
      data: { userId: support, role: 'SUPPORT_OPERATOR' },
    })

    await expect(
      killSwitch.set(actor(support), { scope: 'GLOBAL', flag: 'ai.all', engaged: true }),
    ).rejects.toMatchObject({ response: { error: 'NOT_FOUND' } })
  })

  it('a provider flag cannot be set at organization scope', async () => {
    // A shared provider disabled by one tenant would silently stop AI for every other tenant.
    await expect(
      killSwitch.set(actor(tenant.ownerId), {
        scope: 'ORGANIZATION', scopeId: tenant.organizationId,
        flag: 'provider.anthropic', engaged: true,
      }),
    ).rejects.toMatchObject({ response: { error: 'PROVIDER_FLAG_PLATFORM_ONLY' } })
  })

  it('a provider flag cannot be set at workspace scope', async () => {
    await expect(
      killSwitch.set(actor(tenant.ownerId), {
        scope: 'WORKSPACE', scopeId: tenant.workspaceId,
        flag: 'provider.anthropic', engaged: true,
      }),
    ).rejects.toMatchObject({ response: { error: 'PROVIDER_FLAG_PLATFORM_ONLY' } })
  })

  it('an organization admin may change their own organization and workspace flags', async () => {
    const org = await killSwitch.set(actor(tenant.ownerId), {
      scope: 'ORGANIZATION', scopeId: tenant.organizationId, flag: 'ai.all', engaged: true,
    })
    const ws = await killSwitch.set(actor(tenant.ownerId), {
      scope: 'WORKSPACE', scopeId: tenant.workspaceId, flag: 'ai.summary', engaged: true,
    })

    expect(org.engaged).toBe(true)
    expect(ws.engaged).toBe(true)
  })

  it('an organization admin cannot change another organization’s flag', async () => {
    const other = await createTenant('Starfindo')

    await expect(
      killSwitch.set(actor(tenant.ownerId), {
        scope: 'ORGANIZATION', scopeId: other.organizationId, flag: 'ai.all', engaged: true,
      }),
    ).rejects.toMatchObject({ response: { error: 'NOT_FOUND' } })
  })

  it('a plain member cannot change any flag', async () => {
    await expect(
      killSwitch.set(actor(tenant.memberId), {
        scope: 'ORGANIZATION', scopeId: tenant.organizationId, flag: 'ai.all', engaged: true,
      }),
    ).rejects.toMatchObject({ response: { error: 'NOT_FOUND' } })
  })
})

describe('duplicate global flags are impossible', () => {
  it('concurrent writes converge on one row', async () => {
    // Ten operators engaging the same switch at once must leave one row, or releasing it once
    // would leave a duplicate engaged and AI down with the switch appearing off.
    await Promise.all(
      Array.from({ length: 10 }, () =>
        killSwitch.set(actor(platformOperator), {
          scope: 'GLOBAL', flag: 'ai.all', engaged: true,
        }).catch(() => undefined),
      ),
    )

    const rows = await prisma.emergencyFlag.findMany({
      where: { scope: 'GLOBAL', flag: 'ai.all' },
    })
    expect(rows).toHaveLength(1)
    expect(rows[0]?.scopeId).toBe(GLOBAL_SCOPE_ID)
  })

  it('releasing the single row truly releases it', async () => {
    await Promise.all(
      Array.from({ length: 5 }, () =>
        killSwitch.set(actor(platformOperator), {
          scope: 'GLOBAL', flag: 'ai.all', engaged: true,
        }).catch(() => undefined),
      ),
    )

    await killSwitch.set(actor(platformOperator), {
      scope: 'GLOBAL', flag: 'ai.all', engaged: false,
    })

    const decision = await killSwitch.check({
      feature: 'summary', organizationId: tenant.organizationId,
      workspaceId: tenant.workspaceId, provider: 'local-deterministic',
    })
    expect(decision.blocked).toBe(false)
  })

  it('a direct duplicate insert is rejected by the database', async () => {
    await prisma.emergencyFlag.create({
      data: {
        scope: 'GLOBAL', scopeId: GLOBAL_SCOPE_ID, flag: 'ai.all',
        engaged: true, updatedById: platformOperator,
      },
    })

    await expect(
      prisma.emergencyFlag.create({
        data: {
          scope: 'GLOBAL', scopeId: GLOBAL_SCOPE_ID, flag: 'ai.all',
          engaged: true, updatedById: platformOperator,
        },
      }),
    ).rejects.toThrow()
  })
})

describe('engaging a flag destroys nothing', () => {
  it('messages, artifacts and citations all survive every scope', async () => {
    const built = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)
    expect(built.grounded).toBe(true)

    const before = {
      messages: await prisma.message.count(),
      artifacts: await prisma.aiArtifact.count(),
      sources: await prisma.aiArtifactSource.count(),
      ledger: await prisma.aiUsageLedger.count(),
    }

    await killSwitch.set(actor(platformOperator), { scope: 'GLOBAL', flag: 'ai.all', engaged: true })
    await killSwitch.set(actor(tenant.ownerId), {
      scope: 'ORGANIZATION', scopeId: tenant.organizationId, flag: 'ai.all', engaged: true,
    })
    await killSwitch.set(actor(tenant.ownerId), {
      scope: 'WORKSPACE', scopeId: tenant.workspaceId, flag: 'ai.summary', engaged: true,
    })

    expect(await prisma.message.count()).toBe(before.messages)
    expect(await prisma.aiArtifact.count()).toBe(before.artifacts)
    expect(await prisma.aiArtifactSource.count()).toBe(before.sources)
    expect(await prisma.aiUsageLedger.count()).toBe(before.ledger)

    const artifact = await prisma.aiArtifact.findUnique({ where: { id: built.artifactId } })
    expect(artifact?.invalidatedAt).toBeNull()
  })

  it('every change is audited with the scope and previous value', async () => {
    await killSwitch.set(actor(platformOperator), {
      scope: 'GLOBAL', flag: 'ai.all', engaged: true, reason: 'insiden platform',
    })

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'ai.killSwitch.engaged' },
      orderBy: { createdAt: 'desc' },
    })

    const metadata = audit?.metadata as Record<string, unknown>
    expect(metadata.scope).toBe('GLOBAL')
    expect(metadata.previous).toBe(false)
    expect(metadata.next).toBe(true)
    expect(metadata.reason).toBe('insiden platform')
    expect(audit?.actorId).toBe(platformOperator)
  })
})
