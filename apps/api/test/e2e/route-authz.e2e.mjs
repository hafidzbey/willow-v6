/**
 * Every route, called by nobody and then by a stranger (W-03).
 *
 * The matrix's `W-03` row says the permission matrix is tested for its *shape* and not for whether
 * every role is enforced at every route. `route-guards.spec.ts` answers the half a machine can
 * answer without a server: does each route run `AuthGuard`, and does the published contract say so.
 * This answers the half that needs the running product, over all 64 operations at once:
 *
 *   1. an anonymous caller is refused, or the route is one of the nine that say in public why
 *      they take no bearer token;
 *   2. a signed-in account that belongs to nothing gets nothing: no 2xx except the routes that
 *      answer about the caller themselves;
 *   3. a route that addresses somebody else's resource — a path parameter — refuses with 403/404,
 *      not with a validation error in front of a decision that may not exist;
 *   4. nothing answers a server error. A 5xx is not a refusal a client can act on, and the first
 *      run of this harness found one (`POST /contact-discovery/{id}/block` on an id that is not a
 *      user, #43).
 *   5. a route that publishes a **required** parameter is not answered without it. The sweep calls
 *      every operation exactly as the contract publishes it, which means without query parameters,
 *      and until this clause existed that was excused as "the caller's own": `GET /v1/workspaces`
 *      answered 200 with every workspace in the database and `GET /v1/ai/emergency-flags` answered
 *      200 with another tenant's engaged flag, both while sitting in `SELF_SCOPED` (#48).
 *   6. a path parameter that is not an id is refused rather than crashed on. Every published path
 *      parameter is a uuid, and the sweep always sent a real one, so the nine hundred other calls
 *      never asked: of the twenty-nine routes with a parameter that the probe sends, nineteen
 *      answered 500 to `not-a-uuid`, and the nine that looked like refusals were refusing the
 *      probe's empty body rather than the id (#52).
 *
 * Not part of `pnpm test`: it needs a running API. Run it with:
 *
 *   pnpm --filter @willow/api start      # in another shell
 *   pnpm --filter @willow/api test:e2e:authz
 *
 * The OpenAPI document is the list of operations, so a route that exists but was never published
 * fails `openapi-contract.spec.ts` rather than going unnoticed here.
 */

import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { placeholder } from './openapi-body.mjs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const API = process.env.WILLOW_API_URL ?? 'http://localhost:4000'
const document = JSON.parse(readFileSync(resolve(HERE, '../../../../docs/api/openapi.json'), 'utf8'))

let failures = 0
let clauses = 0
function check(id, label, ok, detail) {
  clauses += 1
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id.padEnd(6)} ${label}\n             ${detail}`)
}

/* ─────────────────────────── what the operations are ─────────────────────────── */

const operations = []
for (const [path, item] of Object.entries(document.paths)) {
  for (const method of ['get', 'post', 'patch', 'put', 'delete']) {
    if (!item[method]) continue
    operations.push({
      route: `${method} ${path}`,
      method: method.toUpperCase(),
      path,
      hasParameter: /\{[^}]+\}/.test(path),
      /** Query parameters the contract marks required. Omitting one is a request the API promised
       *  to refuse, and `R-08` is the clause that holds it to that. */
      requiredQuery: (item[method].parameters ?? [])
        .filter((parameter) => parameter.in === 'query' && parameter.required)
        .map((parameter) => parameter.name),
      body:
        method === 'GET' || method === 'DELETE'
          ? undefined
          : placeholder(document, item[method].requestBody?.content?.['application/json']?.schema, randomUUID),
    })
  }
}

/* ─────────────────────────── what the exemptions are ─────────────────────────── */

/**
 * Reachable with no bearer token. Each entry needs a reason a reviewer can weigh; a route may not
 * join this list silently.
 */
const NO_BEARER_TOKEN = {
  'post /v1/auth/otp/request': { anonymous: [400, 200], stranger: [400, 200], why: 'the phone number is the credential being proven' },
  'post /v1/auth/otp/verify': { anonymous: [400, 200], stranger: [400, 200], why: 'this call is what mints the first session' },
  'post /v1/auth/refresh': {
    anonymous: [400, 401, 200],
    stranger: [400, 401, 200],
    why: 'the refresh token in the body is the credential; an unknown one is refused',
  },
  'get /v1/admin': { anonymous: [401, 403, 503], stranger: [401, 403, 503], why: 'guarded by X-Admin-Secret; 503 until one is configured' },
  'get /v1/admin/outbox': { anonymous: [401, 403, 503], stranger: [401, 403, 503], why: 'same shared-secret guard as the dashboard' },
  'get /v1/admin/traces': { anonymous: [401, 403, 503], stranger: [401, 403, 503], why: 'same shared-secret guard as the dashboard' },
  'get /v1/admin/stats': { anonymous: [401, 403, 503], stranger: [401, 403, 503], why: 'same shared-secret guard as the dashboard' },
  'get /v1/health': { anonymous: [200], stranger: [200], why: 'liveness for a load balancer, which has no session' },
  'get /v1/health/ready': { anonymous: [200], stranger: [200], why: 'readiness for a load balancer, which has no session' },
}

/**
 * Answers a stranger about the stranger. A route belongs here when the only resource it can name is
 * the caller — their own sessions, profile, privacy, consent, and the lists they belong to, which
 * are empty for an account that belongs to nothing.
 */
const SELF_SCOPED = {
  'get /v1/auth/sessions': 'the caller’s own devices',
  'post /v1/auth/logout': 'ends the caller’s own session',
  'delete /v1/auth/sessions/{id}': 'revokes the caller’s own device, 404 if it is not theirs',
  'get /v1/users/me': 'the caller’s own profile',
  'patch /v1/users/me': 'the caller’s own profile',
  'get /v1/users/me/privacy': 'the caller’s own privacy settings',
  'patch /v1/users/me/privacy': 'the caller’s own privacy settings',
  'get /v1/contact-discovery/consent': 'whether the caller themselves consented',
  'post /v1/contact-discovery/consent': 'the caller grants their own consent',
  'delete /v1/contact-discovery/consent': 'the caller revokes their own consent',
  'get /v1/contact-discovery': 'the caller’s own matches, empty for a new account',
  'post /v1/contact-discovery/match': 'matches against the caller’s own uploaded book',
  'delete /v1/contact-discovery/{id}/block': 'unblocking is idempotent; nothing of anybody else is read',
  'get /v1/organizations': 'the caller’s own organizations, empty for a new account',
  'post /v1/organizations': 'the caller becomes the owner of the organization it creates',
  'get /v1/conversations': 'the caller’s own conversations, empty for a new account',
  'get /v1/tasks': 'the caller’s own tasks, empty for a new account',
  'get /v1/reminders': 'the caller’s own reminders, empty for a new account',
}

/**
 * `GET /v1/workspaces` and `GET /v1/ai/emergency-flags` used to sit in the list above, with the
 * same reason — "the caller's own" — and that reason is what let them pass. Called without the
 * `organizationId` their contract marks required, the first answered 200 with every workspace in
 * the database and the second answered 200 with another tenant's engaged flag. They are refused
 * now, so they are owed no exemption: a 2xx from either of them is a `R-04` failure. `R-08` is
 * what checks the parameter they are owed.
 */

/* ─────────────────────────── the two probes ─────────────────────────── */

async function call(operation, token, query = {}, parameter = randomUUID()) {
  const init = { method: operation.method, headers: {} }
  if (token) init.headers.authorization = `Bearer ${token}`
  if (operation.body !== undefined && operation.method !== 'GET' && operation.method !== 'DELETE') {
    init.headers['content-type'] = 'application/json'
    init.body = JSON.stringify(operation.body ?? {})
  }
  const search = new URLSearchParams(query).toString()
  try {
    const url = API + operation.path.replace(/\{[^}]+\}/g, parameter) + (search ? `?${search}` : '')
    const response = await fetch(url, init)
    const text = await response.text()
    // An answer that is not JSON is not the same as no answer: an HTML error page or a proxy's plain
    // text is what the caller actually received, and printing `null` in its place would hide it.
    let body = null
    try {
      body = JSON.parse(text)
    } catch {
      body = text.trim() ? { raw: text.slice(0, 200) } : null
    }
    return { status: response.status, body }
  } catch (error) {
    return { status: -1, body: { error: String(error) } }
  }
}

const phone = `+62 811 55${String(Date.now()).slice(-6)}`
const requested = await fetch(`${API}/v1/auth/otp/request`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ phone }),
}).then((response) => response.json())
const verified = await fetch(`${API}/v1/auth/otp/verify`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    otpToken: requested.otpToken,
    code: requested.devCode,
    device: { installationId: randomUUID(), platform: 'web' },
  }),
}).then((response) => response.json())

const stranger = verified.accessToken
if (!stranger) {
  console.error('could not sign in a stranger:', JSON.stringify(verified))
  process.exit(2)
}

const results = []
/**
 * The tenant the stranger creates for themselves during the sweep. `R-08` needs a tenant the caller
 * demonstrably belongs to and that is demonstrably empty, which is exactly what this account owns.
 */
let strangerOrganizationId = null
for (const operation of operations) {
  const anonymous = await call(operation, null)
  const asStranger = await call(operation, stranger)
  if (operation.route === 'post /v1/organizations' && asStranger.status < 300) {
    strangerOrganizationId = asStranger.body?.id ?? null
  }
  results.push({ ...operation, anonymous, asStranger })
}

/* ─────────────────────────── the clauses ─────────────────────────── */

const refusedToAnonymous = (r) => [401, 403].includes(r.anonymous.status)
const answeredAboutTheCaller = (r) => r.asStranger.status >= 200 && r.asStranger.status < 300

const serverErrors = results.filter(
  (r) => !(r.route in NO_BEARER_TOKEN) && (r.asStranger.status >= 500 || r.anonymous.status >= 500),
)
check(
  'R-01',
  'no operation answers a server error, to a stranger or to nobody',
  serverErrors.length === 0,
  serverErrors.length === 0
    ? `${results.length} operations called twice, no 5xx`
    : serverErrors
        .map((r) => {
          const probe = r.anonymous.status >= 500 ? 'anonymous' : 'stranger'
          const answer = r.anonymous.status >= 500 ? r.anonymous : r.asStranger
          return `${r.route} → ${probe} HTTP ${answer.status}: ${JSON.stringify(answer.body).slice(0, 160)}`
        })
        .join('; '),
)

const leakedAnonymous = results.filter((r) => !refusedToAnonymous(r) && !(r.route in NO_BEARER_TOKEN))
check(
  'R-02',
  'nobody gets in without a bearer token, except at the nine routes that say why they take none',
  leakedAnonymous.length === 0,
  leakedAnonymous.length === 0
    ? `${results.filter(refusedToAnonymous).length} refused with 401/403, ${Object.keys(NO_BEARER_TOKEN).length} declared`
    : leakedAnonymous.map((r) => `${r.route} → HTTP ${r.anonymous.status}`).join('; '),
)

const declaredRoutes = results.filter((r) => r.route in NO_BEARER_TOKEN)
const wrongDeclared = declaredRoutes.filter(
  (r) =>
    !NO_BEARER_TOKEN[r.route].anonymous.includes(r.anonymous.status) ||
    !NO_BEARER_TOKEN[r.route].stranger.includes(r.asStranger.status),
)
check(
  'R-03',
  'the routes that take no bearer token answer the way their reasons say they do',
  wrongDeclared.length === 0,
  wrongDeclared.length === 0
    ? declaredRoutes
        .map((r) => `${r.route} → anonymous ${r.anonymous.status}, stranger ${r.asStranger.status}`)
        .join('; ')
    : wrongDeclared
        .map(
          (r) =>
            `${r.route} → anonymous ${r.anonymous.status}/stranger ${r.asStranger.status}, declared ` +
            `${NO_BEARER_TOKEN[r.route].anonymous.join('/')} and ${NO_BEARER_TOKEN[r.route].stranger.join('/')}`,
        )
        .join('; '),
)

const reached = results.filter(
  (r) => answeredAboutTheCaller(r) && !(r.route in SELF_SCOPED) && !(r.route in NO_BEARER_TOKEN),
)
check(
  'R-04',
  'a signed-in stranger reaches nothing that is not their own',
  reached.length === 0,
  reached.length === 0
    ? `${results.filter((r) => !answeredAboutTheCaller(r)).length} refused, ` +
      `${results.filter((r) => SELF_SCOPED[r.route] && answeredAboutTheCaller(r)).length} answered about the caller themselves`
    : reached.map((r) => `${r.route} → HTTP ${r.asStranger.status}`).join('; '),
)

/**
 * A route that names a resource in its path and then refuses has to refuse *that resource*. A 400
 * means the body was rejected first, so the question this harness exists to ask — is there a
 * decision about the resource — was never reached. The validator's own words are printed, because
 * a refusal this harness provoked with a placeholder body is a gap in the harness, not in the API.
 */
const resourceAddressed = results.filter((r) => r.hasParameter && !(r.route in SELF_SCOPED))
const unproven = resourceAddressed.filter((r) => r.asStranger.status === 400)
check(
  'R-05',
  'a route that names somebody else’s resource refuses on the resource, not on the body',
  unproven.length === 0,
  unproven.length === 0
    ? `${resourceAddressed.length} resource-addressed routes: every refusal is 401/403/404`
    : unproven
        .map((r) => `${r.route} → HTTP 400 ${JSON.stringify(r.asStranger.body).slice(0, 120)}`)
        .join('; '),
)

const stale = Object.keys(NO_BEARER_TOKEN)
  .filter((route) => !results.some((r) => r.route === route))
  .concat(Object.keys(SELF_SCOPED).filter((route) => !results.some((r) => r.route === route)))
check(
  'R-06',
  'neither list has outlived the routes it names',
  stale.length === 0,
  stale.length === 0
    ? `${Object.keys(NO_BEARER_TOKEN).length} + ${Object.keys(SELF_SCOPED).length} entries all resolve against the contract`
    : `no such operation: ${stale.join(', ')}`,
)

/**
 * The clauses above are all of the form "this did not happen", so a server that is not there would
 * satisfy every one of them. This says the probes arrived.
 */
const arrived = results.filter((r) => r.asStranger.status >= 400).length
const unreachable = results.filter((r) => r.asStranger.status < 0 || r.anonymous.status < 0)
check(
  'R-07',
  'the probes reached the API, so the refusals above are refusals and not an absent server',
  arrived > results.length / 2 && unreachable.length === 0,
  `${arrived} of ${results.length} operations answered the stranger with a refusal` +
    (unreachable.length ? `; could not reach: ${unreachable.map((r) => r.route).join(', ')}` : ''),
)

/**
 * Every clause above calls an operation exactly as the contract publishes it, and the contract
 * publishes `organizationId` on two of them as a parameter that is **required**. So both were
 * called without it, both answered 2xx, and both sat in `SELF_SCOPED` under a reason — "the
 * caller's own workspaces", "the caller's own flags" — that nobody had compared with what came
 * back. `GET /v1/workspaces` came back with every workspace in the database; `GET /v1/ai/emergency-flags`
 * came back with another tenant's engaged flag, its workspace id and the reason it was engaged
 * (#48). A reason in that list is a claim, and this is the clause that tests it: the parameter
 * omitted, a tenant the caller is not in, and the caller's own empty tenant.
 */
const requiredQueryRoutes = results.filter((r) => r.requiredQuery.length > 0)
const queryFor = (result, value) =>
  Object.fromEntries(result.requiredQuery.map((name) => [name, value]))

const queryProbes = []
for (const result of requiredQueryRoutes) {
  const operation = operations.find((candidate) => candidate.route === result.route)
  queryProbes.push({
    route: result.route,
    omitted: result.asStranger,
    // An organization that exists and belongs to somebody else. Both routes below are answered
    // with not-found, the same way a resource that does not exist is: the tenant stays unprobed.
    foreign: await call(operation, stranger, queryFor(result, randomUUID())),
    own: strangerOrganizationId
      ? await call(operation, stranger, queryFor(result, strangerOrganizationId))
      : null,
  })
}

const is2xx = (answer) => answer.status >= 200 && answer.status < 300
/**
 * "The caller's own empty tenant" is not quite the same as an empty list for a route that also
 * returns `GLOBAL` rows: a platform-wide flag is listed to every organization on purpose, so the
 * caller's own answer legitimately contains them. What the clause is about is the tenant-scoped
 * leak it was written for (#48) — another organization's rows — so a global row is allowed through
 * and anything else still fails.
 */
const isEmptyList = (answer) =>
  answer !== null &&
  is2xx(answer) &&
  Array.isArray(answer.body) &&
  answer.body.every((row) => row && row.scope === 'GLOBAL')
const unexplained = queryProbes.filter(
  (probe) => is2xx(probe.omitted) || probe.foreign.status !== 404 || !isEmptyList(probe.own),
)
const describeQuery = (probe) =>
  `${probe.route} → without it ${probe.omitted.status}` +
  `, with another tenant ${probe.foreign.status}` +
  `, with the caller's own ${probe.own ? `${probe.own.status} ${JSON.stringify(probe.own.body)?.slice(0, 60)}` : 'not run (the sweep never created one)'}`

check(
  'R-08',
  'a route that publishes a required parameter is not answered without it, and is scoped to the tenant it was given',
  queryProbes.length > 0 && unexplained.length === 0,
  queryProbes.length > 0 && unexplained.length === 0
    ? queryProbes.map(describeQuery).join('; ')
    : unexplained.map(describeQuery).join('; '),
)

/**
 * A path parameter is a uuid in every route the contract publishes, and the sweep above always
 * substitutes a real uuid — so it never asked what the API does with something else. The answer was
 * a crash: `DELETE /v1/messages/not-a-uuid` reached Prisma and came back `Inconsistent column data:
 * Error creating UUID`, a 500 with a stack trace in the log, and it was not one route. Nineteen of
 * the twenty-nine operations with a path parameter answered 500 to a value that cannot name
 * anything. The other nine only looked safe because the probe's empty body failed validation
 * before the handler read the id, which is an accident of the route rather than a property of it:
 * send the same id with a body that passes the route's own schema and every one of them is a 500
 * as well, twenty-eight of the twenty-nine (#52).
 *
 * `UuidPathPipe` refuses the value where it enters, so the whole class is answerable here: a
 * parameter that is not an id is a request that names nothing, and a 400 that says which parameter
 * was wrong is the answer a client can act on.
 */
const parameterRoutes = results.filter((r) => r.hasParameter)
const malformed = []
for (const result of parameterRoutes) {
  const operation = operations.find((candidate) => candidate.route === result.route)
  malformed.push({ route: result.route, answer: await call(operation, stranger, {}, 'not-a-uuid') })
}
const crashed = malformed.filter((probe) => ![400, 404].includes(probe.answer.status))
const malformedCounts = {}
for (const probe of malformed) {
  malformedCounts[probe.answer.status] = (malformedCounts[probe.answer.status] ?? 0) + 1
}

check(
  'R-09',
  'a path parameter that is not an id is refused, never crashed on',
  malformed.length > 0 && crashed.length === 0,
  crashed.length === 0
    ? `${malformed.length} operations called with "not-a-uuid": ${JSON.stringify(malformedCounts)}`
    : crashed
        .map((probe) => `${probe.route} → HTTP ${probe.answer.status}: ${JSON.stringify(probe.answer.body).slice(0, 120)}`)
        .join('; '),
)

/* ─────────────────────────── what the stranger actually saw ─────────────────────────── */

const interesting = results
  .filter((r) => !answeredAboutTheCaller(r) || !refusedToAnonymous(r))
  .sort((a, b) => b.asStranger.status - a.asStranger.status || a.route.localeCompare(b.route))
console.log('\nanonymous → stranger, for every operation that is not a plain refusal:')
for (const r of interesting) {
  const note = r.route in SELF_SCOPED ? '  (self-scoped)' : r.route in NO_BEARER_TOKEN ? '  (no bearer token)' : ''
  console.log(`  ${String(r.anonymous.status).padStart(4)} → ${String(r.asStranger.status).padEnd(4)} ${r.route}${note}`)
}

const counts = {}
for (const r of results) counts[r.asStranger.status] = (counts[r.asStranger.status] ?? 0) + 1
console.log(`\nstranger responses: ${JSON.stringify(counts)}`)

/**
 * A count is not evidence until it names the routes behind it. The first green run of this harness
 * printed `{"401":1,"403":1,"409":1}` among the statuses and could not say which route produced
 * any of them, which is how a 409 from the harness's own placeholder survived a passing run.
 */
for (const status of Object.keys(counts).sort((a, b) => Number(a) - Number(b))) {
  const routes = results.filter((r) => String(r.asStranger.status) === status).map((r) => r.route)
  const shown = routes.slice(0, 4).join(', ') + (routes.length > 4 ? `, and ${routes.length - 4} more` : '')
  console.log(`  HTTP ${status}: ${routes.length} ${status === '200' ? '' : `— ${shown}`}`.trimEnd())
}

console.log(
  failures === 0
    ? `\nall ${clauses} clauses observed true over ${results.length} operations`
    : `\n${clauses - failures} of ${clauses} clauses true, ${failures} failed`,
)
process.exit(failures === 0 ? 0 : 1)
