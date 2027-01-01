/**
 * S3 end-to-end check — messaging, outbox, WebSocket, cursor sync (ADR-0003).
 *
 * Drives a real API and a real gateway over the wire, which unit and integration tests cannot:
 * two sockets, an actual disconnect, and an actual removal.
 *
 * Not part of `pnpm test` — it needs a running server and a seeded database. Run it with:
 *
 *   pnpm db:reset && pnpm db:seed
 *   pnpm --filter @willow/api start        # in another shell
 *   pnpm --filter @willow/api test:e2e
 *
 * Step 10 takes Budi out of the seeded room through the product's own route, and the product has a
 * route to remove a member and none to add one, so this harness puts the row back itself on the way
 * out (step 14). Without that, the second run against the same database fails at step 8 with a
 * `TypeError` about `entries`: the sync answers 403 and the old `get` helper returned the error body
 * as if it were the page. Reseeding is no longer a precondition for a second run.
 *
 * Expected result, in order:
 *   4  a retry returns the original message, same seq, deduplicated true
 *   5  exactly one message.created reaches the other socket
 *   8  reconnect replays only the gap
 *   9  a caught-up client is told there is nothing more
 *  11  zero messages sent after removal reach the removed member
 *  12  and 13: HTTP 404 for both read and write after removal
 */

import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import WebSocket from 'ws'

const HERE = dirname(fileURLToPath(import.meta.url))
const API = 'http://localhost:4000/v1'
const WS = 'ws://localhost:4001'

/**
 * The API's own env file, so this harness reaches the same database whether it is started by
 * `pnpm test:e2e` (which exports nothing) or from a shell that already sourced `.env`.
 */
for (const line of readFileSync(resolve(HERE, '../../.env'), 'utf8').split('\n')) {
  const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim())
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2]
}

const { PrismaClient } = await import('@willow/database')
const db = new PrismaClient()

async function signIn(phone) {
  const otp = await (await fetch(`${API}/auth/otp/request`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone }),
  })).json()

  // Raised with the body, not left as `undefined`: OTP is limited per phone per hour
  // (`RATE_LIMIT_OTP_PER_HOUR`, 5 by default) and this harness uses two fixed seed numbers, so a
  // few runs inside one hour end here. Reading `alya.user.displayName` off the refusal produced a
  // TypeError that said nothing about the limit.
  if (!otp?.otpToken) throw new Error(`no OTP for ${phone}: ${JSON.stringify(otp)}`)

  const auth = await (await fetch(`${API}/auth/otp/verify`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      otpToken: otp.otpToken, code: otp.devCode,
      device: { installationId: randomUUID(), platform: 'web' },
    }),
  })).json()

  if (!auth?.accessToken) throw new Error(`sign-in failed for ${phone}: ${JSON.stringify(auth)}`)

  return auth
}

// A non-2xx is raised, not returned: an error body has no `entries`, and reading `sync.entries` off
// one produced a TypeError that said nothing about the 403 underneath it.
const get = (t, p) =>
  fetch(`${API}${p}`, { headers: { Authorization: `Bearer ${t}` } }).then(async (r) => {
    const body = await r.json().catch(() => null)
    if (!r.ok) throw new Error(`GET ${p} → HTTP ${r.status} ${JSON.stringify(body)}`)
    return body
  })
const post = (t, p, b) => fetch(`${API}${p}`, {
  method: 'POST', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(b),
}).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }))

function connect(token, label) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`${WS}?token=${encodeURIComponent(token)}`)
    const received = []
    ws.on('message', (raw) => received.push(JSON.parse(raw.toString())))
    ws.on('open', () => resolve({ ws, received, label }))
    ws.on('error', () => resolve({ ws: null, received, label }))
  })
}

const wait = (ms) => new Promise(r => setTimeout(r, ms))

const alya = await signIn('0811 0000 0001')
const budi = await signIn('0811 0000 0002')
console.log(`1. Masuk: ${alya.user.displayName} dan ${budi.user.displayName}`)

const conversations = await get(alya.accessToken, '/conversations')
const room = conversations.find(c => c.scope === 'ORGANIZATION')
// Named rather than left to `undefined`: this harness drives a seeded room, and a reader who has not
// seeded it deserves that sentence instead of a TypeError about reading 'title'.
if (!room) {
  throw new Error(
    `No ORGANIZATION conversation for ${alya.user.displayName} — this harness needs the seed data: ` +
      'pnpm db:reset && pnpm db:seed',
  )
}
console.log(`2. Ruang: "${room.title}" · scope ${room.scope} · ${room.privacyMode} · lastSeq ${room.lastSeq}`)

const results = []

function check(id, description, condition, detail) {
  const ok = Boolean(condition)
  results.push({ id, description, ok, detail })
  const tag = ok ? 'PASS' : 'FAIL'
  console.log(`  [${tag}] ${id} — ${description} (${detail})`)
}

let a = null
let b = null
let b2 = null
let budiRemoved = false

try {
  a = await connect(alya.accessToken, 'Alya')
  b = await connect(budi.accessToken, 'Budi')
  check(
    'M-00',
    'both sockets connect to the realtime gateway',
    Boolean(a.ws) && Boolean(b.ws),
    `Alya=${Boolean(a.ws)}, Budi=${Boolean(b.ws)}`,
  )

  for (const c of [a, b]) {
    c.ws?.send(JSON.stringify({ type: 'conversation.subscribe', payload: { conversationId: room.id } }))
  }
  await wait(400)

  // ── idempotency ────────────────────────────────────────────────
  const clientMessageId = randomUUID()
  const first = await post(alya.accessToken, `/conversations/${room.id}/messages`, {
    clientMessageId, body: 'Sampel harus dikirim sebelum 1 Oktober.',
  })
  const retry = await post(alya.accessToken, `/conversations/${room.id}/messages`, {
    clientMessageId, body: 'Sampel harus dikirim sebelum 1 Oktober.',
  })
  check(
    'M-01.1',
    'first send commits a new message with a sequence number',
    (first.status === 200 || first.status === 201) &&
      typeof first.body?.message?.seq === 'number' &&
      first.body?.deduplicated === false,
    `HTTP ${first.status}, seq=${first.body?.message?.seq}, deduplicated=${first.body?.deduplicated}`,
  )
  check(
    'M-01.2',
    'retrying the same clientMessageId returns the original message deduplicated',
    (retry.status === 200 || retry.status === 201) &&
      retry.body?.deduplicated === true &&
      retry.body?.message?.id === first.body?.message?.id &&
      retry.body?.message?.seq === first.body?.message?.seq,
    `HTTP ${retry.status}, sameId=${retry.body?.message?.id === first.body?.message?.id}, seq=${retry.body?.message?.seq}, deduplicated=${retry.body?.deduplicated}`,
  )

  await wait(700)
  const budiGot = b.received.filter(e => e.type === 'message.created')
  check(
    'M-01.3',
    'other socket receives exactly one message.created for an idempotent retry',
    budiGot.length === 1 && budiGot[0]?.conversationSeq === first.body?.message?.seq,
    `received ${budiGot.length} message.created event(s), seq=${budiGot[0]?.conversationSeq}`,
  )

  // ── Budi offline, Alya kirim, Budi sync dari cursor ─────────────
  b.ws?.close()
  await wait(300)

  const offlineSeqs = []
  for (const body of ['Bea cukai minta 5 hari kerja.', 'Jadi pengiriman terakhir 1 Oktober.']) {
    const sent = await post(alya.accessToken, `/conversations/${room.id}/messages`, {
      clientMessageId: randomUUID(),
      body,
    })
    offlineSeqs.push(sent.body?.message?.seq)
  }

  const sync = await get(budi.accessToken, `/conversations/${room.id}/events?sinceSeq=${first.body.message.seq}`)
  const replayedSeqs = sync.entries.map(e => e.seq)
  check(
    'M-02.1',
    'cursor sync replays only the missed gap in order',
    replayedSeqs.length === 2 &&
      replayedSeqs[0] === offlineSeqs[0] &&
      replayedSeqs[1] === offlineSeqs[1] &&
      sync.hasMore === false,
    `expected [${offlineSeqs.join(', ')}], got [${replayedSeqs.join(', ')}], hasMore=${sync.hasMore}`,
  )

  const caughtUp = await get(budi.accessToken, `/conversations/${room.id}/events?sinceSeq=${sync.latestSeq}`)
  check(
    'M-02.2',
    'caught-up cursor sync returns zero entries and hasMore false',
    caughtUp.entries.length === 0 && caughtUp.hasMore === false,
    `entries=${caughtUp.entries.length}, hasMore=${caughtUp.hasMore}`,
  )

  // ── pencabutan keanggotaan ─────────────────────────────────────
  b2 = await connect(budi.accessToken, 'Budi')
  b2.ws?.send(JSON.stringify({ type: 'conversation.subscribe', payload: { conversationId: room.id } }))
  await wait(400)

  // Biarkan event yang masih dalam perjalanan sampai dulu, supaya yang diukur benar-benar
  // pesan setelah pengeluaran — bukan pesan sah yang kebetulan telat terbit.
  await wait(800)
  const seqBeforeRemoval = Math.max(0, ...b2.received.map(e => e.conversationSeq ?? 0))

  const removal = await fetch(`${API}/conversations/${room.id}/members/${budi.user.id}`, {
    method: 'DELETE', headers: { Authorization: `Bearer ${alya.accessToken}` },
  })
  budiRemoved = removal.ok
  check(
    'M-03.1',
    'removing Budi from the conversation succeeds',
    removal.status === 200 || removal.status === 204,
    `HTTP ${removal.status}`,
  )

  await post(alya.accessToken, `/conversations/${room.id}/messages`, {
    clientMessageId: randomUUID(),
    body: 'Rahasia setelah Budi keluar.',
  })
  await wait(900)

  const revoked = b2.received.filter(e => e.type === 'security.session_revoked')
  const leaked = b2.received.filter(
    e => e.type === 'message.created' && (e.conversationSeq ?? 0) > seqBeforeRemoval,
  )
  check(
    'M-03.2',
    'removed member receives revocation notice and zero messages sent after removal',
    revoked.length >= 1 && leaked.length === 0,
    `revoked=${revoked.length}, leaked=${leaked.length}, frames=[${b2.received.map(e => e.type + (e.conversationSeq != null ? '#' + e.conversationSeq : '')).join(' -> ')}]`,
  )

  const afterRemoval = await fetch(`${API}/conversations/${room.id}/events?sinceSeq=0`, {
    headers: { Authorization: `Bearer ${budi.accessToken}` },
  })
  check(
    'M-03.3',
    'HTTP event read after removal is refused with 404',
    afterRemoval.status === 404,
    `HTTP ${afterRemoval.status}`,
  )

  const sendAfter = await post(budi.accessToken, `/conversations/${room.id}/messages`, {
    clientMessageId: randomUUID(), body: 'masih boleh?',
  })
  check(
    'M-03.4',
    'HTTP message send after removal is refused with 404',
    sendAfter.status === 404,
    `HTTP ${sendAfter.status}`,
  )
} finally {
  a?.ws?.close()
  b?.ws?.close()
  b2?.ws?.close()

  // Put the seed back the way it was found even if an assertion above failed.
  if (budiRemoved) {
    const restored = await db.conversationMember.updateMany({
      where: { conversationId: room.id, userId: budi.user.id },
      data: { leftAt: null },
    })
    console.log(`Cleanup: Keanggotaan Budi di ruang seed dipulihkan → ${restored.count} baris leftAt=null`)
  }
  await db.$disconnect()
}

const failures = results.filter(r => !r.ok).length
console.log(`\nSummary: ${results.length - failures}/${results.length} passed, ${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
