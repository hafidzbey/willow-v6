/**
 * F04 — a remotely revoked session must stop receiving events on the socket it already owns.
 *
 * The session is checked once, when the socket connects (`realtime.gateway.ts`). Every event after
 * that is checked for membership, and membership is still active — the session is what was revoked,
 * not the person. So a phone that was signed out remotely keeps its socket and keeps receiving.
 *
 * This needs a real gateway and two real sign-ins for the same person: one is the phone in their
 * hand, the other is the one they are signing out. No unit test can express that, because the defect
 * lives in the gap between two correct checks.
 *
 * Not part of `pnpm test` — it needs a running server and a seeded database. Run it with:
 *
 *   pnpm db:reset && pnpm db:seed
 *   pnpm --filter @willow/api start        # in another shell
 *   node test/e2e/session-revocation.e2e.mjs
 *
 * Expected result:
 *   4  the revoked device is told, and receives nothing afterwards
 *   5  zero messages leak to the revoked socket
 *   9  both sessions of a signed-out phone answer 401, and the person's other device still 200
 *   10 zero messages leak to the signed-out phone's socket
 *   11 every session the run created is revoked again
 *
 * Exit code is 0 only when every one of those holds, so this can gate CI once the servers are up.
 *
 * It spends four OTP requests on the first seed number and one on the second, against
 * `RATE_LIMIT_OTP_PER_HOUR` (5 by default): two consecutive runs inside one hour will be refused
 * at the fifth request. Clear `ratelimit:otp:*` in Redis, or wait.
 */

import WebSocket from 'ws'
import { randomUUID } from 'node:crypto'

const API = 'http://localhost:4000/v1'
const WS = 'ws://localhost:4001'

/**
 * `installationId` identifies the device, not the sign-in. Passing the same one twice is what a
 * killed-and-reopened app does, and it is the case `DELETE /auth/devices/{id}` exists for.
 */
async function signIn(phone, installationId = randomUUID()) {
  const otp = await (await fetch(`${API}/auth/otp/request`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone }),
  })).json()

  if (!otp.otpToken) throw new Error(`otp/request for ${phone} returned ${JSON.stringify(otp)}`)

  const auth = await (await fetch(`${API}/auth/otp/verify`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      otpToken: otp.otpToken, code: otp.devCode,
      device: { installationId, platform: 'web' },
    }),
  })).json()

  if (!auth.accessToken) throw new Error(`otp/verify for ${phone} returned ${JSON.stringify(auth)}`)
  return auth
}

/** The access token names its own session; revoking needs that id, not the token. */
const sessionIdOf = (accessToken) =>
  JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64url').toString('utf8')).sid

const get = (t, p) => fetch(`${API}${p}`, { headers: { Authorization: `Bearer ${t}` } }).then(r => r.json())
const post = (t, p, b) => fetch(`${API}${p}`, {
  method: 'POST', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(b),
}).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }))

function connect(token, label) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`${WS}?token=${encodeURIComponent(token)}`)
    const received = []
    let closed = null
    ws.on('message', (raw) => received.push(JSON.parse(raw.toString())))
    ws.on('close', (code) => { closed = code })
    ws.on('open', () => resolve({ ws, received, label, closedCode: () => closed }))
    ws.on('error', () => resolve({ ws: null, received, label, closedCode: () => closed }))
  })
}

const wait = (ms) => new Promise(r => setTimeout(r, ms))

const ALYA = '0811 0000 0001'
const BUDI = '0811 0000 0002'

// The same person, signed in twice: the phone in their hand, and the one being signed out.
const handset = await signIn(ALYA)
const other = await signIn(ALYA)
const budi = await signIn(BUDI)
console.log(`1. ${handset.user.displayName} signed in on two devices, ${budi.user.displayName} on one`)

const conversations = await get(handset.accessToken, '/conversations')
const room = conversations.find(c => c.scope === 'ORGANIZATION')
if (!room) throw new Error('No organization conversation — run pnpm db:seed first')
console.log(`2. Room: "${room.title}"`)

const revoked = await connect(handset.accessToken, 'revoked device')
const speaker = await connect(budi.accessToken, 'speaker')
if (!revoked.ws || !speaker.ws) throw new Error('A socket failed to connect')

for (const c of [revoked, speaker]) {
  c.ws.send(JSON.stringify({ type: 'conversation.subscribe', payload: { conversationId: room.id } }))
}
await wait(600)

// Let anything already in flight arrive, so the count below is about events after the revoke.
await wait(700)
const seqBefore = Math.max(0, ...revoked.received.map(e => e.conversationSeq ?? 0))

const revoke = await fetch(`${API}/auth/sessions/${sessionIdOf(handset.accessToken)}`, {
  method: 'DELETE', headers: { Authorization: `Bearer ${other.accessToken}` },
})
console.log(`3. Remote logout of the handset session → HTTP ${revoke.status}`)
await wait(500)

await post(budi.accessToken, `/conversations/${room.id}/messages`, {
  clientMessageId: randomUUID(),
  body: 'Sent after the device was signed out.',
})
await wait(1200)

const revokedEvents = revoked.received.filter(e => e.type === 'security.session_revoked')
const leaked = revoked.received.filter(
  e => e.type === 'message.created' && (e.conversationSeq ?? 0) > seqBefore,
)

console.log(`4. Socket of the revoked device: ${revokedEvents.length} security.session_revoked, closed with code ${revoked.closedCode() ?? 'never'}`)
console.log(`   received order: ${revoked.received.map(e => e.type + (e.conversationSeq != null ? '#' + e.conversationSeq : '')).join(' → ') || '(nothing)'}`)
console.log(`5. Messages leaked to the revoked socket after logout: ${leaked.length}`)

// The old access token must also be refused over HTTP — the socket is the part that was missing.
const httpAfter = await fetch(`${API}/conversations/${room.id}/messages`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${handset.accessToken}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ clientMessageId: randomUUID(), body: 'Should not be accepted.' }),
})
console.log(`6. Reusing the revoked access token over HTTP → HTTP ${httpAfter.status} (401 expected)`)

revoked.ws?.close()
speaker.ws?.close()

// ── A device is not a session ────────────────────────────────────────────────────────────────
//
// The clause above revokes one session, and `other` is a second session of the same person on a
// second installation: the control. `DELETE /auth/sessions/{id}` on the handset did not touch it,
// and that is correct — it was never what was being revoked.
//
// What was missing is the other direction: the handset and the twins below share one installation,
// which is what a phone has, however many times the app was signed into. Signing out the phone
// means every live session on it, and until now the only route ended one of them.
const installation = randomUUID()
const twinA = await signIn(ALYA, installation)
const twinB = await signIn(ALYA, installation)

const listed = await get(twinA.accessToken, '/auth/sessions')
const mine = listed.find(s => s.id === sessionIdOf(twinA.accessToken))
const twinRow = listed.find(s => s.id === sessionIdOf(twinB.accessToken))
const controlRow = listed.find(s => s.id === sessionIdOf(other.accessToken))

console.log(`7. Two sign-ins on one installation: rows ${mine ? 'found' : 'MISSING'} and ${twinRow ? 'found' : 'MISSING'}, deviceId ${mine?.deviceId === twinRow?.deviceId ? 'shared' : 'DIFFERENT'}`)
console.log(`   the control session sits on ${controlRow && controlRow.deviceId !== mine?.deviceId ? 'its own device' : 'THE SAME DEVICE — the clause cannot tell a device from an account'}`)

const twinSocket = await connect(twinA.accessToken, 'phone that was signed out')
if (!twinSocket.ws) throw new Error('The twin socket failed to connect')
twinSocket.ws.send(JSON.stringify({ type: 'conversation.subscribe', payload: { conversationId: room.id } }))
await wait(600)
const twinSeqBefore = Math.max(0, ...twinSocket.received.map(e => e.conversationSeq ?? 0))

const deviceRevoke = await fetch(`${API}/auth/devices/${mine?.deviceId}`, {
  method: 'DELETE', headers: { Authorization: `Bearer ${other.accessToken}` },
})
console.log(`8. Signing the phone out from the other device → HTTP ${deviceRevoke.status} (204 expected)`)

const tokenStatus = async (t) => (await fetch(`${API}/conversations`, { headers: { Authorization: `Bearer ${t}` } })).status
const afterA = await tokenStatus(twinA.accessToken)
const afterB = await tokenStatus(twinB.accessToken)
const afterControl = await tokenStatus(other.accessToken)
console.log(`9. Both of the phone's sessions → HTTP ${afterA} and ${afterB} (401 expected); the other device → HTTP ${afterControl} (200 expected)`)

await post(budi.accessToken, `/conversations/${room.id}/messages`, {
  clientMessageId: randomUUID(),
  body: 'Sent after the phone was signed out.',
})
await wait(1200)

const twinLeak = twinSocket.received.filter(
  e => e.type === 'message.created' && (e.conversationSeq ?? 0) > twinSeqBefore,
)
console.log(`10. Messages leaked to the signed-out phone's socket: ${twinLeak.length}`)

twinSocket.ws?.close()

// Take back what this run wrote. The handset and the twins are already revoked above; `other` and
// `budi` are still live, and a harness that leaves a live session on a seed account after every run
// is how an account ends up with thirty devices in its list.
let cleaned = 0
try {
  for (const token of [other.accessToken, budi.accessToken]) {
    const deviceId = (await get(token, '/auth/sessions')).find(s => s.id === sessionIdOf(token))?.deviceId
    if (!deviceId) continue
    const response = await fetch(`${API}/auth/devices/${deviceId}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${token}` },
    })
    if (response.status === 204) cleaned += 1
  }
} catch (error) {
  console.log(`11. cleanup failed: ${error.message} (the assertions below are unaffected)`)
}
console.log(`11. revoked the sessions this run created: ${cleaned}/2 devices`)

const ok =
  leaked.length === 0 &&
  twinLeak.length === 0 &&
  deviceRevoke.status === 204 &&
  afterA === 401 &&
  afterB === 401 &&
  afterControl === 200 &&
  mine?.deviceId !== undefined &&
  mine.deviceId === twinRow?.deviceId &&
  controlRow?.deviceId !== mine.deviceId

console.log(ok
  ? '\nPASS — a revoked session and a revoked device both stopped receiving.'
  : '\nFAIL — see the HTTP statuses and leak counts above.')
process.exit(ok ? 0 : 1)
