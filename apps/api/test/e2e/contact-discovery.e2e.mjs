/**
 * Contact discovery, end to end (I-06 and I-07 of `docs/product/P0_TRACEABILITY.md`).
 *
 * The routes have been served since Slice 1 and nothing called them: no test ever granted consent,
 * uploaded a digest, watched what came back, or revoked and counted the rows. This drives all seven
 * operations the way a client would, against a running API, with three accounts:
 *
 *   A — the caller: grants consent, uploads digests, reads its list.
 *   B — the subject: a registered account whose number is in A's address book.
 *   C — a stranger: never consents, uploaded by nobody, present to prove the gate is per account.
 *
 * What it asserts is the agreement between three things that are documented separately: the consent
 * gate (§6.1 P0, ADR-0005), the subject's own settings ("a user who has turned discovery off is
 * returned to nobody", "`Who can find me by phone number` is enforced server-side"), and revocation
 * ("deletes the uploaded match data ... verified by an automated test that asserts zero rows remain").
 *
 * It reads the lookup pepper from `apps/api/.env` to compute digests. That is the honest description
 * of the protocol today: the digest is HMAC-SHA256 over `willow:contact-discovery:v1:<E.164>` with a
 * server-side key, and **no route publishes that key**, so this harness has the advantage a real
 * client does not. The gap is filed rather than papered over; see the note at the end of the file.
 *
 * Two clauses need state that no route can create yet (`lastSeenAt` is never written, a consent row
 * under an older policy version cannot be created through the API), so they set it with Prisma
 * against the same database the API is using. Those rows belong to accounts this run created.
 *
 * Not part of `pnpm test`: it needs a running API and a reachable database. Run it with:
 *
 *   pnpm --filter @willow/api build
 *   pnpm --filter @willow/api start            # in another shell
 *   pnpm --filter @willow/api test:e2e:discovery
 */

import { readFileSync } from 'node:fs'
import { createHmac, randomUUID } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const API = process.env.WILLOW_API_URL ?? 'http://localhost:4000'

/** The API's own env file: the pepper the clients cannot fetch, and the database the fixtures use. */
const envFile = resolve(HERE, '../../.env')
for (const line of readFileSync(envFile, 'utf8').split('\n')) {
  const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim())
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2]
}

const { PrismaClient } = await import('@willow/database')
const db = new PrismaClient()

/** ADR-0005 requirement 5: the domain prefix is part of the digest, not decoration. */
const DOMAIN = 'willow:contact-discovery:v1'
const digest = (phoneE164) =>
  createHmac('sha256', process.env.CONTACT_LOOKUP_KEY).update(`${DOMAIN}:${phoneE164}`).digest('hex')

let failures = 0
let clauses = 0
function check(id, label, ok, detail) {
  clauses += 1
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id.padEnd(6)} ${label}\n             ${detail}`)
}

async function api(method, path, token, body) {
  const response = await fetch(`${API}/v1${path}`, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const text = await response.text()
  let parsed = null
  try {
    parsed = text ? JSON.parse(text) : null
  } catch {
    parsed = text
  }
  return { status: response.status, body: parsed }
}

/**
 * A fresh number per account per run. OTP requests are rate limited per phone per hour, so a fixed
 * number would make the second run fail for a reason that has nothing to do with discovery.
 */
let phoneCounter = Number(String(Date.now()).slice(-4)) * 100
const nextPhone = () => `+62811${String(phoneCounter++).padStart(7, '0')}`

async function signIn(phone, installationId = randomUUID()) {
  const requested = await api('POST', '/auth/otp/request', null, { phone })
  if (!requested.body?.otpToken) throw new Error(`no otp for ${phone}: ${JSON.stringify(requested.body)}`)
  const verified = await api('POST', '/auth/otp/verify', null, {
    otpToken: requested.body.otpToken,
    code: requested.body.devCode,
    device: { installationId, platform: 'web' },
  })
  if (!verified.body?.accessToken) throw new Error(`verify failed: ${JSON.stringify(verified.body)}`)
  return { token: verified.body.accessToken, id: verified.body.user.id, phone }
}

/**
 * The status a missing consent comes back with.
 *
 * `Errors.consentRequired()` builds a 403 (`CONSENT_REQUIRED`, "Allow contact discovery to find
 * people you already know"). The published contract does not pin the status: `generate.ts` lists
 * declared codes against OpenAPI's `default` response on purpose, because guessing a status per
 * code had already been wrong once. So the status is read from the code and the *code* is checked
 * against the document below, which is what a generated client can actually branch on.
 */
const REFUSED = 403

/** The operations the published document says may answer `CONSENT_REQUIRED`. */
const contract = JSON.parse(
  readFileSync(resolve(HERE, '../../../../docs/api/openapi.json'), 'utf8'),
)
const declaresConsentRequired = (path) =>
  contract.paths[path]?.post?.responses?.default?.description?.includes('CONSENT_REQUIRED') === true

/** The same question for the answer this route gives once the account has spent its window. */
const declaresRateLimited = (path) =>
  contract.paths[path]?.post?.responses?.default?.description?.includes('RATE_LIMITED') === true

const consent = (token) => api('GET', '/contact-discovery/consent', token)
const grant = (token) => api('POST', '/contact-discovery/consent', token)
const revoke = (token) => api('DELETE', '/contact-discovery/consent', token)
const match = (token, hashes) =>
  api('POST', '/contact-discovery/match', token, {
    contacts: hashes.map((hash, index) => ({ phoneHash: hash, localName: `Saved ${index + 1}` })),
  })
const list = (token) => api('GET', '/contact-discovery', token)
const storedRows = (token, id) => db.contact.count({ where: { ownerId: id } })
const idsOf = (result) => (result.body ?? []).map((entry) => entry.user.id)

/* ─────────────────────────────── three accounts ─────────────────────────────── */

const A = await signIn(nextPhone())
const B = await signIn(nextPhone())
const C = await signIn(nextPhone())
const digestB = digest(B.phone)
const digestUnknown = digest(nextPhone())
console.log(`A ${A.phone}  B ${B.phone}  C ${C.phone}`)
console.log(`digest(B) ${digestB.slice(0, 16)}…  (HMAC over ${DOMAIN}:<E.164>)`)

await api('PATCH', '/users/me/privacy', B.token, { discoverableByContacts: true })

/* ────────────────────── CD-01: nothing happens without consent ────────────────────── */

const noConsentStatus = await consent(A.token)
const noConsentMatch = await match(A.token, [digestB])
const noConsentRows = await storedRows(null, A.id)

check(
  'CD-01',
  'matching is refused until the caller has granted consent, and stores nothing',
  noConsentStatus.body?.granted === false &&
    noConsentMatch.status === REFUSED &&
    noConsentMatch.body?.error === 'CONSENT_REQUIRED' &&
    declaresConsentRequired('/v1/contact-discovery/match') &&
    noConsentRows === 0,
  `status granted=${noConsentStatus.body?.granted}; POST /match → HTTP ${noConsentMatch.status} ${noConsentMatch.body?.error}, ` +
    `declared in openapi.json: ${declaresConsentRequired('/v1/contact-discovery/match')}; contacts rows for A: ${noConsentRows}`,
)

/* ────────────────────── CD-02: consent records the policy in force ────────────────────── */

const granted = await grant(A.token)
const grantedStatus = await consent(A.token)
const consentRow = await db.contactMatchConsent.findFirst({
  where: { userId: A.id, revokedAt: null },
  orderBy: { grantedAt: 'desc' },
})

check(
  'CD-02',
  'granting writes one consent naming the policy version in force, and the status route reads it back',
  granted.status === 200 &&
    granted.body?.policyVersion === process.env.CONSENT_POLICY_VERSION &&
    grantedStatus.body?.granted === true &&
    consentRow?.policyVersion === process.env.CONSENT_POLICY_VERSION &&
    consentRow?.scope === 'CONTACT_DISCOVERY',
  `POST /consent → HTTP ${granted.status} ${JSON.stringify(granted.body)}; ` +
    `GET /consent → ${JSON.stringify(grantedStatus.body)}; row scope=${consentRow?.scope} version=${consentRow?.policyVersion}`,
)

/* ────────────────────── CD-03: consent binds to the policy text ────────────────────── */

await db.contactMatchConsent.updateMany({
  where: { userId: A.id, revokedAt: null },
  data: { policyVersion: '2019-01-01-ancient' },
})
const staleStatus = await consent(A.token)
const staleMatch = await match(A.token, [digestB])

await grant(A.token)
const regrantedStatus = await consent(A.token)

check(
  'CD-03',
  'a consent given under different policy text does not count, and granting again does',
  staleStatus.body?.granted === false &&
    staleMatch.status === REFUSED &&
    staleMatch.body?.error === 'CONSENT_REQUIRED' &&
    regrantedStatus.body?.granted === true,
  `after the row was rewritten to an older version: status granted=${staleStatus.body?.granted}, ` +
    `POST /match → HTTP ${staleMatch.status} ${staleMatch.body?.error}; after granting again granted=${regrantedStatus.body?.granted}`,
)

/* ────────────────────── CD-04: only digests, and they match ────────────────────── */

const rawNumber = await match(A.token, [B.phone])
const matched = await match(A.token, [digestB])
const listed = await list(A.token)

check(
  'CD-04',
  'a raw number is rejected by the contract, and a digest matches the registered account it names',
  rawNumber.status === 400 &&
    matched.status === 200 &&
    matched.body?.length === 1 &&
    matched.body[0].user.id === B.id &&
    matched.body[0].localName === 'Saved 1' &&
    idsOf(listed).includes(B.id),
  `POST /match with the raw number → HTTP ${rawNumber.status} ${rawNumber.body?.error}; ` +
    `with the digest → HTTP ${matched.status} ${matched.body?.length} match(es) for user ${matched.body?.[0]?.user?.id === B.id ? 'B' : JSON.stringify(matched.body?.[0]?.user?.id)}; ` +
    `GET /contact-discovery → ${listed.body?.length} entr(y|ies)`,
)

/* ────────────────────── CD-05: discovery off is honoured when matching ────────────────────── */

await api('PATCH', '/users/me/privacy', B.token, { discoverableByContacts: false })
const whileOffList = await list(A.token)
const whileOffMatch = await match(A.token, [digestB])
const rowWhileOff = await db.contact.findFirst({ where: { ownerId: A.id, phoneHash: digestB } })

check(
  'CD-05',
  'a subject who turned discovery off is not returned by matching, and the stored match is cleared',
  idsOf(whileOffMatch).includes(B.id) === false && (rowWhileOff?.matchedUserId ?? null) === null,
  `POST /match → HTTP ${whileOffMatch.status} ${whileOffMatch.body?.length} match(es); ` +
    `stored row matched_user_id=${rowWhileOff?.matchedUserId ?? 'null'}`,
)

check(
  'CD-06',
  'the same setting is honoured by the list, not only by the next upload',
  idsOf(whileOffList).includes(B.id) === false,
  `/contact-discovery while B was undiscoverable → ${JSON.stringify(idsOf(whileOffList))} for B=${B.id}` +
    (idsOf(whileOffList).includes(B.id) ? ' — B is still listed' : ''),
)

await api('PATCH', '/users/me/privacy', B.token, { discoverableByContacts: true })
const backOn = await match(A.token, [digestB])

/* ────────────────────── CD-07: a block hides the person from discovery ────────────────────── */

await api('POST', `/contact-discovery/${B.id}/block`, A.token)
const blockedList = await list(A.token)
const blockedMatch = await match(A.token, [digestB])
await api('DELETE', `/contact-discovery/${B.id}/block`, A.token)
const unblockedMatch = await match(A.token, [digestB])

check(
  'CD-07',
  'a person the caller blocked is not matched, not listed, and comes back when unblocked',
  idsOf(blockedList).includes(B.id) === false &&
    idsOf(blockedMatch).includes(B.id) === false &&
    idsOf(unblockedMatch).includes(B.id) === true,
  `while blocked: list ${JSON.stringify(idsOf(blockedList))}, match ${JSON.stringify(idsOf(blockedMatch))}; ` +
    `after unblocking match ${JSON.stringify(idsOf(unblockedMatch))} (and re-matching while discoverable returned ${backOn.body?.length})`,
)

/* ────────────────────── CD-08: the subject's visibility settings ────────────────────── */

/**
 * `lastSeenAt` is never written by the API — nothing updates it on activity yet — so the only way to
 * ask whether discovery honours `lastSeenVisibility` is to put a value there. The profile route is
 * the path that already resolves this setting, so it is the control: whatever it hides, discovery
 * must hide too.
 */
const seenAt = new Date()
await db.user.update({ where: { id: B.id }, data: { lastSeenAt: seenAt, isOnline: true } })
await api('PATCH', '/users/me/privacy', B.token, { lastSeenVisibility: 'NOBODY' })

const profileNobody = await api('GET', `/users/${B.id}`, A.token)
const matchNobody = await match(A.token, [digestB])

check(
  'CD-08',
  'last seen is hidden where the profile route hides it, and shown where that route shows it',
  profileNobody.body?.lastSeenAt === null &&
    profileNobody.body?.isOnline === false &&
    (matchNobody.body?.[0]?.user?.lastSeenAt ?? null) === null &&
    (matchNobody.body?.[0]?.user?.isOnline ?? false) === false,
  `visibility NOBODY — GET /users/{B} lastSeenAt=${JSON.stringify(profileNobody.body?.lastSeenAt)} isOnline=${profileNobody.body?.isOnline}; ` +
    `match lastSeenAt=${JSON.stringify(matchNobody.body?.[0]?.user?.lastSeenAt)} isOnline=${matchNobody.body?.[0]?.user?.isOnline}`,
)

await api('PATCH', '/users/me/privacy', B.token, { lastSeenVisibility: 'EVERYONE' })
const profileEveryone = await api('GET', `/users/${B.id}`, A.token)
const matchEveryone = await match(A.token, [digestB])

check(
  'CD-09',
  'the clause above is not vacuous: set to EVERYONE, both paths show the same timestamp',
  profileEveryone.body?.lastSeenAt !== null &&
    matchEveryone.body?.[0]?.user?.lastSeenAt === profileEveryone.body?.lastSeenAt,
  `visibility EVERYONE — profile ${profileEveryone.body?.lastSeenAt}; match ${matchEveryone.body?.[0]?.user?.lastSeenAt}`,
)

/* ────────────────────── CD-10: revoking deletes what was uploaded ────────────────────── */

const twoUploads = await match(A.token, [digestB, digestUnknown])
const beforeRevoke = await storedRows(null, A.id)
const revoked = await revoke(A.token)
const afterRevoke = await storedRows(null, A.id)
const listedAfter = await list(A.token)
const matchAfter = await match(A.token, [digestB])
const statusAfter = await consent(A.token)
const revokedAgain = await revoke(A.token)

check(
  'CD-10',
  'revoking reports the rows it deleted, deletes them, and refuses matching afterwards',
  beforeRevoke === 2 &&
    revoked.status === 200 &&
    revoked.body?.deletedContacts === 2 &&
    afterRevoke === 0 &&
    (listedAfter.body ?? []).length === 0 &&
    matchAfter.status === REFUSED &&
    matchAfter.body?.error === 'CONSENT_REQUIRED' &&
    statusAfter.body?.granted === false &&
    revokedAgain.body?.deletedContacts === 0,
  `uploaded ${twoUploads.body?.length} digests → ${beforeRevoke} rows; DELETE /consent → HTTP ${revoked.status} ` +
    `${JSON.stringify(revoked.body)}; rows after ${afterRevoke}; list ${(listedAfter.body ?? []).length}; ` +
    `match → HTTP ${matchAfter.status} ${matchAfter.body?.error}; status granted=${statusAfter.body?.granted}; ` +
    `revoking again → ${JSON.stringify(revokedAgain.body)}`,
)

/* ────────────────────── CD-11: granting again is enough to start over ────────────────────── */

await grant(A.token)
const rematched = await match(A.token, [digestB])

check(
  'CD-11',
  'after revoking, granting again re-enables discovery and the same digest matches again',
  rematched.status === 200 && rematched.body?.length === 1 && rematched.body[0].user.id === B.id,
  `POST /consent then POST /match → HTTP ${rematched.status} ${rematched.body?.length} match(es)`,
)

/* ────────────────────── CD-12: the gate is per account ────────────────────── */

const strangerMatch = await match(C.token, [digestB])
const strangerRows = await storedRows(null, C.id)

check(
  'CD-12',
  'a second account with no consent is refused even though the digest is the same',
  strangerMatch.status === REFUSED && strangerMatch.body?.error === 'CONSENT_REQUIRED' && strangerRows === 0,
  `C POST /match → HTTP ${strangerMatch.status} ${strangerMatch.body?.error}; contacts rows for C: ${strangerRows}`,
)

/* ───────────────── CD-13: matching is metered per account (ADR-0005 abuse controls) ───────────────── */

// Read from the same env the API reads rather than hard-coded, so a changed limit shows up as this
// clause refusing at a different count instead of as a silent off-by-whatever.
const discoveryLimit = Number(process.env.RATE_LIMIT_DISCOVERY_PER_HOUR ?? 30)

const D = await signIn(nextPhone())
await grant(D.token)

const allowedStatuses = []
for (let i = 0; i < discoveryLimit; i += 1) {
  allowedStatuses.push((await match(D.token, [digest(nextPhone())])).status)
}

const overLimit = await match(D.token, [digest(nextPhone())])
const retryAfter = overLimit.body?.retryAfterSeconds

check(
  'CD-13',
  'the upload that crosses the hourly limit is refused, and the caller is told when to come back',
  allowedStatuses.every((status) => status === 200) &&
    overLimit.status === 429 &&
    overLimit.body?.error === 'RATE_LIMITED' &&
    typeof retryAfter === 'number' &&
    retryAfter > 0 &&
    declaresRateLimited('/v1/contact-discovery/match'),
  `${discoveryLimit} uploads → HTTP ${[...new Set(allowedStatuses)].join('/')}; upload ${discoveryLimit + 1} → ` +
    `HTTP ${overLimit.status} ${overLimit.body?.error} retryAfterSeconds=${retryAfter}; ` +
    `declares RATE_LIMITED: ${declaresRateLimited('/v1/contact-discovery/match')}`,
)

/* ────────────── CD-14: matching is metered per device, across the accounts on it ────────────── */

// Read from the environment, like CD-13: a changed device limit must show up here as a refusal at a
// different count rather than as a silent off-by-whatever.
const deviceLimit = Number(process.env.RATE_LIMIT_DISCOVERY_PER_DEVICE_PER_HOUR ?? 30)

// One installation, two accounts. E spends the installation's whole budget; F is a new account on
// the same installation that has uploaded nothing at all.
const installation = randomUUID()
const E = await signIn(nextPhone(), installation)
const F = await signIn(nextPhone(), installation)
await grant(E.token)
// F needs consent of its own: consent is checked before any budget, so an unconsented F would be
// refused with CONSENT_REQUIRED and this clause would prove nothing about the device.
await grant(F.token)

const deviceAllowed = []
for (let i = 0; i < deviceLimit; i += 1) {
  deviceAllowed.push((await match(E.token, [digest(nextPhone())])).status)
}

// F's own account budget is untouched, so the account dimension cannot explain this refusal.
const sameDevice = await match(F.token, [digest(nextPhone())])
// The control that makes the refusal attributable to the device: the same account, signed in on an
// installation that has uploaded nothing, is served. A second sign-in rather than a second request,
// because the device is taken from the session — a client cannot name its own device per request,
// which is exactly what stops it from choosing which budget to spend.
const F2 = await signIn(F.phone, randomUUID())
const freshDevice = await match(F2.token, [digest(nextPhone())])

check(
  'CD-14',
  'a second account on one installation is refused, while the same account on another is served',
  deviceAllowed.every((status) => status === 200) &&
    sameDevice.status === 429 &&
    sameDevice.body?.error === 'RATE_LIMITED' &&
    freshDevice.status === 200,
  `${deviceLimit} uploads from E on one installation → HTTP ${[...new Set(deviceAllowed)].join('/')}; ` +
    `F, which had uploaded nothing, on that installation → HTTP ${sameDevice.status} ` +
    `${sameDevice.body?.error}; the same F on an installation that had uploaded nothing → ` +
    `HTTP ${freshDevice.status}`,
)

/* ─────────────────────────────── what this does not cover ─────────────────────────────── */

console.log(`
Not covered, and why:

  • A real client cannot compute a digest: the pepper is read from apps/api/.env here because no
    route publishes it. ADR-0005 step 2 says it is "fetched from an authenticated endpoint" and its
    Consequences say it is extracted from an installed app; no such endpoint exists.
  • Matching is limited per account (CD-13) and per device (CD-14). ADR-0005's abuse controls also
    name the caller's IP, and that dimension is not enforced: it needs a trustworthy client address,
    which needs the ingress decided first, because req.ip behind the platform's proxy is either
    the proxy itself (one bucket for every user) or an X-Forwarded-For any caller can set. #57.
  • Nothing writes lastSeenAt or isOnline, so discovery can return them today only with the fixture
    CD-08 installs. That is a presence gap, not a discovery one.`)

await db.$disconnect()
console.log(
  failures === 0
    ? `\nall ${clauses} clauses observed true`
    : `\n${clauses - failures} of ${clauses} clauses true, ${failures} failed`,
)
process.exit(failures === 0 ? 0 : 1)
