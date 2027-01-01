import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ExecutionContext } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { randomUUID } from 'node:crypto'
import { env } from '@willow/config'
import { PrivacyService } from '../src/privacy/privacy.service'
import { AuthGuard } from '../src/auth/auth.guard'
import { TokenService } from '../src/auth/token.service'
import { PhoneService } from '../src/auth/phone.service'
import { UsersService } from '../src/users/users.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import { sha256 } from '../src/common/crypto'
import { createPersonalConversation, createUser, prisma, resetDatabase } from './fixtures'

/**
 * `P-11` — account deletion and data export. **HIGH**, M4, §5.1, and until this file `NONE`.
 *
 * Two properties carry the whole feature, and both fail silently if they are wrong:
 *
 *   1. **Deletion is a tombstone, not a row removal.** `ConversationMember.user`, `Contact.owner`
 *      and `Session.user` are all `onDelete: Cascade`, so a hard delete would reach into
 *      conversations other people are still in. The tests for this are the ones that assert what
 *      *survives*: the other participant's membership, and the messages the deleted account sent.
 *   2. **The export states its own limits.** Message bodies are not returned, and `excluded` says
 *      so. The test for that searches the whole serialised document for a distinctive body rather
 *      than checking a field, because a leak would come from somewhere nobody thought to check.
 *
 * The guard tests exist for a specific reason: `AuthGuard` validates the **session** and never
 * looks at `User.deletedAt`. Revoking sessions is therefore load-bearing rather than tidy, and a
 * test that asserted "sessions are revoked" without also proving a real token now fails would not
 * have proven it.
 */

const db = prisma as unknown as PrismaService
const phones = new PhoneService()
const privacy = new PrivacyService(db, phones)
const users = new UsersService(db, phones)

const tokens = new TokenService(
  db,
  new JwtService({
    secret: env().JWT_SECRET,
    signOptions: { issuer: 'willow', audience: 'willow-app' },
    verifyOptions: { issuer: 'willow', audience: 'willow-app' },
  }),
)

const guard = new AuthGuard(tokens, db)

/** The shape `AuthGuard.canActivate` actually reads. */
function bearerContext(accessToken: string): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ headers: { authorization: `Bearer ${accessToken}` } }),
    }),
  } as unknown as ExecutionContext
}

/** Distinctive enough that finding it anywhere in a document is unambiguous. */
const SENT_SECRET = 'the-message-that-must-not-appear-in-an-export'
const RECEIVED_SECRET = 'and-neither-must-this-one-from-the-other-person'

let phoneSeq = 0
const nextPhone = () => `+6281234${String(phoneSeq++).padStart(4, '0')}`

interface Account {
  userId: string
  phoneE164: string
  sessionId: string
  accessToken: string
  pushToken: string
}

/** An account in the state a real one is in: a verified number, a device, and a live session. */
async function createAccount(name: string): Promise<Account> {
  const userId = await createUser(name)
  const phoneE164 = nextPhone()
  const pushToken = `push-${randomUUID()}`

  await prisma.userPhone.create({
    data: { userId, verificationState: 'VERIFIED', verifiedAt: new Date(), ...phones.toUserPhoneFields(phoneE164) },
  })

  const device = await prisma.device.create({
    data: {
      userId,
      installationId: randomUUID(),
      platform: 'ios',
      model: 'iPhone 15',
      osVersion: '17.4',
      appVersion: '0.1.0',
      pushToken,
    },
    select: { id: true },
  })

  const session = await prisma.session.create({
    data: {
      userId,
      deviceId: device.id,
      // A placeholder. `tokens.issue` overwrites it with the hash of the token it mints.
      refreshTokenHash: sha256(randomUUID()),
      expiresAt: new Date(Date.now() + 86_400_000),
    },
    select: { id: true },
  })

  const { accessToken } = await tokens.issue(userId, session.id)

  return { userId, phoneE164, sessionId: session.id, accessToken, pushToken }
}

/** A message from `senderId` into `conversationId`, with a body worth searching for. */
async function sendMessage(conversationId: string, senderId: string, seq: number, body: string) {
  return prisma.message.create({
    data: {
      conversationId,
      senderId,
      seq,
      clientMessageId: randomUUID(),
      type: 'TEXT',
      body,
    },
    select: { id: true, body: true, senderId: true },
  })
}

const notFound = async (promise: Promise<unknown>) => {
  const error = await promise.catch((thrown: unknown) => thrown as { code?: string })
  return (error as { code?: string })?.code
}

beforeAll(async () => {
  await resetDatabase()
})

afterAll(async () => {
  await resetDatabase()
  await prisma.$disconnect()
})

describe('P-11 — deleting an account destroys the personal data on it', () => {
  it('redacts the profile and leaves a tombstone rather than removing the row', async () => {
    const account = await createAccount('Redact')

    await prisma.user.update({
      where: { id: account.userId },
      data: {
        bio: 'Lives in Berlin',
        photoUrl: 'https://cdn.example.test/photo.jpg',
        timezone: 'Europe/Berlin',
        language: 'id',
      },
    })

    await privacy.deleteAccount(account.userId)

    const row = await prisma.user.findUniqueOrThrow({ where: { id: account.userId } })

    expect(row.displayName).toBe('Deleted account')
    expect(row.username).toBeNull()
    expect(row.photoUrl).toBeNull()
    expect(row.bio).toBeNull()
    expect(row.timezone).toBe('Asia/Jakarta')
    expect(row.language).toBe('en')
    expect(row.isOnline).toBe(false)
    expect(row.lastSeenAt).toBeNull()
    expect(row.deletedAt).not.toBeNull()

    // The row itself survives, and it must: a message someone else holds keeps `sender_id`
    // pointing here, so it renders as a deleted account instead of a broken reference.
    expect(row.id).toBe(account.userId)
  })

  it('destroys the phone row, which releases the number to register again', async () => {
    const account = await createAccount('Phone')
    const { hash } = phones.hash(account.phoneE164)

    await privacy.deleteAccount(account.userId)

    expect(await prisma.userPhone.findUnique({ where: { lookupHash: hash } })).toBeNull()

    // The real consequence, and the one worth asserting: the unique `lookup_hash` is free, so the
    // same number can register as a new account. A deletion that redacted the row but kept it
    // would leave the person permanently unable to sign up with their own number.
    const successor = await createUser('PhoneSuccessor')
    await expect(
      prisma.userPhone.create({
        data: { userId: successor, ...phones.toUserPhoneFields(account.phoneE164) },
      }),
    ).resolves.toBeTruthy()
  })

  it('revokes every session and device, so a token that worked stops working', async () => {
    const account = await createAccount('Session')

    // The control. Without this the test could pass because the token was never valid.
    await expect(guard.canActivate(bearerContext(account.accessToken))).resolves.toBe(true)

    await privacy.deleteAccount(account.userId)

    let code: string | undefined
    try {
      await guard.canActivate(bearerContext(account.accessToken))
      // Reaching this line means the guard let a revoked session through.
      code = 'ALLOWED'
    } catch (thrown) {
      code = (thrown as { code?: string }).code
    }

    // `UNAUTHENTICATED`, not a 403: the session is gone, so the client's only correct move is to
    // sign in again rather than to retry.
    expect(code).toBe('UNAUTHENTICATED')

    expect(await prisma.session.count({ where: { userId: account.userId, revokedAt: null } })).toBe(0)
    expect(await prisma.device.count({ where: { userId: account.userId } })).toBe(0)
  })

  it('removes operator authority, the personal inbox and device-level preferences', async () => {
    const account = await createAccount('Operator')

    await prisma.platformAdministrator.create({
      data: { userId: account.userId, role: 'PLATFORM_ADMIN' },
    })
    await prisma.notification.create({
      data: { userId: account.userId, type: 'MESSAGE', title: 'New message', body: 'From someone' },
    })
    await prisma.notificationSetting.create({ data: { userId: account.userId, messagesEnabled: false } })
    await prisma.userPrivacySettings.create({ data: { userId: account.userId, discoverableByContacts: false } })
    await prisma.contactMatchConsent.create({
      data: { userId: account.userId, scope: 'CONTACT_DISCOVERY', policyVersion: 'v1' },
    })

    const result = await privacy.deleteAccount(account.userId)

    expect(await prisma.platformAdministrator.count({ where: { userId: account.userId } })).toBe(0)
    expect(await prisma.notification.count({ where: { userId: account.userId } })).toBe(0)
    expect(await prisma.notificationSetting.count({ where: { userId: account.userId } })).toBe(0)
    expect(await prisma.userPrivacySettings.count({ where: { userId: account.userId } })).toBe(0)
    expect(
      await prisma.contactMatchConsent.count({ where: { userId: account.userId, revokedAt: null } }),
    ).toBe(0)

    // Counts come back so a client can confirm the effect rather than assume it.
    expect(result.destroyed.administratorRoles).toBe(1)
    expect(result.destroyed.notifications).toBe(1)
  })

  it('audits the deletion with counts, never with content', async () => {
    const account = await createAccount('Audited')

    await privacy.deleteAccount(account.userId)

    const entries = await prisma.auditLog.findMany({
      where: { subjectType: 'user', subjectId: account.userId },
    })

    expect(entries).toHaveLength(1)
    expect(entries[0]?.action).toBe('account.deleted')
    expect(entries[0]?.actorId).toBe(account.userId)
  })

  it('refuses a second deletion instead of resurrecting state', async () => {
    const account = await createAccount('Twice')

    await privacy.deleteAccount(account.userId)

    // `NOT_FOUND` rather than success: the endpoint is guarded by a session that no longer exists,
    // so reaching it at all means something is wrong, and a silent 200 would hide that.
    expect(await notFound(privacy.deleteAccount(account.userId))).toBe('NOT_FOUND')
  })

  it('makes the account invisible to its own profile read', async () => {
    const account = await createAccount('Invisible')

    await privacy.deleteAccount(account.userId)

    expect(await notFound(users.getMe(account.userId))).toBe('NOT_FOUND')
  })
})

describe('P-11 — what deletion must not destroy', () => {
  it('keeps the messages it sent and the other participant’s membership', async () => {
    const account = await createAccount('Sender')
    const recipientId = await createUser('Recipient')
    const conversationId = await createPersonalConversation(account.userId, recipientId)

    const first = await sendMessage(conversationId, account.userId, 1, SENT_SECRET)
    const second = await sendMessage(conversationId, account.userId, 2, 'a second one')

    await privacy.deleteAccount(account.userId)

    // The conversation and the other member are untouched. This is the assertion that a hard
    // delete would break: `ConversationMember.user` cascades, so removing the row would take one
    // person's account out of another person's history.
    expect(await prisma.conversation.findUnique({ where: { id: conversationId } })).not.toBeNull()

    const memberships = await prisma.conversationMember.findMany({ where: { conversationId } })
    const recipient = memberships.find((row) => row.userId === recipientId)
    const deleted = memberships.find((row) => row.userId === account.userId)

    expect(recipient?.leftAt).toBeNull()
    expect(deleted?.leftAt).not.toBeNull()

    // The message keeps its body and its sender id, so the recipient still reads what was said to
    // them and sees who it came from — a tombstoned account rather than an anonymous one.
    const surviving = await prisma.message.findUniqueOrThrow({ where: { id: first.id } })
    expect(surviving.body).toBe(SENT_SECRET)
    expect(surviving.senderId).toBe(account.userId)

    expect(await prisma.message.count({ where: { conversationId } })).toBe(2)
    expect(second.senderId).toBe(account.userId)
  })

  it('un-matches other people’s contacts that pointed at the deleted account', async () => {
    const account = await createAccount('Matched')
    const ownerId = await createUser('AddressBook')
    const { hash } = phones.hash(account.phoneE164)

    await prisma.contact.create({
      data: { ownerId, phoneHash: hash, matchedUserId: account.userId, localName: 'A friend' },
    })

    await privacy.deleteAccount(account.userId)

    // The row survives because it is the *owner's* address book, but the match is cleared. Left in
    // place it would bind the number to a tombstone forever, and the contact would never re-match
    // if the same number registered again — re-registering creates a new user row.
    const contact = await prisma.contact.findFirstOrThrow({ where: { ownerId, phoneHash: hash } })
    expect(contact.localName).toBe('A friend')
    expect(contact.matchedUserId).toBeNull()
  })

  it('ends workspace and conversation membership without ending the workspace', async () => {
    const account = await createAccount('Member')
    const ownerId = await createUser('WorkspaceOwner')

    const organization = await prisma.organization.create({
      data: { name: 'Departure', slug: `departure-${randomUUID().slice(0, 8)}`, createdById: ownerId },
      select: { id: true },
    })
    const workspace = await prisma.workspace.create({
      data: { organizationId: organization.id, name: 'Departure', createdById: ownerId },
      select: { id: true },
    })
    await prisma.workspaceMember.create({
      data: { workspaceId: workspace.id, userId: account.userId, role: 'MEMBER' },
    })

    await privacy.deleteAccount(account.userId)

    const membership = await prisma.workspaceMember.findFirstOrThrow({
      where: { workspaceId: workspace.id, userId: account.userId },
    })

    expect(membership.removedAt).not.toBeNull()
    expect(await prisma.workspace.findUnique({ where: { id: workspace.id } })).not.toBeNull()
  })
})

describe('P-11 — the export describes the account without disclosing it', () => {
  it('names message bodies as excluded, and they do not appear anywhere in the document', async () => {
    const account = await createAccount('Exporter')
    const otherId = await createUser('OtherParticipantNamedDistinctively')
    const conversationId = await createPersonalConversation(account.userId, otherId)

    await sendMessage(conversationId, account.userId, 1, SENT_SECRET)
    await sendMessage(conversationId, otherId, 2, RECEIVED_SECRET)

    const document = await privacy.exportAccount(account.userId)
    const serialised = JSON.stringify(document)

    // Searched across the whole document rather than at a known field. A leak would come from
    // somewhere nobody thought to check, including a future column.
    expect(serialised).not.toContain(SENT_SECRET)
    expect(serialised).not.toContain(RECEIVED_SECRET)

    // The other participant is not described at all, not merely their message.
    expect(serialised).not.toContain('OtherParticipantNamedDistinctively')

    const excluded = document.excluded.map((entry) => entry.what)
    expect(excluded).toContain('Message bodies')
    expect(document.excluded.every((entry) => entry.why.length > 40)).toBe(true)
  })

  it('returns the account’s own number in the clear, which is what portability means', async () => {
    const account = await createAccount('Reachable')

    const document = await privacy.exportAccount(account.userId)

    expect(document.subject.phoneE164).toBe(account.phoneE164)
    expect(document.subject.id).toBe(account.userId)
  })

  it('counts what was sent without saying what was said', async () => {
    const account = await createAccount('Counter')
    const otherId = await createUser('CounterOther')
    const conversationId = await createPersonalConversation(account.userId, otherId)

    await sendMessage(conversationId, account.userId, 1, 'first')
    await sendMessage(conversationId, account.userId, 2, 'second')

    const document = await privacy.exportAccount(account.userId)
    const activity = document.messageActivity.find((row) => row.conversationId === conversationId)

    expect(activity?.sent).toBe(2)
    expect(activity?.firstSentAt).not.toBeNull()
    expect(activity?.lastSentAt).not.toBeNull()
  })

  it('reports a push token as a flag rather than as a capability', async () => {
    const account = await createAccount('Pushed')

    const document = await privacy.exportAccount(account.userId)

    expect(document.devices).toHaveLength(1)
    expect(document.devices[0]?.hasPushToken).toBe(true)
    // The token itself would let anyone holding the exported file send to that device, so it is
    // reported and not returned.
    expect(JSON.stringify(document)).not.toContain(account.pushToken)
  })

  it('describes an empty account without failing on it', async () => {
    const userId = await createUser('Empty')

    const document = await privacy.exportAccount(userId)

    expect(document.subject.username).not.toBeNull()
    expect(document.subject.phoneE164).toBe('')
    expect(document.devices).toEqual([])
    expect(document.sessions).toEqual([])
    expect(document.contacts).toEqual([])
    expect(document.conversations).toEqual([])
    expect(document.messageActivity).toEqual([])
    expect(document.excluded.length).toBeGreaterThan(0)
  })

  it('audits that a copy left the service', async () => {
    const account = await createAccount('Copy')

    await privacy.exportAccount(account.userId)

    const entries = await prisma.auditLog.findMany({
      where: { subjectType: 'user', subjectId: account.userId, action: 'account.exported' },
    })

    expect(entries).toHaveLength(1)
    expect(entries[0]?.actorId).toBe(account.userId)
  })

  it('refuses to export a deleted account', async () => {
    const account = await createAccount('Gone')

    await privacy.deleteAccount(account.userId)

    expect(await notFound(privacy.exportAccount(account.userId))).toBe('NOT_FOUND')
  })
})
