import { createHmac } from 'node:crypto'
import { createCipheriv, randomBytes } from 'node:crypto'
import { PrismaClient } from '@prisma/client'

/**
 * Development seed.
 *
 * Builds the two real pilot tenants rather than generic fixtures, so the moment migrations
 * finish the application can be exercised against the workflows it actually has to support:
 * ASKI's export and international partnership team, and Starfindo's industry programme and
 * business matching team.
 *
 * Idempotent: safe to run repeatedly.
 */

const prisma = new PrismaClient()

const DOMAIN = 'willow:contact-discovery:v1'
const LOOKUP_KEY = process.env.CONTACT_LOOKUP_KEY
const ENCRYPTION_KEY = process.env.PHONE_ENCRYPTION_KEY
const POLICY_VERSION = process.env.CONSENT_POLICY_VERSION ?? '2026-08-28.1'

if (!LOOKUP_KEY || !ENCRYPTION_KEY) {
  throw new Error(
    'CONTACT_LOOKUP_KEY and PHONE_ENCRYPTION_KEY must be set. Copy .env.example to .env.',
  )
}

/** Mirrors PhoneService exactly — the seed must produce digests the API can match. */
function lookupHash(phoneE164: string): string {
  return createHmac('sha256', LOOKUP_KEY!).update(`${DOMAIN}:${phoneE164}`, 'utf8').digest('hex')
}

function encryptPhone(phoneE164: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(ENCRYPTION_KEY!, 'base64'), iv)
  const ciphertext = Buffer.concat([cipher.update(phoneE164, 'utf8'), cipher.final()])
  return {
    phoneCiphertext: ciphertext.toString('base64'),
    phoneIv: iv.toString('base64'),
    phoneAuthTag: cipher.getAuthTag().toString('base64'),
    encryptionKeyVersion: 1,
    lookupHash: lookupHash(phoneE164),
    lookupKeyVersion: 1,
  }
}

interface Person {
  phone: string
  name: string
  username: string
  bio: string
  language: string
  timezone: string
}

const ASKI: Person[] = [
  { phone: '+6281100000001', name: 'Alya Rahmawati', username: 'alya', bio: 'Ekspor & Kemitraan Internasional', language: 'id', timezone: 'Asia/Jakarta' },
  { phone: '+6281100000002', name: 'Budi Santoso', username: 'budi', bio: 'Dokumen & Sertifikasi', language: 'id', timezone: 'Asia/Jakarta' },
  { phone: '+6281100000003', name: 'Citra Dewi', username: 'citra', bio: 'Operasional Event', language: 'id', timezone: 'Asia/Jakarta' },
  { phone: '+6581100000004', name: 'Daniel Tan', username: 'daniel', bio: 'Buyer Relations, Singapore', language: 'en', timezone: 'Asia/Singapore' },
]

const STARFINDO: Person[] = [
  { phone: '+6281200000001', name: 'Eka Putri', username: 'eka', bio: 'Program Industri', language: 'id', timezone: 'Asia/Jakarta' },
  { phone: '+6281200000002', name: 'Fajar Nugroho', username: 'fajar', bio: 'Business Matching', language: 'id', timezone: 'Asia/Jakarta' },
  { phone: '+6281200000003', name: 'Gita Larasati', username: 'gita', bio: 'Startup Curation', language: 'id', timezone: 'Asia/Jakarta' },
  { phone: '+6281200000004', name: 'Hendra Wijaya', username: 'hendra', bio: 'Partnership', language: 'id', timezone: 'Asia/Jakarta' },
]

async function upsertPerson(person: Person): Promise<string> {
  const hash = lookupHash(person.phone)

  const existing = await prisma.userPhone.findUnique({
    where: { lookupHash: hash },
    select: { userId: true },
  })

  if (existing) {
    await prisma.user.update({
      where: { id: existing.userId },
      data: { displayName: person.name, bio: person.bio },
    })
    return existing.userId
  }

  const user = await prisma.user.create({
    data: {
      displayName: person.name,
      username: person.username,
      bio: person.bio,
      language: person.language,
      timezone: person.timezone,
      privacy: { create: {} },
      phone: {
        create: { ...encryptPhone(person.phone), verificationState: 'VERIFIED', verifiedAt: new Date() },
      },
      matchConsents: { create: { scope: 'CONTACT_DISCOVERY', policyVersion: POLICY_VERSION } },
    },
    select: { id: true },
  })

  return user.id
}

async function seedTenant(
  name: string,
  slug: string,
  workspaceName: string,
  people: Person[],
  privacyMode: 'AI_WORKSPACE' | 'PRIVATE_ROOM',
): Promise<void> {
  const userIds: string[] = []
  for (const person of people) userIds.push(await upsertPerson(person))

  const ownerId = userIds[0]
  if (!ownerId) throw new Error(`${name} has no members`)

  const organization = await prisma.organization.upsert({
    where: { slug },
    create: { name, slug, createdById: ownerId },
    update: { name },
    select: { id: true },
  })

  for (const [index, userId] of userIds.entries()) {
    await prisma.organizationMember.upsert({
      where: { organizationId_userId: { organizationId: organization.id, userId } },
      create: { organizationId: organization.id, userId, role: index === 0 ? 'OWNER' : 'MEMBER' },
      update: {},
    })
  }

  const existingWorkspace = await prisma.workspace.findFirst({
    where: { organizationId: organization.id, name: workspaceName },
    select: { id: true },
  })

  const workspace =
    existingWorkspace ??
    (await prisma.workspace.create({
      data: {
        organizationId: organization.id,
        name: workspaceName,
        createdById: ownerId,
        policy: { create: { aiEnabled: privacyMode === 'AI_WORKSPACE' } },
      },
      select: { id: true },
    }))

  for (const [index, userId] of userIds.entries()) {
    await prisma.workspaceMember.upsert({
      where: { workspaceId_userId: { workspaceId: workspace.id, userId } },
      // WorkspaceRole has no OWNER — organization ownership is a separate scope (ADR-0002).
      create: { workspaceId: workspace.id, userId, role: index === 0 ? 'ADMIN' : 'MEMBER' },
      update: {},
    })
  }

  const existingConversation = await prisma.conversation.findFirst({
    where: { workspaceId: workspace.id },
    select: { id: true },
  })

  if (!existingConversation) {
    await prisma.conversation.create({
      data: {
        type: 'GROUP',
        scope: 'ORGANIZATION',
        organizationId: organization.id,
        workspaceId: workspace.id,
        privacyMode,
        members: { create: userIds.map((userId) => ({ userId })) },
        group: { create: { name: workspaceName, createdById: ownerId } },
      },
    })
  }

  console.log(`  ${name}: ${userIds.length} members, workspace "${workspaceName}" (${privacyMode})`)
}

async function main(): Promise<void> {
  console.log('Seeding Willow pilot tenants…\n')

  await seedTenant(
    'DPP ASKI',
    'aski',
    'Ekspor & Kemitraan Internasional',
    ASKI,
    'AI_WORKSPACE',
  )

  await seedTenant(
    'Starfindo',
    'starfindo',
    'Program Industri & Business Matching 2026–2029',
    STARFINDO,
    'AI_WORKSPACE',
  )

  // A personal 1:1 across the two organizations. It has no tenant, AI is off, and no
  // organization administrator can reach it (ADR-0002).
  const alya = await prisma.userPhone.findUnique({
    where: { lookupHash: lookupHash('+6281100000001') },
    select: { userId: true },
  })
  const eka = await prisma.userPhone.findUnique({
    where: { lookupHash: lookupHash('+6281200000001') },
    select: { userId: true },
  })

  if (alya && eka) {
    const existing = await prisma.conversation.findFirst({
      where: { scope: 'PERSONAL' },
      select: { id: true },
    })
    if (!existing) {
      await prisma.conversation.create({
        data: {
          type: 'DIRECT',
          scope: 'PERSONAL',
          privacyMode: 'PRIVATE_ROOM',
          members: { create: [{ userId: alya.userId }, { userId: eka.userId }] },
        },
      })
      console.log('  Personal 1:1 between Alya and Eka (no tenant, AI off)')
    }
  }

  console.log('\nSeed complete. Sign in with any of these numbers:\n')
  for (const person of [...ASKI, ...STARFINDO]) {
    console.log(`  ${person.phone}  ${person.name}`)
  }
  console.log('\nOTP_PROVIDER=console prints the code to the API log.')
}

main()
  .catch((error: unknown) => {
    console.error('Seed failed:', error)
    process.exitCode = 1
  })
  .finally(() => {
    void prisma.$disconnect()
  })
