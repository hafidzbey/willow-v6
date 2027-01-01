import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { OrganizationsService } from '../src/organizations/organizations.service'
import { WorkspacesService } from '../src/workspaces/workspaces.service'
import { ConversationsService } from '../src/conversations/conversations.service'
import { CatchUpService } from '../src/ai/catch-up.service'
import { ConsentService } from '../src/ai/consent.service'
import { KillSwitchService } from '../src/ai/kill-switch.service'
import { MemoryConsistencyService } from '../src/ai/memory-consistency.service'
import { OutboxService } from '../src/outbox/outbox.service'
import { AuthzService } from '../src/authz/authz.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import { unlimitedRateLimit, createUser, prisma, resetDatabase } from './fixtures'

const db = prisma as unknown as PrismaService
const authz = new AuthzService(db)
const memory = new MemoryConsistencyService(db)
const outbox = new OutboxService()
const organizations = new OrganizationsService(db, authz)
const workspaces = new WorkspacesService(db, authz)
const conversations = new ConversationsService(db, outbox, authz)
const killSwitch = new KillSwitchService(db, authz)
const consent = new ConsentService(db, authz, memory)
const catchUp = new CatchUpService(db, authz, killSwitch, unlimitedRateLimit)

const actor = (userId: string) => ({ userId, sessionId: 'test-session' })

let founder: string
let colleague: string
let stranger: string

beforeEach(async () => {
  await resetDatabase()
  founder = await createUser('Alya')
  colleague = await createUser('Budi')
  stranger = await createUser('Orang')
})

afterAll(async () => {
  await resetDatabase()
  await prisma.$disconnect()
})

async function newOrganization(slug = 'aski') {
  return organizations.create(actor(founder), { name: 'DPP ASKI', slug })
}

describe('creating an organization', () => {
  it('makes the creator its owner in the same transaction', async () => {
    const org = await newOrganization()
    expect(org.role).toBe('OWNER')

    const member = await prisma.organizationMember.findFirst({
      where: { organizationId: org.id, userId: founder },
    })
    expect(member?.role).toBe('OWNER')
  })

  it('needs no prior tenancy — this is how a tenant comes into existence', async () => {
    const org = await organizations.create(actor(stranger), { name: 'Starfindo', slug: 'starfindo' })
    expect(org.id).toBeTruthy()
  })

  it('rejects a slug already in use', async () => {
    await newOrganization()
    await expect(newOrganization()).rejects.toMatchObject({ response: { error: 'SLUG_TAKEN' } })
  })

  it('lists only organizations the actor belongs to', async () => {
    const mine = await newOrganization()
    await organizations.create(actor(stranger), { name: 'Lain', slug: 'lain' })

    const list = await organizations.listMine(actor(founder))
    expect(list.map((o) => o.id)).toEqual([mine.id])
  })
})

describe('invitations', () => {
  it('lets an invited person join with the offered role', async () => {
    const org = await newOrganization()
    const invite = await organizations.invite(actor(founder), org.id, { role: 'MEMBER' })

    const joined = await organizations.join(actor(colleague), invite.code)
    expect(joined.role).toBe('MEMBER')
    expect(joined.alreadyMember).toBe(false)
  })

  it('joining twice is not an error', async () => {
    const org = await newOrganization()
    const invite = await organizations.invite(actor(founder), org.id, { role: 'MEMBER' })

    await organizations.join(actor(colleague), invite.code)
    const again = await organizations.join(actor(colleague), invite.code)

    expect(again.alreadyMember).toBe(true)
    expect(await prisma.organizationMember.count({ where: { organizationId: org.id } })).toBe(2)
  })

  it('refuses an expired invitation', async () => {
    const org = await newOrganization()
    const invite = await organizations.invite(actor(founder), org.id, { role: 'MEMBER' })

    await prisma.organizationInvitation.update({
      where: { code: invite.code },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    })

    await expect(organizations.join(actor(colleague), invite.code)).rejects.toMatchObject({
      response: { error: 'INVITATION_EXPIRED' },
    })
  })

  it('refuses an invitation that has reached its use limit', async () => {
    const org = await newOrganization()
    const invite = await organizations.invite(actor(founder), org.id, { role: 'MEMBER', maxUses: 1 })

    await organizations.join(actor(colleague), invite.code)
    await expect(organizations.join(actor(stranger), invite.code)).rejects.toMatchObject({
      response: { error: 'INVITATION_EXHAUSTED' },
    })
  })

  it('a plain member cannot create invitations', async () => {
    const org = await newOrganization()
    const invite = await organizations.invite(actor(founder), org.id, { role: 'MEMBER' })
    await organizations.join(actor(colleague), invite.code)

    await expect(
      organizations.invite(actor(colleague), org.id, { role: 'MEMBER' }),
    ).rejects.toMatchObject({ response: { error: 'NOT_FOUND' } })
  })
})

describe('the directory', () => {
  it('lists members', async () => {
    const org = await newOrganization()
    const invite = await organizations.invite(actor(founder), org.id, { role: 'MEMBER' })
    await organizations.join(actor(colleague), invite.code)

    const directory = await organizations.directory(actor(founder), org.id)
    expect(directory.map((m) => m.id).sort()).toEqual([founder, colleague].sort())
  })

  it('is closed to somebody outside the organization', async () => {
    const org = await newOrganization()
    await expect(organizations.directory(actor(stranger), org.id)).rejects.toMatchObject({
      response: { error: 'NOT_FOUND' },
    })
  })
})

describe('removing a member', () => {
  it('revokes their sessions, not only their membership', async () => {
    const org = await newOrganization()
    const invite = await organizations.invite(actor(founder), org.id, { role: 'MEMBER' })
    await organizations.join(actor(colleague), invite.code)

    const device = await prisma.device.create({
      data: { userId: colleague, installationId: crypto.randomUUID(), platform: 'web' },
    })
    await prisma.session.create({
      data: {
        userId: colleague,
        deviceId: device.id,
        refreshTokenHash: 'a'.repeat(64),
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    })

    await organizations.removeMember(actor(founder), org.id, colleague)

    const live = await prisma.session.count({ where: { userId: colleague, revokedAt: null } })
    expect(live).toBe(0)
  })

  it('refuses to remove the last owner', async () => {
    const org = await newOrganization()
    await expect(organizations.removeMember(actor(founder), org.id, founder)).rejects.toMatchObject({
      response: { error: 'LAST_OWNER' },
    })
  })
})

/** D-04 — the administrator's own AI toggle, distinct from the emergency kill switch. */
describe('workspace policy', () => {
  it('creates a workspace with AI off unless asked for', async () => {
    const org = await newOrganization()
    const workspace = await workspaces.create(actor(founder), org.id, { name: 'Ekspor' })

    expect(workspace.aiEnabled).toBe(false)
  })

  it('an administrator turns AI on, and Catch Up becomes available', async () => {
    const org = await newOrganization()
    const workspace = await workspaces.create(actor(founder), org.id, { name: 'Ekspor' })

    const policy = await workspaces.updatePolicy(actor(founder), workspace.id, { aiEnabled: true })
    expect(policy.aiEnabled).toBe(true)
  })

  it('turning AI off stops Catch Up without deleting anything', async () => {
    const org = await newOrganization()
    const workspace = await workspaces.create(actor(founder), org.id, {
      name: 'Ekspor',
      aiEnabled: true,
    })

    const room = await conversations.create(actor(founder), {
      scope: 'ORGANIZATION',
      privacyMode: 'AI_WORKSPACE',
      memberIds: [],
      workspaceId: workspace.id,
      title: 'Persiapan',
    })

    await consent.grant(actor(founder), room.id)
    await prisma.message.create({
      data: {
        conversationId: room.id,
        seq: 1,
        clientMessageId: crypto.randomUUID(),
        senderId: founder,
        body: 'Saya setujui anggaran booth.',
      },
    })
    await prisma.conversation.update({ where: { id: room.id }, data: { lastSeq: 1 } })

    const built = await catchUp.run(actor(founder), room.id)
    expect(built.grounded).toBe(true)

    await workspaces.updatePolicy(actor(founder), workspace.id, { aiEnabled: false })

    await expect(catchUp.run(actor(founder), room.id)).rejects.toMatchObject({
      response: { error: 'AI_NOT_AVAILABLE' },
    })

    // The switch stops processing; it does not destroy work.
    expect(await prisma.aiArtifact.count()).toBe(1)
    expect(await prisma.message.count({ where: { conversationId: room.id } })).toBe(1)
  })

  it('audits the AI toggle with its previous value', async () => {
    const org = await newOrganization()
    const workspace = await workspaces.create(actor(founder), org.id, { name: 'Ekspor' })
    await workspaces.updatePolicy(actor(founder), workspace.id, { aiEnabled: true })

    const audit = await prisma.auditLog.findFirst({ where: { action: 'workspace.ai.enabled' } })
    const metadata = audit?.metadata as Record<string, unknown>
    expect(metadata.previous).toBe(false)
    expect(metadata.next).toBe(true)
  })

  it('a plain member cannot change the policy', async () => {
    const org = await newOrganization()
    const workspace = await workspaces.create(actor(founder), org.id, { name: 'Ekspor' })
    const invite = await organizations.invite(actor(founder), org.id, { role: 'MEMBER' })
    await organizations.join(actor(colleague), invite.code)

    await expect(
      workspaces.updatePolicy(actor(colleague), workspace.id, { aiEnabled: true }),
    ).rejects.toMatchObject({ response: { error: 'NOT_FOUND' } })
  })

  it('a workspace member must already belong to the organization', async () => {
    const org = await newOrganization()
    const workspace = await workspaces.create(actor(founder), org.id, { name: 'Ekspor' })

    await expect(
      workspaces.addMember(actor(founder), workspace.id, { userId: stranger, role: 'MEMBER' }),
    ).rejects.toMatchObject({ response: { error: 'NOT_AN_ORGANIZATION_MEMBER' } })
  })
})

/** D-01 — the privacy mode is chosen at creation. */
describe('creating a conversation', () => {
  it('creates an AI Workspace when the workspace permits it', async () => {
    const org = await newOrganization()
    const workspace = await workspaces.create(actor(founder), org.id, {
      name: 'Ekspor',
      aiEnabled: true,
    })

    const room = await conversations.create(actor(founder), {
      scope: 'ORGANIZATION',
      privacyMode: 'AI_WORKSPACE',
      memberIds: [],
      workspaceId: workspace.id,
      title: 'Persiapan WoC',
    })

    expect(room.privacyMode).toBe('AI_WORKSPACE')
    expect(room.scope).toBe('ORGANIZATION')
  })

  it('refuses an AI Workspace inside a workspace with AI off', async () => {
    const org = await newOrganization()
    const workspace = await workspaces.create(actor(founder), org.id, { name: 'Ekspor' })

    await expect(
      conversations.create(actor(founder), {
        scope: 'ORGANIZATION',
        privacyMode: 'AI_WORKSPACE',
        memberIds: [],
        workspaceId: workspace.id,
      }),
    ).rejects.toMatchObject({ response: { error: 'AI_NOT_AVAILABLE' } })
  })

  it('creates a Private Room regardless of the AI policy', async () => {
    const org = await newOrganization()
    const workspace = await workspaces.create(actor(founder), org.id, { name: 'Ekspor' })

    const room = await conversations.create(actor(founder), {
      scope: 'ORGANIZATION',
      privacyMode: 'PRIVATE_ROOM',
      memberIds: [],
      workspaceId: workspace.id,
    })

    expect(room.privacyMode).toBe('PRIVATE_ROOM')
  })

  it('a personal conversation is locked to PRIVATE_ROOM', async () => {
    await expect(
      conversations.create(actor(founder), {
        scope: 'PERSONAL',
        privacyMode: 'AI_WORKSPACE',
        memberIds: [colleague],
      }),
    ).rejects.toMatchObject({ response: { error: 'AI_NOT_AVAILABLE' } })
  })

  it('a personal conversation has no tenant', async () => {
    const room = await conversations.create(actor(founder), {
      scope: 'PERSONAL',
      privacyMode: 'PRIVATE_ROOM',
      memberIds: [colleague],
    })

    const stored = await prisma.conversation.findUnique({ where: { id: room.id } })
    expect(stored?.organizationId).toBeNull()
    expect(stored?.workspaceId).toBeNull()
  })

  it('opening the same personal chat twice returns the same room', async () => {
    const first = await conversations.create(actor(founder), {
      scope: 'PERSONAL',
      privacyMode: 'PRIVATE_ROOM',
      memberIds: [colleague],
    })
    const second = await conversations.create(actor(colleague), {
      scope: 'PERSONAL',
      privacyMode: 'PRIVATE_ROOM',
      memberIds: [founder],
    })

    expect(second.id).toBe(first.id)
    expect(second.alreadyExisted).toBe(true)
  })

  it('refuses a personal conversation with somebody who blocked you', async () => {
    await prisma.blockedUser.create({ data: { blockerId: colleague, blockedId: founder } })

    await expect(
      conversations.create(actor(founder), {
        scope: 'PERSONAL',
        privacyMode: 'PRIVATE_ROOM',
        memberIds: [colleague],
      }),
    ).rejects.toMatchObject({ response: { error: 'NOT_FOUND' } })
  })

  it('refuses to add somebody who is not in the workspace', async () => {
    const org = await newOrganization()
    const workspace = await workspaces.create(actor(founder), org.id, { name: 'Ekspor' })
    const invite = await organizations.invite(actor(founder), org.id, { role: 'MEMBER' })
    await organizations.join(actor(colleague), invite.code)

    await expect(
      conversations.create(actor(founder), {
        scope: 'ORGANIZATION',
        privacyMode: 'PRIVATE_ROOM',
        memberIds: [colleague],
        workspaceId: workspace.id,
      }),
    ).rejects.toMatchObject({ response: { error: 'NOT_A_WORKSPACE_MEMBER' } })
  })

  it('an outsider cannot create a room in a workspace', async () => {
    const org = await newOrganization()
    const workspace = await workspaces.create(actor(founder), org.id, { name: 'Ekspor' })

    await expect(
      conversations.create(actor(stranger), {
        scope: 'ORGANIZATION',
        privacyMode: 'PRIVATE_ROOM',
        memberIds: [],
        workspaceId: workspace.id,
      }),
    ).rejects.toMatchObject({ response: { error: 'NOT_FOUND' } })
  })
})

/**
 * A listing must name the tenant it is about (issue #48).
 *
 * `GET /v1/workspaces` and `GET /v1/ai/emergency-flags` publish `organizationId` as a **required**
 * query parameter and read it with a bare `@Query('organizationId')`, so a missing value arrived as
 * `undefined` instead of as a validation failure. Three things then lined up and none of them
 * complained: the authorization check asked "is this actor a member of the organization I named?"
 * with no organization named, Prisma drops an `undefined` filter, and the query widened to every
 * tenant. A fresh account received all 19 workspaces in the development database, and one tenant
 * received another tenant's engaged AI flag complete with its workspace id and its reason.
 *
 * Both routes are held to two rules here: a listing without a tenant is refused, and a listing with
 * one returns that tenant and nothing else.
 */
describe('a listing must name the tenant it is about', () => {
  it('refuses a workspace listing that does not name an organization', async () => {
    await newOrganization()

    await expect(
      workspaces.listForOrganization(actor(founder), undefined as unknown as string),
    ).rejects.toMatchObject({ response: { error: 'ORGANIZATION_REQUIRED' } })
  })

  it('refuses a flag listing that does not name an organization', async () => {
    await newOrganization()

    await expect(
      killSwitch.list(actor(founder), undefined as unknown as string),
    ).rejects.toMatchObject({ response: { error: 'ORGANIZATION_REQUIRED' } })
  })

  it("a workspace listing returns the named organization's workspaces and no others", async () => {
    const ours = await newOrganization()
    const theirs = await organizations.create(actor(stranger), {
      name: 'Starfindo',
      slug: 'starfindo',
    })
    const mine = await workspaces.create(actor(founder), ours.id, { name: 'Ruang Kami' })
    await workspaces.create(actor(stranger), theirs.id, { name: 'Ruang Mereka' })

    const list = await workspaces.listForOrganization(actor(founder), ours.id)
    expect(list.map((w) => w.id)).toEqual([mine.id])
  })

  it("a workspace listing for another organization is not found", async () => {
    const theirs = await organizations.create(actor(stranger), {
      name: 'Starfindo',
      slug: 'starfindo',
    })
    await workspaces.create(actor(stranger), theirs.id, { name: 'Ruang Mereka' })

    await expect(
      workspaces.listForOrganization(actor(founder), theirs.id),
    ).rejects.toMatchObject({ status: 404 })
  })

  it("a flag listing cannot see another tenant's engaged workspace flag", async () => {
    const ours = await newOrganization()
    const theirs = await organizations.create(actor(stranger), {
      name: 'Starfindo',
      slug: 'starfindo',
    })
    const theirRoom = await workspaces.create(actor(stranger), theirs.id, { name: 'Ruang Mereka' })
    await killSwitch.set(actor(stranger), {
      scope: 'WORKSPACE',
      scopeId: theirRoom.id,
      flag: 'ai.all',
      engaged: true,
      reason: 'tenant B maintenance',
    })

    const flags = await killSwitch.list(actor(founder), ours.id)

    expect(flags.map((f) => f.scopeId)).not.toContain(theirRoom.id)
    expect(flags).toEqual([])
  })
})
