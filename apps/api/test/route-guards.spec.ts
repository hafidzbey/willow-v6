import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RequestMethod, type Type } from '@nestjs/common'
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  MODULE_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants'
import { AppModule } from '../src/app.module'
import { AuthGuard } from '../src/auth/auth.guard'
import { ACTIONS } from '../src/authz/actions'
import { ROUTES, ROUTES_AUTHZ_NOT_REVIEWED, ROUTES_WITHOUT_ROLE_DECISION } from '../src/openapi/registry'

/**
 * Every route either verifies a caller or says in public why it does not (W-03).
 *
 * The matrix's `W-03` row reads: *"The test checks the matrix is well formed, not that every role is
 * enforced at every route. That is not yet the same claim."* This is the first half of that claim,
 * and it is the half a machine can decide without a database: for all 64 operations, does the route
 * verify a bearer token, and does the published contract say so?
 *
 * It compares two independent statements of the same fact — the `@UseGuards(AuthGuard)` decorators
 * the runtime actually uses, and the `auth` flag in `openapi/registry.ts` that a generated client
 * reads — in both directions. A route that guards but advertises `auth: false` tells every client to
 * send no token and then answers 401 with nothing to explain it. A route that advertises `auth: true`
 * and guards with nothing is the defect that matters more, and neither direction has a test today.
 *
 * The behavioural half — what an anonymous caller and an authenticated stranger actually receive —
 * is `test/e2e/route-authz.e2e.mjs`, which calls all 64 operations against a running API.
 */

/**
 * Every controller reachable from `AppModule`, read from the module graph rather than from a list
 * here.
 *
 * The controllers live on the feature modules, not on `AppModule` itself — its own `controllers`
 * array holds the health endpoints and nothing else — so a list of modules is not enough either.
 * Walking `imports` finds them, and a module added tomorrow is included without an edit.
 */
function controllersReachableFrom(module: Type<unknown>): Type<unknown>[] {
  const found: Type<unknown>[] = []
  const seen = new Set<unknown>()

  const visit = (candidate: unknown): void => {
    if (typeof candidate !== 'function' || seen.has(candidate)) return
    seen.add(candidate)

    const controllers =
      (Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, candidate) as Type<unknown>[] | undefined) ?? []
    found.push(...controllers)

    const imports =
      (Reflect.getMetadata(MODULE_METADATA.IMPORTS, candidate) as unknown[] | undefined) ?? []
    for (const imported of imports) {
      // A dynamic module is `{ module: Type, providers: [...] }`, and Nest stores it as the module
      // class with its metadata attached — either way, the class is what has to be visited.
      if (typeof imported === 'function') visit(imported)
      else if (imported && typeof imported === 'object' && 'module' in imported) {
        visit((imported as { module: unknown }).module)
      }
    }
  }

  visit(module)
  return found
}

/** `@Controller()` with no argument means the routes hang off the root. */
function normalise(segment: string | undefined): string {
  if (!segment || segment === '/') return ''
  return segment.startsWith('/') ? segment.slice(1) : segment
}

interface Served {
  /** `get /groups/{id}` — the spelling the contract and the adapters in `test/e2e` use. */
  readonly route: string
  /** True when `AuthGuard` runs for this route, at class level or on the handler. */
  readonly bearer: boolean
}

function guardsOf(target: object): unknown[] {
  return (Reflect.getMetadata(GUARDS_METADATA, target) as unknown[] | undefined) ?? []
}

function hasAuthGuard(target: object): boolean {
  return guardsOf(target).some(
    (guard) => guard === AuthGuard || (guard as { constructor?: unknown })?.constructor === AuthGuard,
  )
}

function servedRoutes(): Served[] {
  const found: Served[] = []

  for (const controller of controllersReachableFrom(AppModule)) {
    const base = normalise(Reflect.getMetadata(PATH_METADATA, controller) as string | undefined)
    const guardedByClass = hasAuthGuard(controller)
    const prototype = controller.prototype as unknown as Record<string, unknown>

    for (const name of Object.getOwnPropertyNames(prototype)) {
      if (name === 'constructor') continue
      const handler = prototype[name]
      if (typeof handler !== 'function') continue

      const verb = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined
      if (verb === undefined) continue

      const method = RequestMethod[verb]?.toLowerCase()
      if (!method) continue

      const path = `/${[base, normalise(Reflect.getMetadata(PATH_METADATA, handler) as string | undefined)]
        .filter(Boolean)
        .join('/')}`.replace(/:([A-Za-z]+)/g, '{$1}')

      found.push({ route: `${method} ${path}`, bearer: guardedByClass || hasAuthGuard(handler) })
    }
  }

  return found.sort((a, b) => a.route.localeCompare(b.route))
}

const served = servedRoutes()
const contract = new Map(ROUTES.map((route) => [`${route.method} ${route.path}`, route]))

/**
 * The routes that are reachable without a bearer token, each with the reason it is safe for them to
 * be. A route may not join this list silently: it has to be written here, in a reviewable diff.
 */
const NO_BEARER_TOKEN: { route: string; reason: string }[] = [
  {
    route: 'post /auth/otp/request',
    reason: 'the credential is the phone number being proven; nobody has a session yet',
  },
  { route: 'post /auth/otp/verify', reason: 'this call is what mints the first session' },
  {
    route: 'post /auth/refresh',
    reason: 'the refresh token in the body is the credential, and it is single-use and hashed',
  },
  {
    route: 'get /admin',
    reason: 'guarded by the X-Admin-Secret header for use during an outage, when no session exists',
  },
  { route: 'get /admin/outbox', reason: 'same shared-secret guard as the dashboard' },
  { route: 'get /admin/traces', reason: 'same shared-secret guard as the dashboard' },
  { route: 'get /admin/stats', reason: 'same shared-secret guard as the dashboard' },
  { route: 'get /health', reason: 'liveness for a load balancer, which has no session' },
  { route: 'get /health/ready', reason: 'readiness for a load balancer, which has no session' },
]

describe('every route decides whether it has a caller', () => {
  it('serves the routes the contract publishes, and no others', () => {
    expect(served.length).toBeGreaterThan(0)
    // Both sides sorted the same way: this compares the surface, not the sorting.
    expect(served.map((entry) => entry.route).sort()).toEqual([...contract.keys()].sort())
  })

  it('runs AuthGuard on exactly the routes the contract tells clients to authenticate', () => {
    const guarded = served.filter((entry) => entry.bearer).map((entry) => entry.route)
    const advertised = served
      .filter((entry) => contract.get(entry.route)?.auth)
      .map((entry) => entry.route)

    expect(
      guarded.filter((route) => !advertised.includes(route)),
      'Guarded, but the contract tells clients this route needs no bearer token',
    ).toEqual([])
    expect(
      advertised.filter((route) => !guarded.includes(route)),
      'The contract tells clients to send a bearer token, but nothing on the route reads one',
    ).toEqual([])
  })

  it('leaves no route reachable without a credential of some kind', () => {
    const declared = new Set(NO_BEARER_TOKEN.map((entry) => entry.route))
    const unguarded = served.filter((entry) => !entry.bearer).map((entry) => entry.route)

    expect(
      unguarded.filter((route) => !declared.has(route)),
      'Reachable with no credential and not declared below — add it with a reason, or guard it',
    ).toEqual([])
    expect(
      [...declared].filter((route) => !unguarded.includes(route)),
      'Declared as needing no bearer token, but nothing serves it that way — a stale reason',
    ).toEqual([])
  })

  it('has a reason for every route it exempts', () => {
    for (const entry of NO_BEARER_TOKEN) {
      expect(entry.reason.length, `${entry.route} needs a reason`).toBeGreaterThan(20)
    }
  })
})

/**
 * The second half of W-03: the matrix says which roles an action needs, and the contract says which
 * entries each route consults. These clauses keep the two honest about each other.
 *
 * `x-willow-authz` in `docs/api/openapi.json` is generated from the declarations, and
 * `test/e2e/route-roles.e2e.mjs` reads it back from the document and calls every declaring route as
 * each role of a real tenant. What no test can do is prove that a route consults *nothing else*: the
 * declarations are read from the code by a person, and the last clause below narrows the gap by
 * requiring every action-and-scope pair that appears at a call site to be declared by some route.
 */
describe('every route says which entry of the matrix it consults', () => {
  /** The matrix call sites: `authz.require(...)` and `authz.check(...)` in the source, with the
   * action and resource kind read out of the balanced argument list. */
  function callSites(): { file: string; action: string; kind: string }[] {
    const found: { file: string; action: string; kind: string }[] = []
    const files = readdirSync(join(__dirname, '../src'), { recursive: true })
      .map((name) => String(name))
      .filter((name) => name.endsWith('.ts'))
      .map((name) => join(__dirname, '../src', name))

    for (const file of files) {
      const source = readFileSync(file, 'utf8')
      const pattern = /this\.authz\.(require|check)\(/g
      let match: RegExpExecArray | null
      while ((match = pattern.exec(source))) {
        // From the opening parenthesis, take the balanced argument list.
        let depth = 0
        let end = match.index + match[0].length - 1
        let cursor = end
        for (; cursor < source.length; cursor += 1) {
          if (source[cursor] === '(') depth += 1
          if (source[cursor] === ')') {
            depth -= 1
            if (depth === 0) {
              end = cursor
              break
            }
          }
        }
        const args = source.slice(match.index + match[0].length, end)
        const action = args.match(/'([a-z][A-Za-z.]*)'/)?.[1]
        const kind = args.match(/kind: '(\w+)'/)?.[1]
        if (action) found.push({ file, action, kind: kind ?? '' })
      }
    }

    return found
  }

  const declared = ROUTES.flatMap((route) =>
    (route.authz ?? []).map((entry) => ({
      route: `${route.method} ${route.path}`,
      action: entry.action,
      scope: entry.scope,
    })),
  )

  it('declares an entry, or a reason it consults none', () => {
    const reviewed = new Map(
      [...ROUTES_WITHOUT_ROLE_DECISION, ...ROUTES_AUTHZ_NOT_REVIEWED].map((entry) => [
        `${entry.method} ${entry.path}`,
        entry,
      ]),
    )
    const routes = ROUTES.map((route) => `${route.method} ${route.path}`)

    expect(
      routes.filter((route) => reviewed.has(route) && (contract.get(route)?.authz?.length ?? 0) > 0),
      'Both declared and listed as consulting nothing — the two statements disagree',
    ).toEqual([])
    expect(
      routes.filter((route) => !reviewed.has(route) && (contract.get(route)?.authz?.length ?? 0) === 0),
      'Neither declares a matrix entry nor says why not — add one, or add it to ROUTES_WITHOUT_ROLE_DECISION',
    ).toEqual([])
    expect(
      [...reviewed.keys()].filter((route) => !routes.includes(route)),
      'Reviewed, but no such route is published — a stale entry',
    ).toEqual([])
  })

  it('has a reason for every route it exempts, and enough of them', () => {
    for (const entry of ROUTES_WITHOUT_ROLE_DECISION) {
      expect(entry.why.length, `${entry.method} ${entry.path} needs a reason`).toBeGreaterThan(20)
    }
    // A reason that covers half the surface would be a way of not deciding.
    expect(ROUTES_WITHOUT_ROLE_DECISION.length).toBeLessThan(ROUTES.length)
  })

  it('does not let the unreviewed list grow, or overlap the reviewed one', () => {
    // #46: all 80 previously unreviewed routes have been audited and hardened; keep the ceiling at 0
    // so new routes must declare a matrix entry or an explicit ROUTES_WITHOUT_ROLE_DECISION reason.
    expect(ROUTES_AUTHZ_NOT_REVIEWED).toHaveLength(0)
    const exempt = new Set(ROUTES_WITHOUT_ROLE_DECISION.map((entry) => `${entry.method} ${entry.path}`))
    expect(
      ROUTES_AUTHZ_NOT_REVIEWED.filter((entry) => exempt.has(`${entry.method} ${entry.path}`)),
      'Listed both as reviewed-and-exempt and as not reviewed',
    ).toEqual([])
    for (const entry of ROUTES_AUTHZ_NOT_REVIEWED) {
      expect(entry.why, `${entry.method} ${entry.path}`).toMatch(/^NOT REVIEWED \(#46\)/)
    }
  })

  it('names only actions the matrix defines, in scopes the checker can evaluate', () => {
    const scopes = ['organization', 'workspace', 'conversation', 'group', 'platform']
    for (const entry of declared) {
      expect(ACTIONS, `${entry.route} declares ${entry.action}`).toContain(entry.action)
      expect(scopes, `${entry.route} declares ${entry.action}`).toContain(entry.scope)
    }
  })

  it('declares a pair only where something actually consults it', () => {
    const consulted = new Set(callSites().map((site) => `${site.action}|${site.kind}`))
    const stale = declared
      .filter((entry) => !consulted.has(`${entry.action}|${entry.scope}`))
      .map((entry) => `${entry.route} declares ${entry.action} in the ${entry.scope} scope`)

    expect(stale, 'Declared in the contract, but no call site asks for it — a stale declaration').toEqual([])
  })

  it('leaves no call site undeclared', () => {
    const published = new Set(declared.map((entry) => `${entry.action}|${entry.scope}`))
    const undeclared = callSites()
      .filter((site) => !published.has(`${site.action}|${site.kind}`))
      .map((site) => `${site.action} in the ${site.kind} scope (${site.file})`)

    expect(
      [...new Set(undeclared)],
      'Something consults the matrix, but no route publishes that entry',
    ).toEqual([])
  })

  it('reads a call site out of the source rather than guessing', () => {
    // Guards the reader above: if the extraction breaks, the clause above passes vacuously.
    expect(callSites().length).toBeGreaterThan(20)
  })
})
