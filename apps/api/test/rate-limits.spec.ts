import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { resetEnvCache } from '@willow/config'
import { RateLimitService } from '../src/auth/rate-limit.service'
import { ContactsService } from '../src/contacts/contacts.service'
import { CatchUpService } from '../src/ai/catch-up.service'
import { ConsentService } from '../src/ai/consent.service'
import { KillSwitchService } from '../src/ai/kill-switch.service'
import { MemoryConsistencyService } from '../src/ai/memory-consistency.service'
import { MessagesService } from '../src/conversations/messages.service'
import { OutboxService } from '../src/outbox/outbox.service'
import { AuthzService } from '../src/authz/authz.service'
import type { PrismaService } from '../src/prisma/prisma.service'
import {
  createPersonalConversation,
  createTenant,
  createUser,
  prisma,
  resetDatabase,
  type TenantFixture,
} from './fixtures'

/**
 * Rate limiting, enforced (#55) and multi-dimensional (ADR-0005).
 *
 * Three limits were declared in the environment and read nowhere: messages and AI were unlimited,
 * and contact matching had no limit at all. The limiter itself — the window arithmetic, the
 * refusal, the retry hint — was covered by no test either, including the one limit that was
 * enforced, so nothing here would have caught a window that never expired.
 *
 * These windows are deliberately tiny, set before the first read of the environment, so a case can
 * exhaust one in three calls instead of a hundred and twenty. They are the real configured values
 * to the code under test: the same `env()` key, the same Redis, the same window arithmetic. The
 * account and device budgets are set to the *same* number on purpose, so a case that varies only
 * the device can tell which of the two refused it.
 *
 * This file needs a running Redis. If Redis is absent the limiter fails open by design (see
 * `RateLimitService.consume`), every clause below would fail, and the first hook says so rather
 * than leaving a reader to work it out from four red tests.
 */

process.env.RATE_LIMIT_MESSAGES_PER_MINUTE = '3'
process.env.RATE_LIMIT_AI_PER_HOUR = '1'
process.env.RATE_LIMIT_DISCOVERY_PER_HOUR = '2'
process.env.RATE_LIMIT_DISCOVERY_PER_DEVICE_PER_HOUR = '2'
process.env.RATE_LIMIT_DISCOVERY_PER_IP_PER_HOUR = '2'
resetEnvCache()

const db = prisma as unknown as PrismaService
const rateLimit = new RateLimitService()
const authz = new AuthzService(db)
const killSwitch = new KillSwitchService(db, authz)
const memory = new MemoryConsistencyService(db)
const consent = new ConsentService(db, authz, memory)
const catchUp = new CatchUpService(db, authz, killSwitch, rateLimit)
const messages = new MessagesService(db, new OutboxService(), authz, memory, rateLimit)
const contacts = new ContactsService(db, rateLimit)

const actor = (userId: string) => ({ userId, sessionId: 'test-session' })

/** The code an `AppError` carries, whether thrown directly or wrapped by Nest. */
const codeOf = (error: unknown): string | undefined =>
  (error as { code?: string })?.code ?? (error as { response?: { error?: string } })?.response?.error

/** What the refusal told the client, which is all a client can act on. */
const detailsOf = (error: unknown): { retryAfterSeconds?: number } =>
  ((error as { details?: { retryAfterSeconds?: number } })?.details ?? {}) as {
    retryAfterSeconds?: number
  }

/** Distinct digest per call: the same hash twice is one entry after de-duplication. */
const digest = () => randomUUID().replace(/-/g, '').padEnd(64, 'a')

describe('rate limits', () => {
  beforeAll(async () => {
    // `isEnforcing` flips when ioredis reports ready. Waiting for it beats sleeping blindly.
    for (let attempt = 0; attempt < 60 && !rateLimit.isEnforcing; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50))
    }

    if (!rateLimit.isEnforcing) {
      throw new Error(
        'Rate limiting cannot be verified without Redis. Start it (docker compose up -d redis) ' +
          'and run this file again — the limiter fails open, so every clause here would fail.',
      )
    }
  })

  beforeEach(async () => {
    await resetDatabase()
  })

  afterAll(async () => {
    await resetDatabase()
    await rateLimit.onModuleDestroy()

    delete process.env.RATE_LIMIT_MESSAGES_PER_MINUTE
    delete process.env.RATE_LIMIT_AI_PER_HOUR
    delete process.env.RATE_LIMIT_DISCOVERY_PER_HOUR
    delete process.env.RATE_LIMIT_DISCOVERY_PER_DEVICE_PER_HOUR
    delete process.env.RATE_LIMIT_DISCOVERY_PER_IP_PER_HOUR
    resetEnvCache()
  })

  it('refuses the send that crosses the window, without writing it', async () => {
    const sender = await createUser('RateSender')
    const other = await createUser('RateOther')
    const conversationId = await createPersonalConversation(sender, other)

    const sent: string[] = []
    for (let i = 0; i < 3; i += 1) {
      const result = await messages.send(actor(sender), {
        conversationId,
        clientMessageId: randomUUID(),
        body: `Pesan ${i}`,
      })
      sent.push(result.message.id)
    }

    const fourth = randomUUID()
    let refused: unknown
    try {
      await messages.send(actor(sender), { conversationId, clientMessageId: fourth, body: 'Keempat' })
    } catch (error) {
      refused = error
    }

    expect(codeOf(refused)).toBe('RATE_LIMITED')

    // The hint has to be a positive number of seconds, and it has to be inside the minute window
    // rather than, say, the hour one.
    const retryAfter = detailsOf(refused).retryAfterSeconds
    expect(retryAfter).toBeGreaterThan(0)
    expect(retryAfter).toBeLessThanOrEqual(60)

    // A refusal that still wrote the message would be worse than no limit at all.
    expect(await prisma.message.count({ where: { conversationId } })).toBe(3)
    expect(
      await prisma.message.count({ where: { conversationId, clientMessageId: fourth } }),
    ).toBe(0)

    // A retry of an already-sent message is not a new message, so it is not spending the budget:
    // a client that never saw the first answer must still be able to ask again.
    const retry = await messages.send(actor(sender), {
      conversationId,
      clientMessageId: (
        await prisma.message.findFirstOrThrow({
          where: { conversationId },
          orderBy: { seq: 'asc' },
          select: { clientMessageId: true },
        })
      ).clientMessageId,
      body: 'Pesan 0',
    })
    expect(retry.deduplicated).toBe(true)
    expect(retry.message.id).toBe(sent[0])

    // Metered per account, not per room: the other member is unaffected by the sender's window.
    const theirs = await messages.send(actor(other), {
      conversationId,
      clientMessageId: randomUUID(),
      body: 'Pesan dari yang lain',
    })
    expect(theirs.deduplicated).toBe(false)
  })

  it('meters AI generation, but not an answer it already has', async () => {
    const tenant: TenantFixture = await createTenant('RateAi')
    await consent.grant(actor(tenant.ownerId), tenant.conversationId)

    const seed = async (body: string) =>
      messages.send(actor(tenant.ownerId), {
        conversationId: tenant.conversationId,
        clientMessageId: randomUUID(),
        body,
      })

    await seed('Anggaran booth disetujui USD 14.200.')
    await seed('Sampel dikirim ke Panama paling lambat 1 Oktober.')

    const first = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)
    expect(first.artifactId).toBeTruthy()

    // Catch Up resumes from the last processed position, so a repeat with nothing new says so
    // instead of generating. Budget is for spending, not for asking.
    const repeated = await catchUp.run(actor(tenant.ownerId), tenant.conversationId)
    expect(repeated.artifactId).toBe('')
    expect(repeated.reason).toBeTruthy()

    // Asking for the same window by hand replays the artifact rather than rebuilding it: the
    // second free path, and the one a "refresh" button actually takes.
    const replayed = await catchUp.run(actor(tenant.ownerId), tenant.conversationId, { sinceSeq: 0 })
    expect(replayed.artifactId).toBe(first.artifactId)

    // Now the window moves, so the next call would generate — and the budget is spent.
    await seed('Agenda Miami belum dikunci.')

    let refused: unknown
    try {
      await catchUp.run(actor(tenant.ownerId), tenant.conversationId)
    } catch (error) {
      refused = error
    }

    // Not AI_NOT_AVAILABLE and not AI_CONSENT_REQUIRED: the room is fine and consent is held, and
    // saying otherwise would send the user to fix the wrong thing.
    expect(codeOf(refused)).toBe('RATE_LIMITED')
    const retryAfter = detailsOf(refused).retryAfterSeconds
    expect(retryAfter).toBeGreaterThan(3500)
    expect(retryAfter).toBeLessThanOrEqual(3600)
  })

  it('meters contact matching per account, across the account\'s devices', async () => {
    const caller = await createUser('RateCaller')
    const other = await createUser('RateMatchOther')
    await contacts.grantConsent(caller)
    await contacts.grantConsent(other)

    // A different device for every call, so nothing here can be refused by the device budget: the
    // only budget these three calls share is the account's.
    await contacts.match(caller, { contacts: [{ phoneHash: digest() }] }, randomUUID())
    await contacts.match(caller, { contacts: [{ phoneHash: digest() }] }, randomUUID())

    let refused: unknown
    try {
      await contacts.match(caller, { contacts: [{ phoneHash: digest() }] }, randomUUID())
    } catch (error) {
      refused = error
    }

    expect(codeOf(refused)).toBe('RATE_LIMITED')
    const retryAfter = detailsOf(refused).retryAfterSeconds
    expect(retryAfter).toBeGreaterThan(3500)
    expect(retryAfter).toBeLessThanOrEqual(3600)

    // The exhausted account must not exhaust anybody else's budget, or one user could deny
    // discovery to the rest of the platform.
    const theirs = await contacts.match(
      other,
      { contacts: [{ phoneHash: digest() }] },
      randomUUID(),
    )
    expect(theirs).toEqual([])
  })

  it('meters contact matching per device, not only per account', async () => {
    const owner = await createUser('RateDeviceOwner')
    const next = await createUser('RateDeviceNext')
    await contacts.grantConsent(owner)
    await contacts.grantConsent(next)

    // `shared` is one installation. Both budgets are 2, so two calls from the owner spend the
    // owner's whole account budget and two of the device's.
    const shared = randomUUID()
    await contacts.match(owner, { contacts: [{ phoneHash: digest() }] }, shared)
    await contacts.match(owner, { contacts: [{ phoneHash: digest() }] }, shared)

    let refused: unknown
    try {
      await contacts.match(next, { contacts: [{ phoneHash: digest() }] }, shared)
    } catch (error) {
      refused = error
    }

    // A second account signing in on the same installation is refused even though its own account
    // budget is untouched: this is what the account dimension alone cannot do, and the cheap way to
    // multiply the ceiling without it is to sign in again.
    expect(codeOf(refused)).toBe('RATE_LIMITED')

    // The same account on a device that has spent nothing is served, which is what makes the
    // refusal above attributable to the device rather than to `next`'s account. Without this
    // clause both dimensions would explain the refusal equally well.
    const served = await contacts.match(
      next,
      { contacts: [{ phoneHash: digest() }] },
      randomUUID(),
    )
    expect(served).toEqual([])
  })

  it('meters contact matching per client IP across distinct accounts and devices (#57)', async () => {
    const first = await createUser('RateIpFirst')
    const second = await createUser('RateIpSecond')
    const third = await createUser('RateIpThird')
    await contacts.grantConsent(first)
    await contacts.grantConsent(second)
    await contacts.grantConsent(third)

    // Unique RFC 3849 IPv6 addresses per run so consecutive runs do not collide in Redis.
    const hex = randomUUID().replace(/-/g, '')
    const sharedIp = `2001:db8:${hex.slice(0, 4)}:${hex.slice(4, 8)}::1`
    const sharedIpUpper = sharedIp.toUpperCase()
    const otherIp = `2001:db8:${hex.slice(8, 12)}:${hex.slice(12, 16)}::2`

    // Two distinct accounts on two distinct devices exhaust the IP budget of 2.
    await contacts.match(first, { contacts: [{ phoneHash: digest() }] }, randomUUID(), sharedIp)
    await contacts.match(second, { contacts: [{ phoneHash: digest() }] }, randomUUID(), sharedIpUpper)

    // A third distinct account and device from the same IP is refused by the IP bucket.
    let refused: unknown
    try {
      await contacts.match(third, { contacts: [{ phoneHash: digest() }] }, randomUUID(), sharedIp)
    } catch (error) {
      refused = error
    }

    expect(codeOf(refused)).toBe('RATE_LIMITED')
    const retryAfter = detailsOf(refused).retryAfterSeconds
    expect(retryAfter).toBeGreaterThan(3500)
    expect(retryAfter).toBeLessThanOrEqual(3600)

    // The same third account and device from a different IP succeeds, proving the refusal above
    // came strictly from the IP dimension.
    const served = await contacts.match(
      third,
      { contacts: [{ phoneHash: digest() }] },
      randomUUID(),
      otherIp,
    )
    expect(served).toEqual([])
  })

  it('counts in a window that expires rather than for good', async () => {
    const key = `spec:window:${randomUUID()}`

    expect((await rateLimit.consume(key, 1, 1)).allowed).toBe(true)

    const refused = await rateLimit.consume(key, 1, 1)
    expect(refused.allowed).toBe(false)
    expect(refused.retryAfterSeconds).toBeGreaterThan(0)

    await new Promise((resolve) => setTimeout(resolve, 1_100))

    expect((await rateLimit.consume(key, 1, 1)).allowed).toBe(true)

    // Two keys do not share a count: one caller's exhausted window is not another's.
    const a = `spec:window:${randomUUID()}`
    const b = `spec:window:${randomUUID()}`
    expect((await rateLimit.consume(a, 1, 60)).allowed).toBe(true)
    expect((await rateLimit.consume(a, 1, 60)).allowed).toBe(false)
    expect((await rateLimit.consume(b, 1, 60)).allowed).toBe(true)
  })

  it('allows a request whose limit is missing, and says so instead of counting', async () => {
    // The stale-build trap this file itself hit: a limit read from a package that had not been
    // rebuilt is `undefined`, and `count > undefined` is false for every count. Refusing would be
    // a worse outcome than allowing, so this stays open — but it must not stay silent, which is
    // what the warning in `consume` is for.
    const key = `spec:misconfigured:${randomUUID()}`
    const absent = await rateLimit.consume(key, undefined as unknown as number, 60)
    expect(absent.allowed).toBe(true)
    expect(absent.remaining).toBe(0)

    const zero = await rateLimit.consume(key, 0, 60)
    expect(zero.allowed).toBe(true)
  })
})
