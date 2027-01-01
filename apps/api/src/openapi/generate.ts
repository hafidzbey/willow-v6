/* eslint-disable no-console -- a command-line generator reports to the terminal; that is its
   entire output channel, and a logger here would be indirection for its own sake. */
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { zodToJsonSchema } from 'zod-to-json-schema'
import { z, type ZodTypeAny } from 'zod'
import { RESPONSE_SCHEMAS, ROUTES, type RouteDefinition } from './registry'

/**
 * Generates the OpenAPI document from the zod schemas the API already validates against
 * (§12.1, A-04).
 *
 * One source of truth. A contract written separately from the validation describes what
 * somebody meant rather than what the server does, and the gap only surfaces when a client
 * trusts it.
 *
 * Run with `--check` in CI: it regenerates, compares, and fails on any drift.
 */

const OUTPUT = resolve(__dirname, '../../../../docs/api/openapi.json')

interface OpenApiDocument {
  openapi: string
  info: Record<string, unknown>
  servers: { url: string; description: string }[]
  tags: { name: string; description: string }[]
  components: Record<string, unknown>
  paths: Record<string, Record<string, unknown>>
}

const TAGS = [
  { name: 'auth', description: 'Phone verification, sessions and devices' },
  { name: 'users', description: 'Profile and privacy settings' },
  { name: 'contacts', description: 'Privacy-preserving contact discovery' },
  { name: 'organizations', description: 'Tenants, membership and invitations' },
  { name: 'workspaces', description: 'Workspaces and their policy' },
  { name: 'conversations', description: 'Rooms, messages, sync and receipts' },
  { name: 'media', description: 'File and media upload pipeline' },
  { name: 'calls', description: 'Voice and video call room management' },
  { name: 'payments', description: 'Digital wallet and QRIS payment integration' },
  { name: 'miniapps', description: 'Mini Programs directory and runtime sandbox' },
  { name: 'groups', description: 'Group lifecycle, members and roles' },
  { name: 'tasks', description: 'Work items inside a conversation' },
  { name: 'reminders', description: 'Time-based nudges, for yourself or a colleague' },
  { name: 'ai', description: 'Consent, Catch Up, exclusion and emergency flags' },
  { name: 'business', description: 'Official business accounts, articles and customer support' },
  { name: 'social', description: 'Moments feed, short-video channels, and creator interactions' },
  { name: 'ecosystem', description: 'Food delivery, ride hailing, bill payments, and event ticketing' },
  { name: 'workos', description: 'Work OS collaborative docs, block editor, and team approvals' },
  { name: 'commerce', description: 'Merchant storefronts, product catalog, cart, orders, and courier tracking' },
  { name: 'reports', description: 'User-initiated disclosures to moderation' },
  { name: 'privacy', description: 'Account deletion and data export' },
  { name: 'admin', description: 'Operator dashboard. Shared secret, not a user session' },
  { name: 'health', description: 'Liveness and readiness' },
]

/** The error envelope every failure uses (§12.1). */
const ERROR_SCHEMA = {
  type: 'object',
  required: ['error', 'message'],
  properties: {
    error: { type: 'string', description: 'Stable machine-readable code' },
    message: { type: 'string', description: 'A sentence a person can act on' },
    correlationId: { type: 'string' },
    fields: {
      type: 'array',
      items: {
        type: 'object',
        properties: { path: { type: 'string' }, message: { type: 'string' } },
      },
    },
  },
}

function schemaFor(zodSchema: unknown): unknown {
  const json = zodToJsonSchema(zodSchema as never, { target: 'openApi3', $refStrategy: 'none' })
  // The generator emits a top-level $schema that OpenAPI has no use for.
  const { $schema, ...rest } = json as Record<string, unknown>
  void $schema
  return rest
}

function operationFor(route: RouteDefinition): Record<string, unknown> {
  const parameters: unknown[] = []

  for (const name of route.params ?? []) {
    parameters.push({
      name,
      in: 'path',
      required: true,
      schema: { type: 'string', format: 'uuid' },
    })
  }

  if (route.query) {
    const shape = schemaFor(route.query) as {
      properties?: Record<string, unknown>
      required?: string[]
    }
    for (const [name, definition] of Object.entries(shape.properties ?? {})) {
      parameters.push({
        name,
        in: 'query',
        required: (shape.required ?? []).includes(name),
        schema: definition,
      })
    }
  }

  const operation: Record<string, unknown> = {
    tags: [route.tag],
    summary: route.summary,
    operationId: `${route.method}${route.path.replace(/[/{}]/g, '_')}`,
    ...(route.requirement ? { description: `Requirement: ${route.requirement}` } : {}),
    ...(route.adminSecret
      ? { security: [{ adminSecret: [] }] }
      : route.auth
        ? { security: [{ bearerAuth: [] }] }
        : { security: [] }),
    ...(parameters.length > 0 ? { parameters } : {}),
    // Published so a client can tell which role a call needs *before* it is refused, and so
    // `route-roles.e2e.mjs` can call each declaring route as each role of a real tenant.
    ...(route.authz && route.authz.length > 0
      ? {
          'x-willow-authz': route.authz.map((entry) => ({
            action: entry.action,
            scope: entry.scope,
            ...(entry.when ? { when: entry.when } : {}),
          })),
        }
      : {}),
    responses: {
      [String(route.status)]: {
        description: 'Success',
        ...(route.response ? {
          content: { 'application/json': {
            schema: { $ref: `#/components/schemas/${route.response}` },
          } },
        } : {}),
      },
      '400': {
        description: 'Validation failed',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
      },
      ...(route.adminSecret
        ? {
            '401': {
              description: 'Missing or wrong X-Admin-Secret',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
            },
            '503': {
              description: 'ADMIN_SECRET is not configured on this deployment',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
            },
          }
        : route.auth
          ? {
              '401': {
                description: 'Not signed in, or the session was revoked',
                content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
              },
              '404': {
                description:
                  'Not found, or hidden — a resource whose existence must stay secret is reported as absent',
                content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
              },
            }
          : {}),
      // Declared codes, deliberately not pinned to one status.
      //
      // These used to be documented as 409, which was wrong for most of them: a denied action is
      // 403, a hidden resource is 404, an expired invitation is 410. A generated client that
      // branches on the status would have been told the wrong thing, so the codes are listed
      // against the OpenAPI `default` response instead of against statuses that were guessed.
      // Pinning each code's real status is tracked as remaining M0 work.
      ...(route.errors && route.errors.length > 0
        ? {
            default: {
              description: `May return: ${route.errors.join(', ')}`,
              content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
            },
          }
        : {}),
    },
  }

  if (route.body) {
    operation.requestBody = {
      required: true,
      content: { 'application/json': { schema: schemaFor(route.body) } },
    }
  }

  return operation
}

export function buildDocument(): OpenApiDocument {
  // `zodToJsonSchema` is generic over the *literal* schema types passed as `definitions`, and the
  // conversation schemas nest deeply enough that resolving that generic exceeds TypeScript's
  // instantiation limit (TS2589). Calling through a narrowed signature keeps the runtime call
  // identical while giving `tsc` a shape it can resolve in one step.
  const toJsonSchema = zodToJsonSchema as unknown as (
    schema: ZodTypeAny,
    options: {
      target: string
      definitions: Record<string, ZodTypeAny>
      basePath: string[]
      definitionPath: string
    },
  ) => unknown

  const responseDefinitions = toJsonSchema(z.any(), {
    target: 'openApi3',
    definitions: RESPONSE_SCHEMAS,
    basePath: ['#', 'components'],
    definitionPath: 'schemas',
  }) as { schemas?: Record<string, unknown> }
  const paths: Record<string, Record<string, unknown>> = {}

  for (const route of ROUTES) {
    const path = `/v1${route.path}`
    paths[path] ??= {}
    paths[path]![route.method] = operationFor(route)
  }

  return {
    // 3.0.3, not 3.1: `zodToJsonSchema` is called with `target: 'openApi3'`, which writes
    // nullability as `nullable: true` — the 3.0 spelling. Declaring 3.1 told every consumer to
    // read the 3.1 spelling (`type: ['string','null']`) instead, so a nullable field looked
    // non-nullable. That is not cosmetic: the generated Dart client typed `PublicUser.username`
    // as non-nullable and threw on every account whose username is null, which reached a person
    // as "Layanan belum dapat dihubungi" during sign-in.
    openapi: '3.0.3',
    info: {
      title: 'Willow API',
      version: '0.1.0',
      description:
        'AI-native work messenger. Generated from the zod schemas the server validates ' +
        'against — this document and the running code cannot disagree.',
    },
    servers: [{ url: 'http://localhost:4000', description: 'Local development' }],
    tags: TAGS,
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        adminSecret: {
          type: 'apiKey',
          in: 'header',
          name: 'X-Admin-Secret',
          description:
            'Operator secret for /admin. Not a user session — issued to humans, not devices.',
        },
      },
      schemas: { Error: ERROR_SCHEMA, ...responseDefinitions.schemas },
    },
    paths,
  }
}

function main(): void {
  const document = buildDocument()
  const serialised = `${JSON.stringify(document, null, 2)}\n`
  const check = process.argv.includes('--check')

  if (check) {
    if (!existsSync(OUTPUT)) {
      console.error(`OpenAPI document missing at ${OUTPUT}. Run: pnpm --filter @willow/api openapi`)
      process.exit(1)
    }

    if (readFileSync(OUTPUT, 'utf8') !== serialised) {
      console.error(
        'OpenAPI document is out of date.\n' +
          'A route or schema changed without the checked-in contract being regenerated.\n' +
          'Run: pnpm --filter @willow/api openapi',
      )
      process.exit(1)
    }

    console.log(`OpenAPI up to date — ${Object.keys(document.paths).length} paths.`)
    return
  }

  mkdirSync(dirname(OUTPUT), { recursive: true })
  writeFileSync(OUTPUT, serialised)
  console.log(
    `Wrote ${OUTPUT} — ${Object.keys(document.paths).length} paths, ${ROUTES.length} operations.`,
  )
}

if (require.main === module) main()
