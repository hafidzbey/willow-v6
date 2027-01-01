import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import type { Request } from 'express'
import type { AuthContext } from '../src/auth/current-user.decorator'
import type { RateLimitService } from '../src/auth/rate-limit.service'
import { ContactsController } from '../src/contacts/contacts.controller'
import { ContactsService } from '../src/contacts/contacts.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import { unlimitedRateLimit, createUser, prisma, resetDatabase } from './fixtures'

/**
 * The installation id the controller reads off the session's device row, which `match` now meters as
 * well as the account (ADR-0005). One constant is enough here: these cases are about consent,
 * blocking and the last-seen stamp, the limiter is unlimited, and the device budget has its own
 * file.
 */
const INSTALLATION = 'spec-contacts-device'

/**
 * Contact discovery against the database (§6.1 P0, ADR-0005).
 *
 * Three settings decide whether a match may be returned — the subject's discoverability, the
 * caller's block, and the subject's field privacy — and each of them was obeyed on one discovery
 * path and ignored on another (#53, #54). These are the cheap checks that run in `pnpm test`; the
 * HTTP surface is driven for real by `test/e2e/contact-discovery.e2e.mjs`.
 *
 * The digests here are just distinct 64-character strings: the service receives hashes, not
 * numbers, and computing a real peppered digest needs the key the harness reads from `.env`.
 */
describe('contact discovery', () => {
  const db = prisma as unknown as PrismaService
  const contacts = new ContactsService(db, unlimitedRateLimit)

  const digestOf = (label: string) => createHash('sha256').update(`spec:${label}`).digest('hex')

  interface Account {
    id: string
    digest: string
  }

  /** A registered account with one phone row, so a digest can resolve to it. */
  async function account(
    label: string,
    settings: { discoverable?: boolean; lastSeenVisibility?: 'EVERYONE' | 'CONTACTS' | 'NOBODY' } = {},
  ): Promise<Account> {
    const id = await createUser(label)
    const digest = digestOf(`${label}-${id}`)

    await prisma.userPhone.create({
      data: {
        userId: id,
        phoneCiphertext: 'a'.repeat(32),
        phoneIv: 'b'.repeat(16),
        phoneAuthTag: 'c'.repeat(16),
        lookupHash: digest,
        verificationState: 'VERIFIED',
      },
    })

    await prisma.userPrivacySettings.create({
      data: {
        userId: id,
        discoverableByContacts: settings.discoverable ?? true,
        lastSeenVisibility: settings.lastSeenVisibility ?? 'EVERYONE',
      },
    })

    return { id, digest }
  }

  /** The subject has the viewer saved: the relationship `CONTACTS` names. */
  const subjectSaves = (subjectId: string, viewerId: string, digest: string) =>
    prisma.contact.create({
      data: { ownerId: subjectId, phoneHash: digest, matchedUserId: viewerId },
    })

  beforeEach(async () => {
    await resetDatabase()
  })

  afterAll(async () => {
    await resetDatabase()
  })

  it('matches a registered digest, and names the account it resolves to', async () => {
    const caller = await account('Caller')
    const subject = await account('Subject')

    await contacts.grantConsent(caller.id)
    const matches = await contacts.match(caller.id, { contacts: [{ phoneHash: subject.digest }] }, INSTALLATION)

    expect(matches).toHaveLength(1)
    expect(matches[0]?.user.id).toBe(subject.id)
  })

  it('refuses to match without consent, and stores nothing', async () => {
    const caller = await account('Caller')
    const subject = await account('Subject')

    await expect(
      contacts.match(caller.id, { contacts: [{ phoneHash: subject.digest }] }, INSTALLATION),
    ).rejects.toMatchObject({ code: 'CONSENT_REQUIRED' })

    expect(await prisma.contact.count({ where: { ownerId: caller.id } })).toBe(0)
  })

  it('hides last-seen where the subject restricted it, and shows it where they did not', async () => {
    const caller = await account('Caller')
    const hidden = await account('Hidden', { lastSeenVisibility: 'NOBODY' })
    const shown = await account('Shown', { lastSeenVisibility: 'EVERYONE' })

    await prisma.user.update({
      where: { id: hidden.id },
      data: { lastSeenAt: new Date(), isOnline: true },
    })
    await prisma.user.update({
      where: { id: shown.id },
      data: { lastSeenAt: new Date(), isOnline: true },
    })

    await contacts.grantConsent(caller.id)
    const matches = await contacts.match(caller.id, {
      contacts: [{ phoneHash: hidden.digest }, { phoneHash: shown.digest }],
    }, INSTALLATION)

    const byId = new Map(matches.map((match) => [match.user.id, match.user]))
    expect(byId.get(hidden.id)?.lastSeenAt).toBeNull()
    expect(byId.get(hidden.id)?.isOnline).toBe(false)
    // The other half of the clause: the same call does return a timestamp when it may.
    expect(byId.get(shown.id)?.lastSeenAt).not.toBeNull()
    expect(byId.get(shown.id)?.isOnline).toBe(true)
  })

  it('reads CONTACTS as "the subject has the viewer saved", not the other way round', async () => {
    const caller = await account('Caller')
    const subject = await account('Subject', { lastSeenVisibility: 'CONTACTS' })

    // Set before the first call, so the clause reads the setting and not a field nobody writes.
    await prisma.user.update({ where: { id: subject.id }, data: { lastSeenAt: new Date() } })

    // The caller has the subject saved. That is not what CONTACTS names, and it must not be enough.
    await subjectSaves(caller.id, subject.id, digestOf('caller-knows-subject'))

    await contacts.grantConsent(caller.id)
    const before = await contacts.match(caller.id, { contacts: [{ phoneHash: subject.digest }] }, INSTALLATION)
    expect(before[0]?.user.lastSeenAt).toBeNull()

    await subjectSaves(subject.id, caller.id, caller.digest)

    const after = await contacts.match(caller.id, { contacts: [{ phoneHash: subject.digest }] }, INSTALLATION)
    expect(after[0]?.user.lastSeenAt).not.toBeNull()
  })

  it('returns nobody the caller blocked, or who blocked the caller', async () => {
    const caller = await account('Caller')
    const blocked = await account('Blocked')
    const blocker = await account('Blocker')

    await contacts.grantConsent(caller.id)
    await contacts.block(caller.id, blocked.id)
    await contacts.block(blocker.id, caller.id)

    const matches = await contacts.match(caller.id, {
      contacts: [{ phoneHash: blocked.digest }, { phoneHash: blocker.digest }],
    }, INSTALLATION)
    expect(matches).toEqual([])

    await contacts.unblock(caller.id, blocked.id)
    const after = await contacts.match(caller.id, { contacts: [{ phoneHash: blocked.digest }] }, INSTALLATION)
    expect(after.map((match) => match.user.id)).toEqual([blocked.id])
  })

  it('lists a match, then stops listing it when the subject turns discovery off, without losing the row', async () => {
    const caller = await account('Caller')
    const subject = await account('Subject')

    await contacts.grantConsent(caller.id)
    await contacts.match(caller.id, { contacts: [{ phoneHash: subject.digest }] }, INSTALLATION)
    expect((await contacts.listMatched(caller.id)).map((match) => match.user.id)).toEqual([subject.id])

    await prisma.userPrivacySettings.update({
      where: { userId: subject.id },
      data: { discoverableByContacts: false },
    })

    expect(await contacts.listMatched(caller.id)).toEqual([])
    // The address-book row survives: re-enabling shows the person again without a re-upload.
    expect(await prisma.contact.count({ where: { ownerId: caller.id } })).toBe(1)

    await prisma.userPrivacySettings.update({
      where: { userId: subject.id },
      data: { discoverableByContacts: true },
    })
    expect((await contacts.listMatched(caller.id)).map((match) => match.user.id)).toEqual([subject.id])
  })

  it('stops listing a match when either side blocks, and lists it again after unblocking', async () => {
    const caller = await account('Caller')
    const subject = await account('Subject')

    await contacts.grantConsent(caller.id)
    await contacts.match(caller.id, { contacts: [{ phoneHash: subject.digest }] }, INSTALLATION)
    expect(await contacts.listMatched(caller.id)).toHaveLength(1)

    await contacts.block(subject.id, caller.id)
    expect(await contacts.listMatched(caller.id)).toEqual([])

    await contacts.unblock(subject.id, caller.id)
    expect((await contacts.listMatched(caller.id)).map((match) => match.user.id)).toEqual([subject.id])
  })

  it('revoking deletes the uploaded rows and refuses matching afterwards', async () => {
    const caller = await account('Caller')
    const subject = await account('Subject')

    await contacts.grantConsent(caller.id)
    await contacts.match(caller.id, { contacts: [{ phoneHash: subject.digest }] }, INSTALLATION)

    expect(await contacts.revokeConsent(caller.id)).toEqual({ deletedContacts: 1 })
    expect(await prisma.contact.count({ where: { ownerId: caller.id } })).toBe(0)
    expect(await contacts.hasActiveConsent(caller.id)).toBe(false)
    await expect(
      contacts.match(caller.id, { contacts: [{ phoneHash: subject.digest }] }, INSTALLATION),
    ).rejects.toMatchObject({ code: 'CONSENT_REQUIRED' })
  })

  it('meters contact matching by normalized client IP across distinct accounts and devices (#57)', async () => {
    const counts = new Map<string, number>()
    const ipLimiter = {
      consume: async (key: string, limit: number, windowSeconds: number) => {
        const cap = key.startsWith('discovery:ip:') ? 2 : limit
        const next = (counts.get(key) ?? 0) + 1
        counts.set(key, next)
        return {
          allowed: next <= cap,
          remaining: Math.max(0, cap - next),
          retryAfterSeconds: next <= cap ? 0 : windowSeconds,
        }
      },
    } as unknown as RateLimitService

    const ipMeteredContacts = new ContactsService(db, ipLimiter)
    const controller = new ContactsController(ipMeteredContacts)

    const userA = await account('IpUserA')
    const userB = await account('IpUserB')
    const userC = await account('IpUserC')
    await ipMeteredContacts.grantConsent(userA.id)
    await ipMeteredContacts.grantConsent(userB.id)
    await ipMeteredContacts.grantConsent(userC.id)

    const reqFor = (ip: string) => ({ ip }) as unknown as Request
    const authFor = (userId: string, installationId: string) =>
      ({
        userId,
        sessionId: `session-${userId}`,
        installationId,
      }) as unknown as AuthContext

    // First two calls from distinct accounts & devices share one IP (including IPv4-mapped IPv6).
    await controller.match(
      authFor(userA.id, 'device-a'),
      { contacts: [{ phoneHash: digestOf('a') }] },
      reqFor('203.0.113.10'),
    )
    await controller.match(
      authFor(userB.id, 'device-b'),
      { contacts: [{ phoneHash: digestOf('b') }] },
      reqFor('::ffff:203.0.113.10'),
    )

    // Third call from a brand-new account and device on the same IP is refused.
    await expect(
      controller.match(
        authFor(userC.id, 'device-c'),
        { contacts: [{ phoneHash: digestOf('c') }] },
        reqFor('203.0.113.10'),
      ),
    ).rejects.toMatchObject({ code: 'RATE_LIMITED' })

    // Same third account and device from a different IP succeeds.
    await expect(
      controller.match(
        authFor(userC.id, 'device-c'),
        { contacts: [{ phoneHash: digestOf('c') }] },
        reqFor('198.51.100.77'),
      ),
    ).resolves.toEqual([])
  })
})
