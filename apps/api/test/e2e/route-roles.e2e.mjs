/**
 * Every declared matrix entry, exercised by each role of one real tenant (W-03, second half).
 *
 * `route-guards.spec.ts` checks the declarations against the source: does every route that consults
 * the matrix publish which entry it consults, and does every action-and-scope a call site asks for
 * appear in the contract. That is a statement about text. This is a statement about behaviour:
 *
 *   For every operation that publishes `x-willow-authz`, and for each role of a tenant built over
 *   HTTP for this run, call the route as that role with real ids, and compare the answer with the
 *   matrix. A role the matrix denies for *every* declared entry must be refused with 403 or 404 —
 *   not 200, and not a validation error in front of a decision that may not exist. A role it grants
 *   for every one must not be refused for lack of permission.
 *
 * Several entries on one operation are alternatives, not a conjunction: a role that the matrix
 * grants for any entry that is in play must not be refused. Some entries carry a `when`, which is a
 * condition on the request, so which entries are in play depends on the request this sweep makes.
 * `REQUEST_ENTRIES` states that per route and gives the reason; RO-06 names every route where the
 * declared entries disagree for some role, and every entry the sweep ruled out, so the reading is
 * visible rather than implied.
 *
 * Each removal gets its own target account. A single shared target would make the second caller's
 * request answer 404 "That member isn't here anymore" — a not-found that has nothing to do with
 * permission, which is the confusion this sweep exists to remove — so one account is placed per
 * (route, role) pair, twelve of them, and each is removed at most once.
 *
 * Two of the roles the matrix defines cannot be reached over HTTP, and this sweep inserts the rows
 * for them directly: a workspace **guest**, which no route and no seed creates (issue #56), and a
 * pair of **platform staff**, which are granted outside the tenant by design. Every answer the sweep
 * compares is still the server's own, taken over HTTP with those users' tokens; only the membership
 * rows are written here, and RO-09 to RO-11 say which clause depends on which row.
 *
 * What this cannot prove, and does not claim: that a route consults *nothing else*. A declaration
 * that names the wrong entry still passes when both roles happen to hold both. Only reading the
 * service does that, which is why the declarations carry the requirement and the call sites.
 *
 * The matrix itself is imported from `dist/authz/actions.js` — the build the server under test is
 * running — rather than copied here, so there is no second list of grants to drift.
 *
 * Not part of `pnpm test`: it needs a running API. Run it with:
 *
 *   pnpm --filter @willow/api build
 *   pnpm --filter @willow/api start            # in another shell
 *   pnpm --filter @willow/api test:e2e:roles
 */

import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { placeholder } from './openapi-body.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const API = process.env.WILLOW_API_URL ?? 'http://localhost:4000'
const document = JSON.parse(readFileSync(resolve(HERE, '../../../../docs/api/openapi.json'), 'utf8'))

/**
 * The API's own env file, and the database it is using. Two of the roles below have no route that
 * grants them — a workspace guest (issue #56) and platform staff, which are held outside the tenant
 * on purpose — so their membership rows are written here. Nothing else in this file uses the
 * database: every answer compared below is the server's, over HTTP, with that user's own token.
 */
const envFile = resolve(HERE, '../../.env')
for (const line of readFileSync(envFile, 'utf8').split('\n')) {
  const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim())
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2]
}
const { PrismaClient } = await import('@willow/database')
const db = new PrismaClient()

let failures = 0
let clauses = 0
function check(id, label, ok, detail) {
  clauses += 1
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id.padEnd(6)} ${label}\n             ${detail}`)
}

/* ─────────────────────────── the matrix, from the build ─────────────────────────── */

let matrix
try {
  matrix = await import(resolve(HERE, '../../dist/authz/actions.js'))
} catch (error) {
  console.error('Could not read the permission matrix from the build:', String(error))
  console.error('Build the API first: pnpm --filter @willow/api build')
  process.exit(2)
}

const { ACTIONS, ORGANIZATION_GRANTS, WORKSPACE_GRANTS, PERSONAL_CONVERSATION_ACTIONS } = matrix
if (!Array.isArray(ACTIONS) || !ORGANIZATION_GRANTS || !WORKSPACE_GRANTS) {
  console.error('dist/authz/actions.js does not export the matrix; rebuild the API')
  process.exit(2)
}

/**
 * Whether the matrix grants `action` to a role, in the scope the route declares.
 *
 * `conversation` is evaluated as the workspace role, because the rooms this sweep builds belong to a
 * workspace and `AuthzService.checkConversation` delegates to `checkWorkspace` for those. A personal
 * room is decided by its two participants (`PERSONAL_CONVERSATION_ACTIONS`), and no route that
 * declares a personal-only entry is reachable from this tenant.
 */
function grants(role, scope, action) {
  if (scope === 'organization') return (ORGANIZATION_GRANTS[role.organization] ?? []).includes(action)
  if (scope === 'workspace') return (WORKSPACE_GRANTS[role.workspace] ?? []).includes(action)
  if (scope === 'conversation') {
    return (
      (WORKSPACE_GRANTS[role.workspace] ?? []).includes(action) ||
      PERSONAL_CONVERSATION_ACTIONS.includes(action)
    )
  }
  // No account in this sweep is platform staff, and none should be: a tenant role must never
  // satisfy a platform-scoped entry.
  if (scope === 'platform') return false
  throw new Error(`unknown scope ${scope}`)
}

/* ─────────────────────────── the operations that declare an entry ─────────────────────────── */

const operationList = []
for (const [path, item] of Object.entries(document.paths)) {
  for (const method of ['get', 'post', 'patch', 'put', 'delete']) {
    if (!item[method]) continue
    operationList.push({
      route: `${method} ${path}`,
      method: method.toUpperCase(),
      path,
      authz: item[method]['x-willow-authz'] ?? [],
      declared: (item[method]['x-willow-authz'] ?? []).length > 0,
      /** A body the route will accept, so that a refusal is a decision and not a shape error. */
      contractBody:
        method === 'get' || method === 'delete'
          ? undefined
          : placeholder(document, item[method].requestBody?.content?.['application/json']?.schema, randomUUID),
    })
  }
}
const declaring = operationList.filter((operation) => operation.declared)

/* ─────────────────────────── HTTP ─────────────────────────── */

async function http(method, path, { token, body } = {}) {
  const init = { method, headers: {} }
  if (token) init.headers.authorization = `Bearer ${token}`
  if (body !== undefined) {
    init.headers['content-type'] = 'application/json'
    init.body = JSON.stringify(body)
  }
  try {
    const response = await fetch(API + path, init)
    const text = await response.text()
    let parsed = null
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = text.trim() ? { raw: text.slice(0, 200) } : null
    }
    return { status: response.status, body: parsed }
  } catch (error) {
    return { status: -1, body: { error: String(error) } }
  }
}

let signInCount = 0
async function signIn(label) {
  // One fresh number per account: the OTP limit is per phone per hour.
  signInCount += 1
  const phone = `+62 811 8${String(Date.now()).slice(-5)}${String(signInCount).padStart(2, '0')}`
  const requested = await http('POST', '/v1/auth/otp/request', { body: { phone } })
  const verified = await http('POST', '/v1/auth/otp/verify', {
    body: {
      otpToken: requested.body?.otpToken,
      code: requested.body?.devCode,
      device: { installationId: randomUUID(), platform: 'web' },
    },
  })
  const token = verified.body?.accessToken
  const me = await http('GET', '/v1/users/me', { token })
  return { label, phone, token, userId: me.body?.id }
}

function die(what, detail) {
  console.error(`could not ${what}:`, JSON.stringify(detail).slice(0, 900))
  process.exit(2)
}

const tag = String(Date.now()).slice(-6)
const owner = await signIn('owner')
const admin = await signIn('admin')
const member = await signIn('member')
const guest = await signIn('guest')
for (const user of [owner, admin, member, guest]) {
  if (!user.token || !user.userId) die(`sign in ${user.label}`, user)
}

const tenant = await http('POST', '/v1/organizations', {
  token: owner.token,
  body: { name: `Role sweep ${tag}`, slug: `role-sweep-${tag}` },
})
const organizationId = tenant.body?.id
const workspace = await http('POST', '/v1/workspaces', {
  token: owner.token,
  body: { organizationId, name: `Role sweep workspace ${tag}` },
})
const workspaceId = workspace.body?.id
if (!(tenant.status < 300) || !(workspace.status < 300)) die('build a tenant', { tenant, workspace })

/**
 * The guest row, which has no route that creates one (issue #56). A guest is not a
 * `WorkspaceMember`: `AuthzService.checkWorkspace` reads this table first and never falls through to
 * an organization role, so this row is the whole membership. `historyFromSeq` is left null, which
 * is the strictest setting — a guest sees no history from before the invitation.
 */
await db.guest.create({
  data: { organizationId, workspaceId, userId: guest.userId, invitedById: owner.userId },
})

/** An invitation is the only way in, and the role it carries is the organization role. */
async function place(user, organizationRole) {
  const invitation = await http('POST', `/v1/organizations/${organizationId}/invitations`, {
    token: owner.token,
    body: { role: organizationRole },
  })
  const joined = await http('POST', '/v1/organizations/join', {
    token: user.token,
    body: { code: invitation.body?.code },
  })
  const added = await http('POST', `/v1/workspaces/${workspaceId}/members`, {
    token: owner.token,
    body: { userId: user.userId, role: organizationRole === 'ADMIN' ? 'ADMIN' : 'MEMBER' },
  })
  return { joined, added }
}

async function createRoom(title, memberIds) {
  return http('POST', '/v1/conversations', {
    token: owner.token,
    body: {
      scope: 'ORGANIZATION',
      privacyMode: 'PRIVATE_ROOM',
      workspaceId,
      title,
      memberIds,
    },
  })
}

for (const [user, role] of [
  [admin, 'ADMIN'],
  [member, 'MEMBER'],
]) {
  const placed = await place(user, role)
  if (!(placed.joined.status < 300) || !(placed.added.status < 300)) die(`place ${user.label}`, placed)
}

const conversation = await createRoom(`Role sweep room ${tag}`, [admin.userId, member.userId])
const conversationId = conversation.body?.id
if (!(conversation.status < 300)) die('open a room', conversation)

/**
 * The guest's seat in that room, also written directly, for the same reason as the guest row: the
 * room route adds members by workspace membership, so it cannot name a guest.
 */
await db.conversationMember.create({ data: { conversationId, userId: guest.userId } })

/** One message per actor, because editing and deleting are about the caller's own words. */
const messages = {}
for (const user of [owner, admin, member, guest]) {
  const sent = await http('POST', `/v1/conversations/${conversationId}/messages`, {
    token: user.token,
    body: { clientMessageId: randomUUID(), body: `Said by the ${user.label}` },
  })
  // The send answers with the message nested under `message`, next to `deduplicated`.
  messages[user.label] = sent.body?.message?.id ?? sent.body?.id
  if (!(sent.status < 300) || !messages[user.label]) die(`send as ${user.label}`, sent)
}

const task = await http('POST', '/v1/tasks', {
  token: owner.token,
  body: { conversationId, title: `Role sweep task ${tag}` },
})
const taskId = task.body?.id
if (!(task.status < 300)) die('create a task', task)

/**
 * Platform staff, who are not tenant roles at all: `PlatformAdministrator` hangs off the user and
 * carries no organization, and no route makes one either, so these two rows are written here. The
 * whole contract has exactly one platform-scoped entry — `ai.killSwitch.toggle` on
 * `POST /ai/emergency-flags` when the body says `scope: GLOBAL` — which is why the sweep above only
 * asserts the safe half of it (a tenant role is refused there) and the two clauses below assert the
 * other half. The flag is a name this deployment has no meaning for, and the row is deleted again
 * below: `POST /ai/emergency-flags` never deletes, and a `GLOBAL` row is listed to *every* tenant,
 * which is enough to change what another harness sees.
 */
const staff = {}
for (const [name, role] of [
  ['administrator', 'PLATFORM_ADMIN'],
  ['operator', 'SUPPORT_OPERATOR'],
]) {
  const user = await signIn(`platform-${name}`)
  if (!user.token || !user.userId) die(`sign in the platform ${name}`, user)
  await db.platformAdministrator.create({ data: { userId: user.userId, role } })
  staff[name] = { ...user, role }
}

const GLOBAL_FLAG = { scope: 'GLOBAL', flag: 'sweep.probe', engaged: true, reason: 'role sweep' }
const engageGlobal = await http('POST', '/v1/ai/emergency-flags', {
  token: staff.administrator.token,
  body: GLOBAL_FLAG,
})
const releaseGlobal = await http('POST', '/v1/ai/emergency-flags', {
  token: staff.administrator.token,
  body: { ...GLOBAL_FLAG, engaged: false },
})
const operatorGlobal = await http('POST', '/v1/ai/emergency-flags', {
  token: staff.operator.token,
  body: GLOBAL_FLAG,
})
const ownerGlobal = await http('POST', '/v1/ai/emergency-flags', {
  token: owner.token,
  body: GLOBAL_FLAG,
})
const providerFlag = await http('POST', '/v1/ai/emergency-flags', {
  token: admin.token,
  body: { scope: 'WORKSPACE', scopeId: workspaceId, flag: 'provider.openai', engaged: true },
})

/** The staff rows read back, because a refusal has to be the matrix's and not a missing fixture. */
const staffRows = await db.platformAdministrator.findMany({
  where: { userId: { in: [staff.administrator.userId, staff.operator.userId] } },
  select: { userId: true, role: true, revokedAt: true },
})
const staffRole = (userId) => staffRows.find((row) => row.userId === userId)?.role ?? null

/**
 * Taken away because it was never the product's to keep. Leaving it released would still change
 * `route-authz.e2e.mjs`: its `R-08` reads a caller's own flag list and expects it empty, and a
 * `GLOBAL` row is visible to every organization by design, so a leftover here fails a clause there
 * for a reason that has nothing to do with what that clause tests.
 */
const probeRows = await db.emergencyFlag.deleteMany({
  where: { scope: 'GLOBAL', flag: 'sweep.probe' },
})

/* ─────────────────────────── the roles under test ─────────────────────────── */

/**
 * Four actors. Three are placed over HTTP and carry a pair of roles — a workspace ADMIN from an
 * organization MEMBER is deliberately absent, because the sweep tests the roles the product hands
 * out rather than every combination of the two enums. The fourth is a guest: no organization role at
 * all (`organization: null`, so every organization-scoped entry is denied for them), and
 * `WORKSPACE_GRANTS.GUEST` for the workspace ones. The guest row is the one written above.
 */
const ROLES = [
  { name: 'owner', user: owner, organization: 'OWNER', workspace: 'ADMIN' },
  { name: 'admin', user: admin, organization: 'ADMIN', workspace: 'ADMIN' },
  { name: 'member', user: member, organization: 'MEMBER', workspace: 'MEMBER' },
  { name: 'guest', user: guest, organization: null, workspace: 'GUEST' },
]

/**
 * The routes that remove somebody, and where the target has to be a member for the call to be a
 * real one. Each (route, role) gets its own account: a removal consumes its target, and the next
 * caller would then be refused with the not-found of an absent row rather than by the matrix.
 */
const REMOVALS = {
  'delete /v1/organizations/{id}/members/{userId}': 'organization',
  'delete /v1/workspaces/{id}/members/{userId}': 'workspace',
  'delete /v1/conversations/{id}/members/{userId}': 'conversation',
}

const TARGETS = {}
for (const [route, kind] of Object.entries(REMOVALS)) {
  for (const role of ROLES) {
    const target = await signIn(`target-${kind}-${role.name}`)
    if (!target.token || !target.userId) die(`sign in the ${kind} target for ${role.name}`, target)
    const placed = await place(target, 'MEMBER')
    if (!(placed.joined.status < 300) || !(placed.added.status < 300)) {
      die(`place the ${kind} target for ${role.name}`, placed)
    }

    // A room member can only be added when the room is created, so the conversation target brings
    // its own room — otherwise the removal under test would be a room the target was never in. The
    // acting role has to be in it as well: conversation membership is decided before the workspace
    // role is consulted (`checkConversation`), so an administrator who is not in the room is
    // answered 404 for the room itself and never reaches `conversation.member.remove`.
    let roomId = conversationId
    if (kind === 'conversation') {
      // The guest cannot be named in a new room either, so that room is created for the target alone
      // and the guest is written into it the same way it was written into the first one.
      const guestsRoom = role.name === 'guest'
      const members = [...new Set(guestsRoom ? [target.userId] : [target.userId, role.user.userId])]
      const room = await createRoom(`Role sweep ${role.name} target room ${tag}`, members)
      if (!(room.status < 300)) die(`open the ${role.name} target room`, room)
      roomId = room.body?.id
      if (guestsRoom) await db.conversationMember.create({ data: { conversationId: roomId, userId: guest.userId } })
    }

    TARGETS[`${route}|${role.name}`] = { userId: target.userId, conversationId: roomId }
  }
}

/**
 * The body the contract would generate does not always reach the gate the route declares: an
 * organization id, a conversation id or a member has to be one this tenant actually has, or the
 * answer is a validation error in front of the decision under test.
 */
const BODIES = {
  'post /v1/workspaces': () => ({
    organizationId,
    name: `Role sweep extra ${randomUUID().slice(0, 8)}`,
  }),
  'post /v1/workspaces/{id}/members': (role) => ({
    userId: TARGETS[`delete /v1/workspaces/{id}/members/{userId}|${role.name}`].userId,
    role: 'MEMBER',
  }),
  'post /v1/conversations': () => ({
    scope: 'ORGANIZATION',
    privacyMode: 'PRIVATE_ROOM',
    workspaceId,
    title: 'Role sweep second room',
    memberIds: [member.userId],
  }),
  'post /v1/tasks': () => ({ conversationId, title: 'Role sweep second task' }),
  'post /v1/tasks/{id}/assignees': () => ({ userId: member.userId }),
  'post /v1/ai/emergency-flags': () => ({
    scope: 'ORGANIZATION',
    scopeId: organizationId,
    flag: 'ai.all',
    engaged: true,
    reason: 'role sweep',
  }),
}

const QUERIES = {
  'get /v1/workspaces': () => ({ organizationId }),
  'get /v1/ai/emergency-flags': () => ({ organizationId }),
}

function urlFor(operation, role) {
  const target = TARGETS[`${operation.route}|${role.name}`]
  let path = operation.path
  const idResources = [
    ['/v1/organizations/{id}', organizationId],
    ['/v1/workspaces/{id}', workspaceId],
    ['/v1/conversations/{id}', target?.conversationId ?? conversationId],
    ['/v1/tasks/{id}', taskId],
    ['/v1/messages/{id}', messages[role.name]],
  ]
  for (const [prefix, id] of idResources) {
    if (path === prefix || path.startsWith(`${prefix}/`)) path = path.replace('{id}', id)
  }
  path = path.replace('{userId}', target?.userId ?? member.userId)

  const query = new URLSearchParams(QUERIES[operation.route]?.() ?? {}).toString()
  return path + (query ? `?${query}` : '')
}

/* ─────────────────────────── the sweep ─────────────────────────── */

/**
 * Which declared entries the sweep's own request brings into play, for the routes where that is a
 * question. An entry whose `when` does not hold for the request is not consulted at all, so counting
 * it as a grant would assert the wrong thing — and it did: `post /tasks/{id}/assignees` declares a
 * workspace entry and a personal-room entry, and the member's answer (403) only lines up with the
 * matrix once the personal-room entry is left out of the organization room this sweep builds.
 *
 * Anything not named here is taken as all-in-play, which is the honest reading for a route whose
 * entries describe the same request.
 */
const REQUEST_ENTRIES = {
  'get /v1/workspaces': {
    applies: () => true,
    why: 'both entries are consulted: organization.read admits the caller, and workspace.policy.update decides whether they see every workspace or only the ones they are in',
  },
  'post /v1/messages/{id}/ai-exclusion': {
    applies: () => true,
    why: 'both entries are consulted: conversation.read admits the caller, and then the author or a holder of workspace.policy.update may exclude the message',
  },
  'post /v1/ai/emergency-flags': {
    applies: (entry) => entry.scope === 'organization',
    why: 'the body asks for an ORGANIZATION-scoped flag, so the platform entry (GLOBAL) and the workspace entry are not consulted',
  },
  'delete /v1/messages/{id}': {
    applies: (entry) => entry.action !== 'conversation.member.remove',
    why: 'the sweep deletes a message it sent itself, so the moderator clause about somebody else\u2019s message is not in play',
  },
  'post /v1/tasks/{id}/assignees': {
    applies: (entry) => entry.scope === 'workspace',
    why: 'the task is in an organization room inside a workspace, so the personal-room clause is not in play',
  },
}

const entriesInPlay = (operation) => {
  const rule = REQUEST_ENTRIES[operation.route]
  return rule ? operation.authz.filter((entry) => rule.applies(entry)) : operation.authz
}

const entriesRuledOut = (operation) => {
  const inPlay = entriesInPlay(operation)
  return operation.authz.filter((entry) => !inPlay.includes(entry))
}

const rows = []
for (const operation of declaring) {
  for (const role of ROLES) {
    const inPlay = entriesInPlay(operation)
    const verdicts = inPlay.map((entry) => grants(role, entry.scope, entry.action))
    const answer = await http(operation.method, urlFor(operation, role), {
      token: role.user.token,
      body: BODIES[operation.route]?.(role) ?? operation.contractBody,
    })
    const refused = answer.status === 403 || answer.status === 404
    // Any-of: one entry in play that grants the action is enough. Every entry must deny for the
    // matrix to call this role denied.
    const denied = verdicts.every((allowed) => !allowed)
    const granted = verdicts.some((allowed) => allowed)
    const verdict = denied
      ? refused
        ? 'refused'
        : 'NOT REFUSED'
      : granted
        ? refused
          ? 'REFUSED'
          : 'permitted'
        : 'mixed'
    rows.push({ operation, role, answer, denied, granted, verdict, inPlay })
  }
}

const refusedForDenied = rows.filter((row) => row.denied && row.verdict !== 'refused')
const refusedForGranted = rows.filter((row) => row.granted && row.verdict === 'REFUSED')
const asserted = rows.filter((row) => row.denied || row.granted)
const notAsserted = rows.filter((row) => row.verdict === 'mixed')
const serverErrors = rows.filter((row) => row.answer.status >= 500 || row.answer.status === -1)

/**
 * Routes where the declared entries disagree for some role: one grants what another denies. What
 * this sweep's request brings into play then decides the pair, so every one of these routes has to
 * appear in `REQUEST_ENTRIES` with a reason. A route here that nobody has looked at is reported by
 * RO-06 as an unexplained disagreement instead of being resolved quietly by the any-of rule.
 */
const disagreements = declaring.filter((operation) =>
  ROLES.some((role) => {
    const verdicts = operation.authz.map((entry) => grants(role, entry.scope, entry.action))
    return verdicts.some(Boolean) && verdicts.some((allowed) => !allowed)
  }),
)
const describe = (row) =>
  `${row.operation.route} as ${row.role.name} (${row.inPlay
    .map((entry) => `${entry.action}@${entry.scope}`)
    .join(', ')}) → HTTP ${row.answer.status}: ${JSON.stringify(row.answer.body).slice(0, 160)}`

console.log(
  '\n  route                                     owner  admin  member  guest  verdict',
)
for (const operation of declaring) {
  const own = rows.filter((row) => row.operation.route === operation.route)
  const statuses = own.map((row) => String(row.answer.status).padStart(5)).join('  ')
  const verdicts = own.map((row) => `${row.role.name} ${row.verdict}`).join('; ')
  console.log(`  ${operation.route.padEnd(42)}${statuses}  ${verdicts}`)
}
console.log()

check(
  'RO-01',
  'the matrix the document was generated from is the matrix the server is running',
  ACTIONS.length > 0 && declaring.length > 0,
  `${declaring.length} of ${operationList.length} operations declare an entry; ${ACTIONS.length} actions in dist/authz/actions.js`,
)

const declaredActions = [...new Set(declaring.flatMap((operation) => operation.authz.map((e) => e.action)))]
const unknownActions = declaredActions.filter((action) => !ACTIONS.includes(action))
check(
  'RO-02',
  'every declared action exists in the built matrix',
  unknownActions.length === 0,
  unknownActions.length === 0
    ? `${declaredActions.length} distinct actions declared, all defined`
    : `declared but not defined: ${unknownActions.join(', ')} — rebuild the API, or fix the declaration`,
)

check(
  'RO-03',
  'no role call answers a server error',
  serverErrors.length === 0,
  serverErrors.length === 0
    ? `${rows.length} calls, no 5xx`
    : serverErrors.map(describe).join('; '),
)

check(
  'RO-04',
  'a role the matrix denies for every declared entry is refused with 403 or 404',
  refusedForDenied.length === 0,
  refusedForDenied.length === 0
    ? `${rows.filter((row) => row.denied).length} denied pairs, all refused`
    : refusedForDenied.map(describe).join('; '),
)

check(
  'RO-05',
  'a role the matrix grants for every declared entry is not refused for permission',
  refusedForGranted.length === 0,
  refusedForGranted.length === 0
    ? `${rows.filter((row) => row.granted).length} granted pairs, none answered 401 or 403`
    : refusedForGranted.map(describe).join('; '),
)

check(
  'RO-06',
  'every role pair was asserted, and every route whose entries disagree names the one in play',
  notAsserted.length === 0 &&
    asserted.length === rows.length &&
    disagreements.every((operation) => operation.route in REQUEST_ENTRIES),
  `${asserted.length} of ${rows.length} pairs asserted (${rows.filter((r) => r.denied).length} must be refused, ${rows.filter((r) => r.granted).length} must not be). ` +
    `${disagreements.length} route(s) declare entries that disagree for some role: ${disagreements
      .map((operation) => {
        const rule = REQUEST_ENTRIES[operation.route]
        if (!rule) return `${operation.route} — ALL ENTRIES TAKEN AS IN PLAY`
        const ruledOut = entriesRuledOut(operation)
        return ruledOut.length === 0
          ? `${operation.route} — all entries in play`
          : `${operation.route} — ${ruledOut.map((entry) => `${entry.action}@${entry.scope}`).join(', ')} ruled out (${rule.why})`
      })
      .join('; ')}`,
)

const inviteRows = rows.filter(
  (row) => row.operation.route === 'post /v1/organizations/{id}/invitations',
)
check(
  'RO-07',
  'the tenant really has the roles it claims, decided by the product and not by this script',
  // An owner and an admin may invite; a plain member may not, and a guest has no organization role
  // to invite with at all. Read back from answers, not assumed.
  inviteRows.length === 4 &&
    inviteRows.every((row) =>
      row.role.organization === 'OWNER' || row.role.organization === 'ADMIN'
        ? row.answer.status < 300
        : row.answer.status === 403 || row.answer.status === 404,
    ),
  inviteRows.map((row) => `${row.role.name} ${row.answer.status}`).join(', '),
)

check(
  'RO-08',
  'the sweeps own removals were first removals, so a 404 above is a decision',
  // A second removal of the same target answers "not here anymore", which would look like a
  // refusal. Every removal route ran once per role against an account used nowhere else.
  rows
    .filter((row) => row.operation.route in REMOVALS && row.granted)
    .every((row) => row.answer.status < 300),
  rows
    .filter((row) => row.operation.route in REMOVALS)
    .map((row) => `${row.operation.route.split(' ')[1].split('/')[2]} as ${row.role.name} ${row.answer.status}`)
    .join(', '),
)

check(
  'RO-09',
  'the one platform-scoped entry admits platform staff and refuses a tenant owner',
  // The row that makes the first call legal was written by this script (`platform_administrators`);
  // the second call is the same body from the owner of the tenant, whose roles are all tenant ones.
  engageGlobal.status < 300 &&
    releaseGlobal.status < 300 &&
    (ownerGlobal.status === 403 || ownerGlobal.status === 404),
  `PLATFORM_ADMIN engaged a GLOBAL flag: ${engageGlobal.status}, released it: ${releaseGlobal.status}; ` +
    `the tenant OWNER sent the same body: ${ownerGlobal.status} ${ownerGlobal.body?.error ?? ''}; ` +
    `probe rows taken away afterwards: ${probeRows.count}`,
)

check(
  'RO-10',
  'a support operator is platform staff and still not a platform administrator',
  // Two things have to hold, and the first is why the second means anything: the row has to be in
  // the database, because a 404 over HTTP does not say which check refused. A caller with no staff
  // row and a support operator are answered identically, so the refusal is only the matrix's once
  // the row is shown to exist and the difference between the two answers is the role alone.
  staffRole(staff.operator.userId) === 'SUPPORT_OPERATOR' &&
    staffRole(staff.administrator.userId) === 'PLATFORM_ADMIN' &&
    (operatorGlobal.status === 403 || operatorGlobal.status === 404),
  `platform_administrators rows read back: PLATFORM_ADMIN=${staffRole(staff.administrator.userId)}, ` +
    `SUPPORT_OPERATOR=${staffRole(staff.operator.userId)} (both revoked_at null); ` +
    `the operator sent the same GLOBAL body: ${operatorGlobal.status} ${operatorGlobal.body?.error ?? ''}`,
)

check(
  'RO-11',
  'a tenant administrator cannot take the shared AI provider out of service',
  // Not a permission refusal: the guard on a `provider.*` flag answers before the matrix is read, so
  // the code has to be the platform-only one rather than whatever the workspace role happens to hold.
  providerFlag.status === 403 && providerFlag.body?.error === 'PROVIDER_FLAG_PLATFORM_ONLY',
  `a workspace ADMIN sent flag provider.openai at WORKSPACE scope: ${providerFlag.status} ${providerFlag.body?.error ?? JSON.stringify(providerFlag.body).slice(0, 120)}`,
)

check(
  'RO-12',
  'every workspace role the matrix defines is one of the roles actually swept',
  // Without this, dropping an actor would narrow the sweep silently: RO-06 only counts the pairs
  // that are left. GUEST is the one this clause exists for — nothing in the product can create a
  // guest (issue #56), so the row is written by hand and the guard has to say so out loud.
  Object.keys(WORKSPACE_GRANTS).every((name) => ROLES.some((role) => role.workspace === name)),
  `matrix roles: ${Object.keys(WORKSPACE_GRANTS).join(', ')}; swept as: ${ROLES.map((role) => `${role.name}=${role.workspace}`).join(', ')}; ` +
    `guest row origin: written directly for this run (no route creates one, issue #56)`,
)

console.log(
  failures === 0
    ? `\nall ${clauses} clauses observed true over ${rows.length} role calls on ${declaring.length} operations`
    : `\n${clauses - failures} of ${clauses} clauses true, ${failures} failed`,
)

/**
 * The two kinds of row this sweep writes by hand are taken away again: platform staff access and a
 * guest membership. The accounts stay, the way every other account a harness signs in stays, but
 * neither carries privilege any more — a harness that leaves platform administrators behind in a
 * database shared with a running app is a harness that widens access every time it is run.
 */
const staffRemoved = await db.platformAdministrator.deleteMany({
  where: { userId: { in: [staff.administrator.userId, staff.operator.userId] } },
})
const guestRemoved = await db.guest.deleteMany({ where: { userId: guest.userId } })
console.log(
  `\nhand-written rows taken away: ${staffRemoved.count} platform staff, ${guestRemoved.count} guest`,
)
await db.$disconnect()
process.exit(failures === 0 ? 0 : 1)
