import { describe, expect, it } from 'vitest'
import { RequestMethod } from '@nestjs/common'
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants'
import { ROUTES } from '../src/openapi/registry'
import { AdminController } from '../src/admin/admin.controller'
import { AiController } from '../src/ai/ai.controller'
import { AuthController } from '../src/auth/auth.controller'
import { BusinessController } from '../src/business/business.controller'
import { CallsController } from '../src/calls/calls.controller'
import { ContactsController } from '../src/contacts/contacts.controller'
import { ConversationsController } from '../src/conversations/conversations.controller'
import { EcosystemController } from '../src/ecosystem/ecosystem.controller'
import { HealthController } from '../src/health/health.controller'
import { GroupsController } from '../src/groups/groups.controller'
import { MessagesController } from '../src/conversations/messages.controller'
import { MediaController } from '../src/media/media.controller'
import { MiniAppsController } from '../src/miniapps/miniapps.controller'
import { NotificationsController } from '../src/notifications/notifications.controller'
import { OrganizationsController } from '../src/organizations/organizations.controller'
import { PaymentsController } from '../src/payments/payments.controller'
import { PrivacyController } from '../src/privacy/privacy.controller'
import { RemindersController } from '../src/reminders/reminders.controller'
import { SocialController } from '../src/social/social.controller'
import { ReportsController } from '../src/reports/reports.controller'
import { TasksController } from '../src/tasks/tasks.controller'
import { UsersController } from '../src/users/users.controller'
import { WorkspacesController } from '../src/workspaces/workspaces.controller'
import { WorkOSController } from '../src/workos/workos.controller'
import { CommerceController } from '../src/commerce/commerce.controller'

/**
 * The published contract must describe the API that is actually served.
 *
 * `docs/api/openapi.json` is a checked-in artifact with a CI gate, and the gate compared it against
 * the registry — but nothing compared the registry against the controllers. So ten handlers could
 * be added and the contract would still be "in sync", because both sides of the comparison were the
 * same hand-written list. That is the defect this test closes: tasks, reminders, admin and contact
 * blocking were served and undocumented, and every gate passed.
 *
 * Route metadata is read directly from the controller classes rather than by booting the
 * application. Booting would open a WebSocket server and require a database, for a question that
 * decorators already answer.
 */

/** Every controller registered in `AppModule`. A new controller belongs in this list. */
const CONTROLLERS = [
  AdminController,
  AiController,
  AuthController,
  BusinessController,
  CallsController,
  ContactsController,
  ConversationsController,
  EcosystemController,
  HealthController,
  MediaController,
  GroupsController,
  MessagesController,
  MiniAppsController,
  NotificationsController,
  OrganizationsController,
  PaymentsController,
  PrivacyController,
  RemindersController,
  SocialController,
  ReportsController,
  TasksController,
  UsersController,
  WorkspacesController,
  WorkOSController,
  CommerceController,
]

/** `@Controller()` with no argument means the routes hang off the root. */
function normalise(segment: string | undefined): string {
  if (!segment || segment === '/') return ''
  return segment.startsWith('/') ? segment.slice(1) : segment
}

/** `get /tasks/{id}` — the same shape the registry uses. */
function routesServedByNest(): string[] {
  const found: string[] = []

  for (const controller of CONTROLLERS) {
    const base = normalise(Reflect.getMetadata(PATH_METADATA, controller) as string | undefined)

    // The list above is a union of distinct class types, so `prototype` is a union too and cannot
    // be indexed by a name discovered at runtime. Widening once here keeps the reflection honest
    // without loosening the type of the list itself.
    const prototype = controller.prototype as unknown as Record<string, unknown>

    for (const name of Object.getOwnPropertyNames(prototype)) {
      if (name === 'constructor') continue

      const handler = prototype[name] as object
      const verb = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined
      if (verb === undefined) continue

      const route = normalise(Reflect.getMetadata(PATH_METADATA, handler) as string | undefined)
      const method = RequestMethod[verb]?.toLowerCase()
      if (!method) continue

      // `{id}` in the contract, `:id` in the decorator — the same parameter, spelled for its
      // audience. Without this the two lists never match and the test would be noise.
      const path = `/${[base, route].filter(Boolean).join('/')}`.replace(/:([A-Za-z]+)/g, '{$1}')
      found.push(`${method} ${path}`)
    }
  }

  return found.sort()
}

const contractRoutes = (): string[] =>
  ROUTES.map((route) => `${route.method} ${route.path}`).sort()

describe('the OpenAPI contract matches the routes the API serves', () => {
  it('documents every route a controller serves', () => {
    const served = routesServedByNest()
    const documented = new Set(contractRoutes())

    const missing = served.filter((route) => !documented.has(route))

    expect(missing, `Served but absent from apps/api/src/openapi/registry.ts:\n${missing.join('\n')}`)
      .toEqual([])
  })

  it('documents no route that is not served', () => {
    const served = new Set(routesServedByNest())

    const phantom = contractRoutes().filter((route) => !served.has(route))

    expect(
      phantom,
      `Documented but not served — a client generated from this would call nothing:\n${phantom.join('\n')}`,
    ).toEqual([])
  })

  it('covers the whole surface, not a subset', () => {
    // A count assertion on purpose. If a controller is added to AppModule and forgotten here, the
    // two lists above would agree with each other while both ignored it.
    expect(routesServedByNest()).toHaveLength(190)
  })

  it('describes admin endpoints with the secret they take, not a bearer token', () => {
    const admin = ROUTES.filter((route) => route.tag === 'admin')

    expect(admin.length).toBeGreaterThan(0)

    for (const route of admin) {
      // `/admin` is guarded by `X-Admin-Secret` (`admin/admin-auth.ts`). Marking it `auth: true`
      // would tell a generated client to send `Authorization: Bearer`, which the guard does not
      // read — a 401 with nothing to explain it.
      expect(route.adminSecret, `${route.method} ${route.path} must use adminSecret`).toBe(true)
      expect(route.auth, `${route.method} ${route.path} must not claim bearer auth`).toBe(false)
    }
  })
})
