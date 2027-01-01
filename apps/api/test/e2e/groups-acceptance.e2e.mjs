/**
 * G-01, G-02 and G-08 end to end — the group lifecycle, over the wire.
 *
 * Drives a real API and a real gateway in the order a client would: real HTTP on 4000, real sockets
 * on 4001, no mocks and no stubs. `groups.spec.ts` calls the service against a real database; this
 * calls the routes against a running server, which is the only way to see the things a service test
 * cannot: the status codes a client branches on, the events another person's socket receives, and
 * whether a group holding two people still leaves their direct chat alone.
 *
 * Every clause of G-01, G-02 and G-08 in `docs/product/P0_TRACEABILITY.md` is asserted, plus the
 * boundary the slice rests on: a group **is** a conversation, so a message sent into one reaches the
 * other member over the socket and reads back from the same store.
 *
 * Not part of `pnpm test` — it needs a running server. Run it with:
 *
 *   pnpm db:reset && pnpm db:seed
 *   pnpm --filter @willow/api start         # in another shell, or ./scripts/start-all.sh api
 *   pnpm --filter @willow/api test:e2e:groups
 *
 * Fresh phone numbers every run: OTP requests are rate limited per phone for a full hour, so a
 * second run inside the hour with the same numbers cannot sign in. The accounts it makes, and the
 * organizations, workspaces and groups it creates, are named with a timestamp for the same reason.
 *
 * Expected result: `24 of 24 clauses observed true`, exit 0. It printed 23 of 24 before `5f4aa63`,
 * on G-02.1, which answered HTTP 500 when somebody who had left was added back.
 */

import WebSocket from 'ws'

const API = 'http://localhost:4000/v1'
const WS = 'ws://localhost:4001'

const results = []
function check(id, label, ok, detail) {
  results.push({ id, label, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id.padEnd(7)} ${label}\n              ${detail}`)
}

async function api(method, path, token, body) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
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

async function signIn(phone, installationId) {
  const requested = await api('POST', '/auth/otp/request', null, { phone })
  const code = requested.body?.devCode
  if (!code) throw new Error(`no devCode for ${phone}: ${JSON.stringify(requested.body)}`)
  const verified = await api('POST', '/auth/otp/verify', null, {
    otpToken: requested.body.otpToken,
    code,
    device: { installationId, platform: 'web' },
  })
  if (!verified.body?.accessToken)
    throw new Error(`verify failed for ${phone}: ${JSON.stringify(verified.body)}`)
  return {
    token: verified.body.accessToken,
    id: verified.body.user.id,
    name: verified.body.user.displayName,
  }
}

const rolesOf = (response) =>
  (response.body?.members ?? []).map((m) => `${m.user.displayName}:${m.role}`).join(' ')
const ownersIn = (response) => (response.body?.members ?? []).filter((m) => m.role === 'OWNER').length
const findGroupOf = async (token, conversationId) => {
  const list = await api('GET', '/groups', token)
  return (list.body?.groups ?? []).find((g) => g.conversationId === conversationId)
}

const stamp = String(Date.now()).slice(-6)
const uuid = (tail) => `${stamp.padStart(8, '0')}-${tail}-4000-8000-000000000000`
const owner = await signIn(`+62 811 88${stamp}1`, uuid('0001'))
const friend = await signIn(`+62 811 88${stamp}2`, uuid('0002'))
const outsider = await signIn(`+62 811 88${stamp}3`, uuid('0003'))
console.log(`three real sessions: ${owner.name}, ${friend.name}, ${outsider.name}\n`)

/* ─────────────────────── G-01: create, edit, delete, leave a group ─────────── */

const created = await api('POST', '/groups', owner.token, {
  name: 'Ronda Malam',
  memberIds: [friend.id],
})
const groupId = created.body?.id
check(
  'G-01.1',
  'POST /groups creates it with the creator as OWNER',
  created.status === 201 && created.body.myRole === 'OWNER' && created.body.members.length === 2,
  `HTTP ${created.status}, myRole=${created.body?.myRole}, ${rolesOf(created)}`,
)

const read = await api('GET', `/groups/${groupId}`, friend.token)
check(
  'G-01.2',
  'a fresh read shows both members and exactly one owner',
  read.status === 200 && read.body.members.length === 2 && ownersIn(read) === 1,
  `HTTP ${read.status}, ${rolesOf(read)}`,
)

const memberEdit = await api('PATCH', `/groups/${groupId}`, friend.token, { name: 'Direbut' })
check(
  'G-01.3',
  'a plain member may not edit the group',
  memberEdit.status === 403 && memberEdit.body?.error === 'ACTION_NOT_AVAILABLE',
  `HTTP ${memberEdit.status}, ${memberEdit.body?.error} on ${memberEdit.body?.action}`,
)

const renamed = await api('PATCH', `/groups/${groupId}`, owner.token, { name: 'Ronda Pagi' })
check(
  'G-01.4',
  'the owner may edit it',
  renamed.status === 200 && renamed.body.name === 'Ronda Pagi',
  `HTTP ${renamed.status}, name=${renamed.body?.name}`,
)

const oldRoute = await api('PATCH', `/groups/${groupId}/status`, owner.token, { status: 'ACTIVE' })
check(
  'G-01.5',
  'the status route is gone rather than surviving unguarded',
  oldRoute.status === 404,
  `HTTP ${oldRoute.status} — a live route would answer 200, 400 or 405`,
)

const outsiderList = await api('GET', '/groups', outsider.token)
const outsiderRead = await api('GET', `/groups/${groupId}`, outsider.token)
check(
  'G-01.6',
  'somebody outside can neither list it nor address it',
  outsiderList.status === 200 && outsiderList.body.groups.length === 0 && outsiderRead.status === 404,
  `list HTTP ${outsiderList.status} with ${outsiderList.body?.groups?.length} groups, read HTTP ${outsiderRead.status}`,
)

const leaveAsMember = await api('POST', `/groups/${groupId}/leave`, friend.token)
const afterMemberLeave = await api('GET', `/groups/${groupId}`, friend.token)
check(
  'G-01.7',
  'a member can leave, and cannot read the group afterwards',
  leaveAsMember.status === 204 && afterMemberLeave.status === 404,
  `leave HTTP ${leaveAsMember.status}, read after HTTP ${afterMemberLeave.status}`,
)

const doomed = await api('POST', '/groups', owner.token, {
  name: 'Dihapus',
  memberIds: [friend.id],
})
const deleted = await api('DELETE', `/groups/${doomed.body.id}`, owner.token)
const goneForOwner = await api('GET', `/groups/${doomed.body.id}`, owner.token)
const goneForMember = await api('GET', `/groups/${doomed.body.id}`, friend.token)
const listedAfter = await api('GET', '/groups', friend.token)
check(
  'G-01.8',
  'the owner deleting the group takes it from every member, not just from the owner',
  doomed.status === 201 &&
    deleted.status === 204 &&
    goneForOwner.status === 404 &&
    goneForMember.status === 404 &&
    !(listedAfter.body?.groups ?? []).some((g) => g.id === doomed.body.id),
  `delete HTTP ${deleted.status}, read HTTP ${goneForOwner.status} as owner and ${goneForMember.status} as member, still listed: false`,
)

/* ───────────────────────────── G-02: admins, exactly one owner ────────────── */

const addedBack = await api('POST', `/groups/${groupId}/members`, owner.token, {
  userIds: [friend.id],
})
check(
  'G-02.1',
  'adding back somebody who left works, instead of failing on their old membership row',
  [200, 201].includes(addedBack.status) && addedBack.body.members.length === 2,
  `HTTP ${addedBack.status}, ${rolesOf(addedBack)} — this answered 500 before the fix in this branch`,
)

const promoted = await api('PATCH', `/groups/${groupId}/members/${friend.id}`, owner.token, {
  role: 'ADMIN',
})
check(
  'G-02.2',
  'a member is promoted to ADMIN',
  promoted.status === 200 &&
    promoted.body.members.find((m) => m.user.id === friend.id)?.role === 'ADMIN',
  `HTTP ${promoted.status}, ${rolesOf(promoted)}`,
)

const adminEdit = await api('PATCH', `/groups/${groupId}`, friend.token, {
  description: 'Dijadwalkan bergiliran',
})
check(
  'G-02.3',
  'the admin can then do what a plain member could not',
  adminEdit.status === 200,
  `HTTP ${adminEdit.status}, description=${adminEdit.body?.description}`,
)

const demoted = await api('PATCH', `/groups/${groupId}/members/${friend.id}`, owner.token, {
  role: 'MEMBER',
})
check(
  'G-02.4',
  'and can be demoted again',
  demoted.status === 200 &&
    demoted.body.members.find((m) => m.user.id === friend.id)?.role === 'MEMBER',
  `HTTP ${demoted.status}, ${rolesOf(demoted)}`,
)

const ownerLeave = await api('POST', `/groups/${groupId}/leave`, owner.token)
check(
  'G-02.5',
  'the sole owner may not leave, or the group would be ownerless',
  ownerLeave.status === 409 && ownerLeave.body?.error === 'OWNER_MUST_TRANSFER',
  `HTTP ${ownerLeave.status}, ${ownerLeave.body?.error}`,
)

const transfer = await api('PATCH', `/groups/${groupId}/members/${friend.id}`, owner.token, {
  role: 'OWNER',
})
check(
  'G-02.6',
  'promoting somebody to OWNER transfers it instead of adding a second one',
  transfer.status === 200 &&
    ownersIn(transfer) === 1 &&
    transfer.body.members.find((m) => m.user.id === friend.id)?.role === 'OWNER' &&
    transfer.body.members.find((m) => m.user.id === owner.id)?.role === 'ADMIN',
  `HTTP ${transfer.status}, ${rolesOf(transfer)}`,
)

const formerOwnerLeaves = await api('POST', `/groups/${groupId}/leave`, owner.token)
check(
  'G-02.7',
  'the former owner may now leave, because somebody else owns it',
  formerOwnerLeaves.status === 204,
  `HTTP ${formerOwnerLeaves.status}`,
)

const selfRemoval = await api('DELETE', `/groups/${groupId}/members/${friend.id}`, friend.token)
const goneAsFriend = await api('GET', `/groups/${groupId}`, friend.token)
check(
  'G-02.8',
  'naming yourself on the member route is leaving, and the last one out takes the room',
  selfRemoval.status === 204 && goneAsFriend.status === 404,
  `DELETE own id HTTP ${selfRemoval.status}, read after HTTP ${goneAsFriend.status}`,
)

const solo = await api('POST', '/groups', owner.token, { name: 'Sendirian' })
const soloLeave = await api('POST', `/groups/${solo.body.id}/leave`, owner.token)
const soloGone = await api('GET', `/groups/${solo.body.id}`, owner.token)
check(
  'G-02.9',
  'a group with one member: leaving deletes it rather than emptying it',
  solo.status === 201 && soloLeave.status === 204 && soloGone.status === 404,
  `create HTTP ${solo.status}, leave HTTP ${soloLeave.status}, read after HTTP ${soloGone.status}`,
)

/* A titled room made through the conversation route, on the path a client uses: an organization,
 * a workspace, and a room in it. The Group row hangs off that room, so the group routes must see it
 * and the creator must own it. */
const org = await api('POST', '/organizations', owner.token, {
  name: 'Ronda RT',
  slug: `ronda-rt-${stamp}`,
})
const workspace = await api('POST', '/workspaces', owner.token, {
  organizationId: org.body?.id,
  name: 'Ronda Malam',
})
/* Invitation then acceptance, because a workspace refuses somebody the organization does not have:
 * `NOT_AN_ORGANIZATION_MEMBER`. This is the path a real second person takes. */
const invitation = await api('POST', `/organizations/${org.body?.id}/invitations`, owner.token, {
  role: 'MEMBER',
  maxUses: 1,
  expiresInHours: 1,
})
const joined = await api('POST', '/organizations/join', friend.token, { code: invitation.body?.code })
const invited = await api('POST', `/workspaces/${workspace.body?.id}/members`, owner.token, {
  userId: friend.id,
  role: 'MEMBER',
})
const titled = await api('POST', '/conversations', owner.token, {
  scope: 'ORGANIZATION',
  workspaceId: workspace.body?.id,
  memberIds: [friend.id],
  title: 'Rapat Proyek',
})
const titledGroup = await findGroupOf(owner.token, titled.body?.id)
const titledAsFriend = await findGroupOf(friend.token, titled.body?.id)
const roomList = await api('GET', '/conversations', owner.token)
// The list answers with a bare array, not an envelope: `[...]`, not `{ conversations: [...] }`.
const rooms = Array.isArray(roomList.body)
  ? roomList.body
  : (roomList.body?.conversations ?? roomList.body?.items ?? [])
const room = rooms.find((c) => c.id === titled.body?.id)
check(
  'G-02.10',
  'a titled room made by POST /conversations is a group, and its creator owns it',
  titled.status === 201 &&
    invitation.status === 201 &&
    [200, 201].includes(joined.status) && // joining answers 200, not 201
    invited.status === 201 &&
    room?.title === 'Rapat Proyek' &&
    titledGroup?.myRole === 'OWNER' &&
    titledAsFriend?.myRole === 'MEMBER',
  `organization HTTP ${org.status}, invitation HTTP ${invitation.status}, join HTTP ${joined.status},` +
    ` workspace member HTTP ${invited.status}, room HTTP ${titled.status}` +
    ` title=${JSON.stringify(room?.title)}; myRole owner=${titledGroup?.myRole ?? 'absent'} member=${titledAsFriend?.myRole ?? 'absent'}`,
)

/*
 * G-02.11. The count a group reports and the members it lists are the same question, so a client
 * that shows one and a client that shows the other must not disagree. It did: the count came from
 * the group's role rows while the list came from membership, and every room that predates the role
 * rows — the seeded workspaces among them — reported nobody. `groups.spec.ts` covers that shape
 * against a database; this covers the agreement of the two routes in the running product.
 */
const listedGroups = await api('GET', '/groups', owner.token)
const disagreements = []
for (const group of listedGroups.body?.groups ?? []) {
  const one = await api('GET', `/groups/${group.id}`, owner.token)
  if (one.status !== 200) {
    disagreements.push(`${group.name}: read HTTP ${one.status}`)
  } else if (group.memberCount !== one.body.members.length) {
    disagreements.push(
      `${group.name}: the list says ${group.memberCount}, the members it lists number ${one.body.members.length}`,
    )
  }
}
check(
  'G-02.11',
  'the number of members a group reports is the number of members it lists',
  (listedGroups.body?.groups ?? []).length > 0 && disagreements.length === 0,
  disagreements.length
    ? disagreements.join('; ')
    : `${listedGroups.body.groups.length} groups, each count equal to its member list` +
      ` (${listedGroups.body.groups.map((g) => `${g.name}=${g.memberCount}`).join(', ')})`,
)

/* ───────────────────────────── G-08: description and photo ───────────────── */

const photo = 'https://example.test/ronda-pagi.jpg'
const withPhoto = await api('PATCH', `/groups/${titledGroup.id}`, owner.token, {
  description: 'Setiap Sabtu, depan pos',
  photoUrl: photo,
})
const readBack = await api('GET', `/groups/${titledGroup.id}`, friend.token)
check(
  'G-08.1',
  'the description and the photo pointer survive a fresh read by somebody else',
  withPhoto.status === 200 &&
    readBack.status === 200 &&
    readBack.body.description === 'Setiap Sabtu, depan pos' &&
    readBack.body.photoUrl === photo,
  `HTTP ${withPhoto.status}, description=${JSON.stringify(readBack.body?.description)}, photoUrl=${JSON.stringify(readBack.body?.photoUrl)}`,
)

const cleared = await api('PATCH', `/groups/${titledGroup.id}`, owner.token, { photoUrl: null })
const readCleared = await api('GET', `/groups/${titledGroup.id}`, friend.token)
check(
  'G-08.2',
  'clearing the photo is an update, not a no-op',
  cleared.status === 200 && readCleared.body.photoUrl === null,
  `HTTP ${cleared.status}, photoUrl=${JSON.stringify(readCleared.body?.photoUrl)}`,
)

/* ───────────── the boundary: a group is a conversation, sockets included ──── */

function connect(token) {
  return new Promise((resolve) => {
    const socket = new WebSocket(`${WS}?token=${encodeURIComponent(token)}`)
    const events = []
    socket.on('message', (raw) => events.push(JSON.parse(raw.toString())))
    socket.on('open', () => resolve({ socket, events }))
    socket.on('error', (error) => resolve({ socket: null, events, error: String(error) }))
  })
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const spoken = await api('POST', '/groups', owner.token, { name: 'Soket', memberIds: [friend.id] })
const ownerSocket = await connect(owner.token)
const friendSocket = await connect(friend.token)
const subscribed = [ownerSocket, friendSocket].every((c) => c.socket)
for (const client of [ownerSocket, friendSocket]) {
  client.socket?.send(
    JSON.stringify({
      type: 'conversation.subscribe',
      payload: { conversationId: spoken.body.conversationId },
    }),
  )
}
await wait(500)

const sent = await api('POST', `/conversations/${spoken.body.conversationId}/messages`, owner.token, {
  clientMessageId: crypto.randomUUID(),
  body: 'Pesan di dalam grup',
})
const messageId = sent.body?.message?.id
await wait(1200)

const delivered = friendSocket.events.filter(
  (e) => e.type === 'message.created' && e.payload?.messageId === messageId,
)
check(
  'G-01.9',
  'a message into a group reaches the other member over the socket',
  subscribed && sent.status === 200 && delivered.length === 1 && delivered[0].payload.senderId === owner.id,
  `both sockets open: ${subscribed}, send HTTP ${sent.status}, message.created on the other socket: ${delivered.length}` +
    `, senderId matches: ${delivered[0]?.payload?.senderId === owner.id}`,
)

const history = await api(
  'GET',
  `/conversations/${spoken.body.conversationId}/messages`,
  friend.token,
)
const stored = (history.body?.items ?? []).find((m) => m.id === messageId)
check(
  'G-01.10',
  'and is readable back from the room, which is the same store',
  history.status === 200 && Boolean(stored) && stored.body === 'Pesan di dalam grup',
  `HTTP ${history.status}, ${history.body?.items?.length} item(s) read back`,
)

const outsiderIsSomebodyElse = outsider.id !== owner.id && outsider.id !== friend.id
const stranger = await connect(outsider.token)
stranger.socket?.send(
  JSON.stringify({
    type: 'conversation.subscribe',
    payload: { conversationId: spoken.body.conversationId },
  }),
)
await wait(600)
const strangerHeard = stranger.events.filter((e) => e.type === 'message.created')
const strangerRefused = stranger.events.some((e) => e.type === 'conversation.subscription_refused')
const strangerRevoked = stranger.events.some((e) => e.type === 'security.session_revoked')
check(
  'G-01.11',
  'somebody outside the group is refused the subscription without revoking their session and hears nothing',
  outsiderIsSomebodyElse && strangerHeard.length === 0 && strangerRefused && !strangerRevoked,
  `outsider events: ${JSON.stringify(stranger.events.map((e) => e.type).slice(0, 3))}`,
)

/* the regression this slice fixed: a group holding both people must not swallow the direct chat */
const directOne = await api('POST', '/conversations', owner.token, {
  scope: 'PERSONAL',
  memberIds: [friend.id],
})
const directTwo = await api('POST', '/conversations', owner.token, {
  scope: 'PERSONAL',
  memberIds: [friend.id],
})
check(
  'G-01.12',
  'a group holding both people does not replace their direct conversation',
  directOne.status === 201 &&
    directTwo.body?.id === directOne.body.id &&
    directTwo.body?.type === 'DIRECT',
  `first HTTP ${directOne.status} type=${directOne.body?.type}, second call returned the same room: ${directTwo.body?.id === directOne.body.id}`,
)

for (const client of [ownerSocket, friendSocket, stranger]) client.socket?.close()
await api('DELETE', `/groups/${spoken.body.id}`, owner.token)
await api('DELETE', `/groups/${titledGroup.id}`, owner.token)

/* ───────────────────────────────────────────────────────────── verdict ────── */

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length} of ${results.length} clauses observed true`)
if (failed.length > 0) {
  console.log('failed: ' + failed.map((r) => `${r.id} ${r.label}`).join('; '))
  process.exit(1)
}
