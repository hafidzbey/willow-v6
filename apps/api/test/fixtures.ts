import { PrismaClient } from '@willow/database'
import type { RateLimitService } from '../src/auth/rate-limit.service'

export const prisma = new PrismaClient()

/**
 * A limiter that never refuses, for specs whose subject is something else.
 *
 * Enforcement is asserted for real in `rate-limits.spec.ts`, which uses the Redis-backed service
 * and small windows, and over the wire by `test/e2e/contact-discovery.e2e.mjs`. Every other spec
 * would otherwise need a running Redis to prove things that have nothing to do with Redis — and a
 * limiter that failed open would let them pass while silently not testing what they claim.
 */
export const unlimitedRateLimit = {
  consume: async () => ({ allowed: true, remaining: Number.MAX_SAFE_INTEGER, retryAfterSeconds: 0 }),
} as unknown as RateLimitService

let counter = 0
const uid = () => `test-${Date.now()}-${counter++}`

export interface TenantFixture {
  organizationId: string
  workspaceId: string
  conversationId: string
  ownerId: string
  memberId: string
  outsiderId: string
}

export async function createUser(name: string): Promise<string> {
  const user = await prisma.user.create({
    data: { displayName: name, username: `${name.toLowerCase()}-${uid()}` },
    select: { id: true },
  })
  return user.id
}

/**
 * Builds a complete tenant: organization, workspace, an AI Workspace conversation, an owner,
 * a member, and an outsider who belongs to nothing.
 */
export async function createTenant(label: string): Promise<TenantFixture> {
  const ownerId = await createUser(`${label}Owner`)
  const memberId = await createUser(`${label}Member`)
  const outsiderId = await createUser(`${label}Outsider`)

  const organization = await prisma.organization.create({
    data: { name: label, slug: `${label.toLowerCase()}-${uid()}`, createdById: ownerId },
    select: { id: true },
  })

  await prisma.organizationMember.createMany({
    data: [
      { organizationId: organization.id, userId: ownerId, role: 'OWNER' },
      { organizationId: organization.id, userId: memberId, role: 'MEMBER' },
    ],
  })

  const workspace = await prisma.workspace.create({
    data: {
      organizationId: organization.id,
      name: `${label} Workspace`,
      createdById: ownerId,
      policy: { create: { aiEnabled: true } },
    },
    select: { id: true },
  })

  await prisma.workspaceMember.createMany({
    data: [
      { workspaceId: workspace.id, userId: ownerId, role: 'ADMIN' },
      { workspaceId: workspace.id, userId: memberId, role: 'MEMBER' },
    ],
  })

  const conversation = await prisma.conversation.create({
    data: {
      type: 'GROUP',
      scope: 'ORGANIZATION',
      organizationId: organization.id,
      workspaceId: workspace.id,
      privacyMode: 'AI_WORKSPACE',
      members: {
        create: [{ userId: ownerId }, { userId: memberId }],
      },
    },
    select: { id: true },
  })

  return {
    organizationId: organization.id,
    workspaceId: workspace.id,
    conversationId: conversation.id,
    ownerId,
    memberId,
    outsiderId,
  }
}

/** A personal 1:1 conversation between two users, with no tenant (ADR-0002). */
export async function createPersonalConversation(a: string, b: string): Promise<string> {
  const conversation = await prisma.conversation.create({
    data: {
      type: 'DIRECT',
      scope: 'PERSONAL',
      privacyMode: 'PRIVATE_ROOM',
      members: { create: [{ userId: a }, { userId: b }] },
    },
    select: { id: true },
  })
  return conversation.id
}

/**
 * Removes every row created by the fixtures.
 *
 * Uses `DELETE`, not `TRUNCATE`. `TRUNCATE` takes an ACCESS EXCLUSIVE lock on every named
 * table, so it blocks behind any other connection still holding one — and each spec file opens
 * its own client. That produced a reset that hung for twenty-five seconds and then failed the
 * hook, with the failure landing on whichever test happened to be next rather than on the cause.
 *
 * `DELETE` takes row locks instead and is fast enough at fixture scale. Order matters because
 * it respects foreign keys: personal conversations belong to no organization, so they are
 * removed before the cascades that would otherwise leave them orphaned.
 */
export async function resetDatabase(): Promise<void> {
  await prisma.$transaction([
    prisma.emergencyFlag.deleteMany(),
    // Reports first: they reference both a user and a conversation, and the conversation delete
    // below would otherwise try to null a column on a row that is about to be removed.
    prisma.report.deleteMany(),
    prisma.transactionalOutbox.deleteMany(),
    prisma.auditLog.deleteMany(),
    prisma.aiUsageLedger.deleteMany(),
    // Conversations first: a PERSONAL room has no organization to cascade from.
    prisma.conversation.deleteMany(),
    prisma.workspace.deleteMany(),
    prisma.organization.deleteMany(),
    prisma.platformAdministrator.deleteMany(),
    prisma.user.deleteMany(),
  ])
}
