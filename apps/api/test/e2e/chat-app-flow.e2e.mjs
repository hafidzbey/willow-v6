/**
 * W9 — the flow the Flutter app actually performs, end to end, in order.
 *
 * Proves the table in docs/mobile/CHAT_CLIENT.md over a real API and a real gateway:
 * OTP sign-in, /users/me, direct-room creation (and its dedup on repeat), the
 * conversation list shape (members/lastMessage — W5's work), idempotent send,
 * message history, a live message.created envelope, cursor sync, read receipts,
 * and the 4401 rejection of a garbage socket token.
 *
 * Not part of `pnpm test` — it needs a running server and the seeded demo accounts.
 * Run with:
 *
 *   node test/e2e/chat-app-flow.e2e.mjs
 *
 * The server and port come from API / WS (default localhost:4000 / 4001, matching
 * the other e2e harnesses). Exit code 0 only when every assertion passed.
 *
 * The members/lastMessage assertions fail until W5 lands and are reported as
 * failures on purpose: the task says the assertion must fail loudly, not weaken.
 */

import WebSocket from 'ws'
import { randomUUID } from 'node:crypto'

const API = process.env.API ?? 'http://localhost:4000/v1'
const WS = process.env.WS ?? 'ws://localhost:4001'

// Demo accounts the device build signs in with (docs/mobile/RUNNING_ON_A_DEVICE.md).
const PHONE_A = process.env.PHONE_A ?? '+6281100001' // "Penguji APK"
const PHONE_B = process.env.PHONE_B ?? '+6281100002' // "Kawan Demo"

// Never log a phone number, a body, or an access token (CHAT_CLIENT.md rule 5).
const maskPhone = (p) => (p.length > 7 ? `${p.slice(0, 4)}…${p.slice(-3)}` : '…')
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

let failures = 0
function check(label, ok, detail = '') {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  → ${detail}`}`)
  if (!ok) failures += 1
}
function step(n, title) {
  console.log(`\n${n}. ${title}`)
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function request(path, { token, method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, body: await res.json().catch(() => null) }
}

const get = (token, path) => request(path, { token })
const post = (token, path, body) => request(path, { token, method: 'POST', body })

/** OTP request + verify, exactly as the Flutter auth flow does it. */
async function signIn(phone) {
  const otpRes = await request('/auth/otp/request', {
    method: 'POST',
    body: { phone },
  })
  const otp = otpRes.body
  if (otpRes.status !== 200 || !otp?.otpToken) {
    throw new Error(`otp/request for ${maskPhone(phone)} → HTTP ${otpRes.status} ${JSON.stringify(otp)}`)
  }
  if (!otp.devCode) {
    throw new Error(`otp/request for ${maskPhone(phone)} returned no devCode (OTP_PROVIDER must be console)`)
  }

  const authRes = await request('/auth/otp/verify', {
    method: 'POST',
    body: {
      otpToken: otp.otpToken,
      code: otp.devCode,
      device: { installationId: randomUUID(), platform: 'android' },
    },
  })
  const auth = authRes.body
  if (authRes.status !== 200 || !auth?.accessToken) {
    throw new Error(`otp/verify for ${maskPhone(phone)} → HTTP ${authRes.status} ${JSON.stringify(auth)}`)
  }
  return { otp, auth }
}

function connect(token, label) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`${WS}?token=${encodeURIComponent(token)}`)
    const received = []
    let closed = null
    ws.on('message', (raw) => {
      try { received.push(JSON.parse(raw.toString())) } catch { /* ignore unparsable frames */ }
    })
    ws.on('close', (code) => { closed = code })
    ws.on('open', () => resolve({ ws, received, label, closedCode: () => closed }))
    ws.on('error', () => resolve({ ws: null, received, label, closedCode: () => closed }))
  })
}

/** Opens a socket that is expected to be refused; resolves on close. */
function connectExpectingClose(token, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`${WS}?token=${encodeURIComponent(token)}`)
    const received = []
    let closed = null
    ws.on('message', (raw) => {
      try { received.push(JSON.parse(raw.toString())) } catch { /* ignore */ }
    })
    ws.on('close', (code) => { closed = code; resolve({ ws, received, closedCode: () => closed }) })
    ws.on('error', () => resolve({ ws: null, received, closedCode: () => closed }))
    setTimeout(() => resolve({ ws, received, closedCode: () => closed }), timeoutMs)
  })
}

/** The access token names its own session; revoking needs that id, not the token. */
const sessionIdOf = (token) =>
  JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')).sid

// ── 1. OTP sign-in → tokens ──────────────────────────────────────────
const a = await signIn(PHONE_A)
const b = await signIn(PHONE_B)
step(1, `Masuk dua akun demo (${maskPhone(PHONE_A)}, ${maskPhone(PHONE_B)})`)
check('otp/request returns otpToken', typeof a.otp.otpToken === 'string' && a.otp.otpToken.length > 0)
check('otp/request returns devCode (console provider)', typeof a.otp.devCode === 'string')
check('otp/verify returns accessToken', typeof a.auth.accessToken === 'string')
check('otp/verify returns refreshToken', typeof a.auth.refreshToken === 'string')
check('otp/verify returns user.id', uuidRe.test(a.auth.user?.id ?? ''))
check('otp/verify returns user.displayName', typeof a.auth.user?.displayName === 'string')
console.log(`   A = ${a.auth.user.displayName} (${a.auth.user.id}), B = ${b.auth.user.displayName} (${b.auth.user.id})`)

// ── 2. GET /v1/users/me → id, displayName ────────────────────────────
step(2, 'GET /v1/users/me')
const me = await get(a.auth.accessToken, '/users/me')
check('GET /users/me → 200', me.status === 200, `HTTP ${me.status}`)
check('body.id matches the signed-in user', me.body?.id === a.auth.user.id, JSON.stringify(me.body?.id))
check('body.displayName is a string', typeof me.body?.displayName === 'string')
check('body.phoneE164 is the canonical E.164', me.body?.phoneE164 === PHONE_A, JSON.stringify(me.body?.phoneE164))
console.log(`   displayName=${me.body?.displayName} phoneE164=${maskPhone(me.body?.phoneE164 ?? '')}`)

// ── 3. POST /v1/conversations (PERSONAL / PRIVATE_ROOM) → id, dedup ──
step(3, `POST /v1/conversations antara A dan B (${b.auth.user.id})`)
const createBody = { scope: 'PERSONAL', privacyMode: 'PRIVATE_ROOM', memberIds: [b.auth.user.id] }
const room1 = await post(a.auth.accessToken, '/conversations', createBody)
const room2 = await post(a.auth.accessToken, '/conversations', createBody)
check('create → 201', room1.status === 201, `HTTP ${room1.status}`)
check('create returns id', uuidRe.test(room1.body?.id ?? ''), JSON.stringify(room1.body?.id))
check(
  'repeat returns the same room id',
  room1.body?.id === room2.body?.id,
  `${JSON.stringify(room1.body?.id)} vs ${JSON.stringify(room2.body?.id)}`,
)
check('memberIds names both users', Array.isArray(room1.body?.memberIds) && room1.body.memberIds.includes(b.auth.user.id))
const roomId = room1.body?.id
console.log(`   room=${roomId} type=${room1.body?.type} alreadyExisted(first)=${room1.body?.alreadyExisted} alreadyExisted(second)=${room2.body?.alreadyExisted}`)

// ── 4. GET /v1/conversations → ARRAY, find the room, members/lastMessage ──
step(4, 'GET /v1/conversations (bare array)')
const convs = await get(a.auth.accessToken, '/conversations')
check('GET /conversations → 200', convs.status === 200, `HTTP ${convs.status}`)
check('response is a bare array', Array.isArray(convs.body), `got ${convs.body === null ? 'null' : typeof convs.body}`)
const listed = Array.isArray(convs.body) ? convs.body.find((c) => c.id === roomId) : null
check('the created room appears in the list', listed !== undefined, `room ${roomId} not in list`)
if (listed) {
  // W5's enrichment. The task says these must FAIL LOUDLY until it lands.
  check('list entry has members (W5)', Array.isArray(listed.members), `keys: ${Object.keys(listed).join(', ')}`)
  check('list entry has lastMessage (W5)', Object.prototype.hasOwnProperty.call(listed, 'lastMessage'), `keys: ${Object.keys(listed).join(', ')}`)
  if (Array.isArray(listed.members) && listed.members.length > 0) {
    check('members entries have userId', listed.members.every((m) => typeof m.userId === 'string'))
    check('members entries have displayName', listed.members.every((m) => typeof m.displayName === 'string'))
  }
  console.log(`   list entry keys: ${Object.keys(listed).join(', ')}`)
}

// ── 5. POST messages with a clientMessageId → {message, deduplicated} ──
step(5, 'Kirim pesan dengan clientMessageId (idempoten)')
const clientMessageId = randomUUID()
const sent1 = await post(a.auth.accessToken, `/conversations/${roomId}/messages`, {
  clientMessageId,
  body: 'pesan pertama dari harness',
})
const sent2 = await post(a.auth.accessToken, `/conversations/${roomId}/messages`, {
  clientMessageId,
  body: 'pesan pertama dari harness',
})
check('send → 200', sent1.status === 200, `HTTP ${sent1.status}`)
check('send → {message, deduplicated:false}', sent1.body?.message != null && sent1.body?.deduplicated === false, JSON.stringify(sent1.body?.deduplicated))
check('message.id is a uuid', uuidRe.test(sent1.body?.message?.id ?? ''))
check('message.seq is a positive number', typeof sent1.body?.message?.seq === 'number' && sent1.body?.message?.seq > 0)
check('message.clientMessageId echoes', sent1.body?.message?.clientMessageId === clientMessageId)
check('message.body echoes', sent1.body?.message?.body === 'pesan pertama dari harness')
check('retry → deduplicated:true', sent2.body?.deduplicated === true, JSON.stringify(sent2.body?.deduplicated))
check('retry returns the same message id', sent1.body?.message?.id === sent2.body?.message?.id)
const msg1 = sent1.body.message
console.log(`   message=${msg1.id} seq=${msg1.seq} dedup(first)=${sent1.body.deduplicated} dedup(retry)=${sent2.body.deduplicated}`)

// One more message so the ordering assertion in step 6 is observable even on a
// freshly reset database (with one message, ascending and descending are identical).
const msg2 = (await post(a.auth.accessToken, `/conversations/${roomId}/messages`, {
  clientMessageId: randomUUID(),
  body: 'pesan kedua dari harness',
})).body.message
console.log(`   second message=${msg2.id} seq=${msg2.seq}`)

// ── 6. GET messages → {items, nextCursor}, oldest→newest ─────────────
step(6, 'GET /v1/conversations/:id/messages')
const page = await get(a.auth.accessToken, `/conversations/${roomId}/messages`)
check('GET messages → 200', page.status === 200, `HTTP ${page.status}`)
check('body has items array', Array.isArray(page.body?.items), JSON.stringify(page.body))
check('body has nextCursor (number|null)', page.body?.nextCursor == null || typeof page.body?.nextCursor === 'number')
const items = page.body?.items ?? []
const seqs = items.map((m) => m.seq)
check('sent message is present', items.some((m) => m.id === msg1.id), `msg ${msg1.id} missing`)
check('second message is present', items.some((m) => m.id === msg2.id), `msg ${msg2.id} missing`)
// The task specifies oldest→newest. The service currently orders desc; this is
// asserted rather than weakened, and the observed order is printed below.
const ascending = seqs.every((s, i) => i === 0 || s >= seqs[i - 1])
check('items ordered oldest→newest (ascending seq)', ascending, `observed seq order: [${seqs.join(', ')}]`)
console.log(`   items=${items.length} nextCursor=${JSON.stringify(page.body?.nextCursor)} seqs=[${seqs.join(', ')}]`)

// ── 7. WebSocket: subscribe, other user sends, envelope names the messageId ──
step(7, 'WebSocket dengan ?token=, subscribe, B kirim, envelope sampai')
const aSocket = await connect(a.auth.accessToken, 'A')
check('socket A opened', aSocket.ws !== null)
aSocket.ws?.send(JSON.stringify({ type: 'conversation.subscribe', payload: { conversationId: roomId } }))
await wait(700)

const bSent = await post(b.auth.accessToken, `/conversations/${roomId}/messages`, {
  clientMessageId: randomUUID(),
  body: 'pesan dari B lewat socket',
})
check('B send → 200', bSent.status === 200, `HTTP ${bSent.status}`)
const msgB = bSent.body.message
await wait(1200)

const created = aSocket.received.filter((e) => e.type === 'message.created')
const ours = created.find((e) => e.payload?.messageId === msgB.id)
check('a message.created envelope arrived for B\'s message', ours !== undefined, `received types: ${aSocket.received.map((e) => e.type).join(', ')}`)
if (ours) {
  check('envelope names conversationId', ours.conversationId === roomId, JSON.stringify(ours.conversationId))
  check('envelope names conversationSeq', typeof ours.conversationSeq === 'number', JSON.stringify(ours.conversationSeq))
  check('payload names messageId', ours.payload?.messageId === msgB.id, JSON.stringify(ours.payload))
  check('payload names senderId', ours.payload?.senderId === b.auth.user.id, JSON.stringify(ours.payload?.senderId))
  check('payload names conversationId', ours.payload?.conversationId === roomId, JSON.stringify(ours.payload?.conversationId))
  // Rule 1: no event carries content — ids only, no body.
  check('payload carries no body (ids only)', !('body' in ours.payload), JSON.stringify(ours.payload))
  check('envelope has eventId', typeof ours.eventId === 'string')
  check('envelope has schemaVersion', ours.schemaVersion === 1, JSON.stringify(ours.schemaVersion))
  check('envelope has serverTime', typeof ours.serverTime === 'string')
  console.log(`   envelope eventId=${ours.eventId} conversationSeq=${ours.conversationSeq} payload keys=[${Object.keys(ours.payload).join(', ')}]`)
}

// ── 8. GET /v1/conversations/:id/events?sinceSeq=0 ──────────────────
step(8, 'GET /v1/conversations/:id/events?sinceSeq=0')
const sync = await get(a.auth.accessToken, `/conversations/${roomId}/events?sinceSeq=0`)
check('GET events → 200', sync.status === 200, `HTTP ${sync.status}`)
check('body has entries array', Array.isArray(sync.body?.entries), JSON.stringify(sync.body))
check('body has latestSeq number', typeof sync.body?.latestSeq === 'number')
check('body has hasMore boolean', typeof sync.body?.hasMore === 'boolean')
const entries = sync.body?.entries ?? []
const entrySeqs = entries.map((e) => e.seq)
const entryAscending = entrySeqs.every((s, i) => i === 0 || s >= entrySeqs[i - 1])
check('entries ordered by seq ascending', entryAscending, `observed: [${entrySeqs.join(', ')}]`)
check('our messages appear as kind:message', [msg1.id, msg2.id, msgB.id].every((id) => entries.some((e) => e.kind === 'message' && e.message?.id === id)))
check('message entries are kind message', entries.filter((e) => e.kind === 'message').length > 0)
console.log(`   entries=${entries.length} latestSeq=${sync.body.latestSeq} hasMore=${sync.body.hasMore} kinds=[${[...new Set(entries.map((e) => e.kind))].join(', ')}]`)

// ── 9. POST receipts {upToSeq, status:'READ'} → unread 0 ─────────────
step(9, 'POST /v1/conversations/:id/receipts lalu unread = 0')
const upToSeq = sync.body.latestSeq
const receipt = await post(a.auth.accessToken, `/conversations/${roomId}/receipts`, {
  upToSeq,
  status: 'READ',
})
check('receipts → 200', receipt.status === 200, `HTTP ${receipt.status}`)
check('receipts → advanced:true', receipt.body?.advanced === true, JSON.stringify(receipt.body))
check('receipts → lastReadSeq === upToSeq', receipt.body?.lastReadSeq === upToSeq, JSON.stringify(receipt.body))
const afterReceipt = await get(a.auth.accessToken, '/conversations')
const roomAfter = Array.isArray(afterReceipt.body) ? afterReceipt.body.find((c) => c.id === roomId) : null
check('GET /conversations → unread 0', roomAfter?.unread === 0, JSON.stringify(roomAfter?.unread))
console.log(`   upToSeq=${upToSeq} lastReadSeq=${receipt.body?.lastReadSeq} unread=${roomAfter?.unread}`)

// ── 10. Garbage socket token → closed with 4401 ─────────────────────
step(10, 'Socket dengan token sampah ditutup dengan 4401')
const bad = await connectExpectingClose('this-is-not-a-valid-token')
check('garbage token socket closed with 4401', bad.closedCode() === 4401, `closed with ${bad.closedCode() ?? 'never'}`)
console.log(`   close code = ${bad.closedCode()}`)

// ── Cleanup: close sockets, revoke the sessions this run opened ─────
aSocket.ws?.close()
bad.ws?.close()
for (const who of [
  { token: a.auth.accessToken, sid: sessionIdOf(a.auth.accessToken), name: 'A' },
  { token: b.auth.accessToken, sid: sessionIdOf(b.auth.accessToken), name: 'B' },
]) {
  const revoke = await fetch(`${API}/auth/sessions/${who.sid}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${who.token}` },
  })
  console.log(`cleanup: revoked ${who.name}'s session ${who.sid} → HTTP ${revoke.status}`)
}

console.log(`\n${failures === 0 ? 'PASS' : 'FAIL'} — ${failures} assertion(s) failed.`)
process.exit(failures === 0 ? 0 : 1)
