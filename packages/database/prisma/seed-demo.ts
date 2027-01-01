import { createHmac, createCipheriv, randomBytes } from 'node:crypto'
import { PrismaClient, type Prisma } from '@prisma/client'

/**
 * Demo data for the chat client (mobile).
 *
 * Creates the third and fourth demo accounts, a DIRECT conversation between them, and a GROUP
 * with a title and three members. The rows are written the way the API writes them, so the
 * client's unread counts and gap detection stay correct:
 *
 *   - `last_seq` equals the highest message `seq`,
 *   - `last_message_at` equals the newest message's `created_at`,
 *   - a group gets its `groups` row and a `conversation_events` CREATED entry at seq 0.
 *
 * Two accounts already exist from the integrator's rig — +6281100001 "Penguji APK" and
 * +6281100002 "Kawan Demo" — plus their DIRECT conversation. This seeder never modifies those
 * rows. It only adds a new membership row for "Penguji APK" in the demo group so the tester can
 * open the group from that device as well; the group would otherwise have no third member.
 *
 * Idempotent: users are upserted on the phone lookup hash, conversations carry fixed ids and are
 * created once (skipped when already present).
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

// Fixed ids make the seeder idempotent without guessing "which conversation is the demo one".
const DIRECT_CONVERSATION_ID = 'c1a9e000-0000-4000-8000-000000000001'
const GROUP_CONVERSATION_ID = 'c1a9e000-0000-4000-8000-000000000002'

// Distinct prefixes keep message primary keys globally unique while the per-conversation
// `seq` and `clientMessageId` uniqueness stay intact.
const DIRECT_MESSAGE_ID = 'c1a9e100-0000-4000-8000'
const DIRECT_CLIENT_ID = 'c1a9e200-0000-4000-9000'
const GROUP_MESSAGE_ID = 'c1a9e300-0000-4000-8000'
const GROUP_CLIENT_ID = 'c1a9e400-0000-4000-9000'

/** Deterministic, UUID-shaped string for message ids and clientMessageIds. */
function fixedUuid(prefix: string, n: number): string {
  return `${prefix}-${n.toString(16).padStart(12, '0')}`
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

interface DemoPerson {
  phone: string
  name: string
  username: string
  bio: string
}

const DEMO_PEOPLE: DemoPerson[] = [
  { phone: '+6281311110001', name: 'Rizky Pratama', username: 'rizky', bio: 'Koordinator Booth Pameran' },
  { phone: '+6281311110002', name: 'Sinta Maharani', username: 'sinta', bio: 'Tim Ekspor & Katalog' },
]

// +6281100001 is the integrator's "Penguji APK" account. It is the demo group's third member,
// which keeps the group visible on the tester's existing device without editing that account.
const PENGUJI_APK_PHONE = '+6281100001'

async function upsertPerson(person: DemoPerson): Promise<string> {
  const hash = lookupHash(person.phone)

  const existing = await prisma.userPhone.findUnique({
    where: { lookupHash: hash },
    select: { userId: true },
  })

  if (existing) {
    const holder = await prisma.user.findUnique({
      where: { username: person.username },
      select: { id: true },
    })
    if (holder && holder.id !== existing.userId) {
      await prisma.user.update({ where: { id: holder.id }, data: { username: null } })
    }
    await prisma.user.update({
      where: { id: existing.userId },
      data: { displayName: person.name, username: person.username, bio: person.bio },
    })
    return existing.userId
  }

  // `username` is globally unique, but this seeder only looks the person up by phone. A username
  // already taken by another account (a tester who picked it, an earlier partial run) made
  // `create` fail with P2002 and the whole seed abort — on a seeder that documents itself as
  // idempotent. Release it from the other account rather than colliding or inventing a suffix,
  // because the demo doc tells the tester this exact handle.
  const claimed = await prisma.user.findUnique({
    where: { username: person.username },
    select: { id: true },
  })
  if (claimed) {
    await prisma.user.update({ where: { id: claimed.id }, data: { username: null } })
  }

  const user = await prisma.user.create({
    data: {
      displayName: person.name,
      username: person.username,
      bio: person.bio,
      language: 'id',
      timezone: 'Asia/Jakarta',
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

interface SeedMessage {
  sender: 'rizky' | 'sinta'
  body: string
}

const DIRECT_MESSAGES: SeedMessage[] = [
  { sender: 'rizky', body: 'Halo Sinta, sudah lihat jadwal pameran minggu depan?' },
  { sender: 'sinta', body: 'Halo Rizky! Sudah, tadi pagi aku cek lagi.' },
  { sender: 'rizky', body: 'Bagus. Kamu standby di booth yang mana?' },
  { sender: 'sinta', body: 'Booth B-12, satu area dengan tim ekspor.' },
  { sender: 'rizky', body: 'Sip, nanti aku mampir setelah sesi pembukaan.' },
  { sender: 'sinta', body: 'Oke, aku siapkan katalog dan kartu nama ya.' },
  { sender: 'rizky', body: 'Terima kasih. Sampai jumpa di lokasi.' },
  { sender: 'sinta', body: 'Sampai jumpa, Rizky!' },
]

const GROUP_TITLE = 'Tim Pameran Jakarta'

const GROUP_MESSAGES: SeedMessage[] = [
  { sender: 'rizky', body: 'Selamat datang di grup Tim Pameran Jakarta!' },
  { sender: 'sinta', body: 'Terima kasih Rizky. Aku sudah siapkan daftar booth.' },
  { sender: 'rizky', body: 'Mantap. Tolong bagikan denahnya ke semua anggota.' },
  { sender: 'sinta', body: 'Siap, aku kirim setelah rapat siang ini.' },
]

/** Conversation timestamps: oldest message is `count` minutes ago, newest is now. */
function conversationTimestamps(count: number): { createdAt: Date; lastMessageAt: Date } {
  const start = Date.now() - count * 60_000
  return {
    createdAt: new Date(start),
    lastMessageAt: new Date(start + (count - 1) * 60_000),
  }
}

/**
 * Inserts messages with explicit `seq`, matching MessagesService.send: one row per message with
 * `clientMessageId`, `senderId`, `type: 'TEXT'`, `body` and `createdAt`. Ordering is by `seq`,
 * never by timestamp, so `createdAt` is only wall-clock realism.
 */
async function seedMessages(
  conversationId: string,
  messagePrefix: string,
  clientPrefix: string,
  messages: SeedMessage[],
  rizkyId: string,
  sintaId: string,
  tx: Prisma.TransactionClient,
): Promise<void> {
  const start = Date.now() - messages.length * 60_000

  for (let i = 0; i < messages.length; i++) {
    const message = messages[i]!
    await tx.message.create({
      data: {
        id: fixedUuid(messagePrefix, i + 1),
        conversationId,
        seq: i + 1,
        clientMessageId: fixedUuid(clientPrefix, i + 1),
        senderId: message.sender === 'rizky' ? rizkyId : sintaId,
        type: 'TEXT',
        body: message.body,
        replyToId: null,
        createdAt: new Date(start + i * 60_000),
      },
    })
  }
}

async function seedDirectConversation(rizkyId: string, sintaId: string): Promise<void> {
  const existing = await prisma.conversation.findUnique({
    where: { id: DIRECT_CONVERSATION_ID },
    select: { id: true },
  })

  if (existing) {
    console.log(' DIRECT conversation already present, skipped')
    return
  }

  const { createdAt, lastMessageAt } = conversationTimestamps(DIRECT_MESSAGES.length)

  await prisma.$transaction(async (tx) => {
    await tx.conversation.create({
      data: {
        id: DIRECT_CONVERSATION_ID,
        type: 'DIRECT',
        scope: 'PERSONAL',
        privacyMode: 'PRIVATE_ROOM',
        lastSeq: DIRECT_MESSAGES.length,
        lastMessageAt,
        createdAt,
        members: { create: [{ userId: rizkyId }, { userId: sintaId }] },
      },
    })

    await seedMessages(
      DIRECT_CONVERSATION_ID,
      DIRECT_MESSAGE_ID,
      DIRECT_CLIENT_ID,
      DIRECT_MESSAGES,
      rizkyId,
      sintaId,
      tx,
    )
  })

  console.log(` DIRECT conversation between Rizky and Sinta: ${DIRECT_MESSAGES.length} messages`)
}

async function seedGroupConversation(rizkyId: string, sintaId: string, pengujiId: string): Promise<void> {
  const existing = await prisma.conversation.findUnique({
    where: { id: GROUP_CONVERSATION_ID },
    select: { id: true },
  })

  if (existing) {
    console.log(` GROUP "${GROUP_TITLE}" already present, skipped`)
    return
  }

  const { createdAt, lastMessageAt } = conversationTimestamps(GROUP_MESSAGES.length)

  await prisma.$transaction(async (tx) => {
    await tx.conversation.create({
      data: {
        id: GROUP_CONVERSATION_ID,
        type: 'GROUP',
        scope: 'PERSONAL',
        privacyMode: 'PRIVATE_ROOM',
        lastSeq: GROUP_MESSAGES.length,
        lastMessageAt,
        createdAt,
        members: { create: [{ userId: rizkyId }, { userId: sintaId }, { userId: pengujiId }] },
        group: { create: { name: GROUP_TITLE, createdById: rizkyId } },
      },
    })

    // The API records a CREATED event at seq 0 when it creates a group, before any message.
    await tx.conversationEvent.create({
      data: { conversationId: GROUP_CONVERSATION_ID, seq: 0, kind: 'CREATED', actorId: rizkyId },
    })

    await seedMessages(
      GROUP_CONVERSATION_ID,
      GROUP_MESSAGE_ID,
      GROUP_CLIENT_ID,
      GROUP_MESSAGES,
      rizkyId,
      sintaId,
      tx,
    )
  })

  console.log(` GROUP "${GROUP_TITLE}" with 3 members: ${GROUP_MESSAGES.length} messages`)
}

async function main(): Promise<void> {
  console.log('Seeding Willow chat demo data…\n')

  const rizkyId = await upsertPerson(DEMO_PEOPLE[0]!)
  const sintaId = await upsertPerson(DEMO_PEOPLE[1]!)

  const penguji = await prisma.userPhone.findUnique({
    where: { lookupHash: lookupHash(PENGUJI_APK_PHONE) },
    select: { userId: true },
  })

  if (!penguji) {
    throw new Error(
      `The integrator's ${PENGUJI_APK_PHONE} ("Penguji APK") account was not found. ` +
        'The demo group needs it as its third member, so seed the integrator rig first.',
    )
  }

  await seedDirectConversation(rizkyId, sintaId)
  await seedGroupConversation(rizkyId, sintaId, penguji.userId)

  console.log('\nDemo seed complete. Sign in with any of these numbers:\n')
  for (const person of DEMO_PEOPLE) {
    console.log(`  ${person.phone}  ${person.name}`)
  }
  console.log(`  ${PENGUJI_APK_PHONE}  Penguji APK (integrator account, demo group member)`)
  console.log('\nOTP_PROVIDER=console returns the code in the response as devCode.')
}

main()
  .catch((error: unknown) => {
    console.error('Seed failed:', error)
    process.exitCode = 1
  })
  .finally(() => {
    void prisma.$disconnect()
  })
