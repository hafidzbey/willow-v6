import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { env } from '@willow/config'
import { ContactsService } from '../src/contacts/contacts.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import { unlimitedRateLimit, createUser, prisma, resetDatabase } from './fixtures'

/** The installation `match` meters alongside the account (ADR-0005); the limiter here is unlimited. */
const INSTALLATION = 'spec-consent-device'

/**
 * I-06 and I-07 — contact discovery, and what revocation actually removes. **CRIT**, M1.
 *
 * The matrix defines `DONE` as acceptance criteria met **and** automated evidence passing, and both
 * rows are marked `BUILT` with their evidence column reading `— *none*`. Before this file, nothing in
 * the repository tested any of it: `grep -rn "contact-discovery" apps/api/test/` returned nothing.
 *
 * **Against a real database, deliberately.** These guarantees live in query predicates, not in
 * JavaScript — `privacy: { is: { discoverableByContacts: true } }` is what stops a person who turned
 * discovery off from being returned to anyone, and `contact.deleteMany` is what makes revocation
 * mean something. A mocked Prisma would assert that the code called the mock, which is not the same
 * claim and would pass just as happily if the predicate were deleted.
 *
 * I-07 is the one that matters most: *"revoking discovery deletes match data"* is a promise to the
 * user, and until now a change that stopped deleting would have been invisible — the route would
 * still answer, the consent row would still flip, and the contacts would still be there.
 */

const service = new ContactsService(prisma as unknown as PrismaService, unlimitedRateLimit)

/**
 * A 64-character lowercase hex digest.
 *
 * `phoneHash` must satisfy `/^[a-f0-9]{64}$/` and is `@db.Char(64)` in the database. The service
 * treats the value as opaque — it only ever compares an uploaded digest against a stored one — so a
 * deterministic counter is enough, and computing a real HMAC would make these tests depend on crypto
 * they are not testing. The crypto is covered by `crypto.spec.ts` and `phone-crypto.spec.ts`.
 */
const digest = (n: number): string => n.toString(16).padStart(64, '0')

/** A user who can be found: registered, with a phone row, and discovery left on. */
async function createDiscoverable(name: string, n: number, discoverable = true): Promise<string> {
  const userId = await createUser(name)

  await prisma.userPhone.create({
    data: {
      userId,
      phoneCiphertext: 'test-ciphertext',
      phoneIv: 'test-iv',
      phoneAuthTag: 'test-auth-tag',
      lookupHash: digest(n),
    },
  })

  // Upsert rather than create: whether registration already wrote a settings row is not this file's
  // business, and asserting it here would make the test about the fixture instead of the guarantee.
  await prisma.userPrivacySettings.upsert({
    where: { userId },
    create: { userId, discoverableByContacts: discoverable },
    update: { discoverableByContacts: discoverable },
  })

  return userId
}

const upload = (n: number, localName?: string) => ({
  contacts: [{ phoneHash: digest(n), ...(localName ? { localName } : {}) }],
})

beforeAll(async () => {
  await resetDatabase()
})

afterAll(async () => {
  await resetDatabase()
  await prisma.$disconnect()
})

describe('I-06 — contact discovery requires explicit consent', () => {
  it('refuses to match without consent, and stores nothing', async () => {
    const user = await createUser('NoConsent')
    const other = await createDiscoverable('Other', 900)

    await expect(service.match(user, upload(900), INSTALLATION)).rejects.toMatchObject({
      code: 'CONSENT_REQUIRED',
    })

    // The refusal has to be total. A rejected promise that had already written rows would leak an
    // address book the user never agreed to upload.
    expect(await prisma.contact.count({ where: { ownerId: user } })).toBe(0)
    expect(other).toBeTruthy()
  })

  it('granting consent makes it active, bound to the current policy version', async () => {
    const user = await createUser('Granting')

    expect(await service.hasActiveConsent(user)).toBe(false)

    const consent = await service.grantConsent(user)

    expect(consent.policyVersion).toBe(env().CONSENT_POLICY_VERSION)
    expect(new Date(consent.grantedAt).getTime()).toBeGreaterThan(0)
    expect(await service.hasActiveConsent(user)).toBe(true)
  })

  it('returns a registered contact, carrying the name the uploader gave them', async () => {
    const user = await createUser('Matcher')
    await createDiscoverable('Known', 901)
    await service.grantConsent(user)

    const matches = await service.match(user, upload(901, 'Budi from the office'), INSTALLATION)

    expect(matches).toHaveLength(1)
    expect(matches[0]?.phoneHash).toBe(digest(901))
    expect(matches[0]?.localName).toBe('Budi from the office')
    expect(matches[0]?.user.displayName).toBe('Known')
  })

  it('returns nobody to a user who turned discovery off', async () => {
    const user = await createUser('MatcherOfHidden')
    await createDiscoverable('Hidden', 902, false)
    await service.grantConsent(user)

    // §6.1 P0. The upload succeeds and the digest is stored, but no match comes back: the control
    // belongs to the person being found, not to the person searching.
    expect(await service.match(user, upload(902), INSTALLATION)).toEqual([])
    expect(await prisma.contact.count({ where: { ownerId: user, matchedUserId: { not: null } } })).toBe(0)
  })

  it('never matches the caller against themselves', async () => {
    const user = await createDiscoverable('SelfSearch', 903)
    await service.grantConsent(user)

    expect(await service.match(user, upload(903), INSTALLATION)).toEqual([])
  })

  it('stores an unregistered digest without claiming it as a match', async () => {
    const user = await createUser('MatcherOfUnknown')
    await service.grantConsent(user)

    const matches = await service.match(user, upload(904, 'Not on Willow'), INSTALLATION)

    expect(matches).toEqual([])
    const stored = await prisma.contact.findFirst({ where: { ownerId: user, phoneHash: digest(904) } })
    expect(stored?.matchedUserId).toBeNull()
    // "Matched" means on Willow. An unmatched contact must not appear in the list a client renders.
    expect(await service.listMatched(user)).toEqual([])
  })

  it('replaces the contact set instead of merging it', async () => {
    const user = await createUser('Replacing')
    await service.grantConsent(user)

    await service.match(user, { contacts: [{ phoneHash: digest(905) }, { phoneHash: digest(906) }] }, INSTALLATION)
    expect(await prisma.contact.count({ where: { ownerId: user } })).toBe(2)

    // A contact deleted on the phone has to disappear here. A merge would make the server's copy
    // grow forever and keep matching against numbers the user removed.
    await service.match(user, upload(905), INSTALLATION)

    expect(await prisma.contact.count({ where: { ownerId: user } })).toBe(1)
    expect(await prisma.contact.findFirst({ where: { ownerId: user, phoneHash: digest(906) } })).toBeNull()
  })
})

describe('I-07 — revoking discovery deletes the matched data', () => {
  it('deletes the contact rows and reports how many', async () => {
    const user = await createUser('Revoking')
    await service.grantConsent(user)
    await service.match(user, { contacts: [{ phoneHash: digest(910) }, { phoneHash: digest(911) }] }, INSTALLATION)

    const result = await service.revokeConsent(user)

    expect(result.deletedContacts).toBe(2)
    expect(await prisma.contact.count({ where: { ownerId: user } })).toBe(0)
  })

  it('deletes only the revoker’s rows', async () => {
    const alice = await createUser('Alice')
    const bob = await createUser('Bob')
    await service.grantConsent(alice)
    await service.grantConsent(bob)
    await service.match(alice, upload(912), INSTALLATION)
    await service.match(bob, upload(913), INSTALLATION)

    await service.revokeConsent(alice)

    expect(await prisma.contact.count({ where: { ownerId: alice } })).toBe(0)
    expect(await prisma.contact.count({ where: { ownerId: bob } })).toBe(1)
  })

  it('leaves consent inactive, so matching is refused again', async () => {
    const user = await createUser('RevokedThenMatch')
    await service.grantConsent(user)
    await service.revokeConsent(user)

    expect(await service.hasActiveConsent(user)).toBe(false)
    await expect(service.match(user, upload(914), INSTALLATION)).rejects.toMatchObject({
      code: 'CONSENT_REQUIRED',
    })
  })

  it('does not count a consent given under a different policy version', async () => {
    const user = await createUser('OldPolicy')
    await prisma.contactMatchConsent.create({
      data: { userId: user, scope: 'CONTACT_DISCOVERY', policyVersion: 'policy-from-before' },
    })

    // Consent is bound to the text it was given under: new text means a new prompt, not a standing
    // permission carried over from wording the user never saw.
    expect(await service.hasActiveConsent(user)).toBe(false)
    await expect(service.match(user, upload(915), INSTALLATION)).rejects.toMatchObject({
      code: 'CONSENT_REQUIRED',
    })
  })

  it('records both the grant and the revocation, with the deleted count', async () => {
    const user = await createUser('Audited')
    await service.grantConsent(user)
    await service.match(user, upload(916), INSTALLATION)
    await service.revokeConsent(user)

    const granted = await prisma.auditLog.findMany({
      where: { actorId: user, action: 'contacts.consent.granted' },
    })
    const revoked = await prisma.auditLog.findMany({
      where: { actorId: user, action: 'contacts.consent.revoked' },
    })

    expect(granted).toHaveLength(1)
    expect(revoked).toHaveLength(1)
    // A revocation that says how much it destroyed is the difference between an audit trail and a
    // note that something happened.
    expect(revoked[0]?.metadata).toMatchObject({ deletedContacts: 1 })
  })
})
