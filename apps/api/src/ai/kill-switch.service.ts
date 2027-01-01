import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { AuthzService, type Actor } from '../authz/authz.service'
import { Errors } from '../common/errors'

/** The features that can be stopped independently (founder amendment 2026-08-28). */
export const AI_FEATURES = ['summary', 'extraction', 'retrieval', 'transcription'] as const
export type AiFeature = (typeof AI_FEATURES)[number]

/** Sentinel for the global scope. See the schema comment on `EmergencyFlag.scopeId`. */
export const GLOBAL_SCOPE_ID = '*'

export interface KillSwitchQuery {
  feature: AiFeature
  organizationId: string | null
  workspaceId: string | null
  provider: string
}

export interface KillSwitchDecision {
  blocked: boolean
  /** Which scope stopped it, for a message a person can act on. */
  scope?: 'global' | 'organization' | 'workspace' | 'feature' | 'provider'
  reason?: string
}

/**
 * Emergency AI flags (H-07, ADR-0006).
 *
 * Five independent scopes, in the order they are evaluated: global, organization, workspace,
 * feature, provider. The first engaged flag stops the request.
 *
 * **Engaging a flag never deletes anything.** New processing stops; existing messages and
 * existing artifacts remain and stay visible. That property is asserted by test, because a
 * kill switch that destroys work is an incident rather than a control.
 */
@Injectable()
export class KillSwitchService {
  private readonly logger = new Logger(KillSwitchService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
  ) {}

  async check(query: KillSwitchQuery): Promise<KillSwitchDecision> {
    const flags = await this.prisma.emergencyFlag.findMany({
      where: {
        engaged: true,
        OR: [
          { scope: 'GLOBAL', scopeId: GLOBAL_SCOPE_ID },
          ...(query.organizationId
            ? [{ scope: 'ORGANIZATION' as const, scopeId: query.organizationId }]
            : []),
          ...(query.workspaceId
            ? [{ scope: 'WORKSPACE' as const, scopeId: query.workspaceId }]
            : []),
        ],
      },
      select: { scope: true, scopeId: true, flag: true, reason: true },
    })

    if (flags.length === 0) return { blocked: false }

    const has = (scope: string, flag: string) =>
      flags.find((f) => f.scope === scope && f.flag === flag)

    // Broadest first, so the reported reason is the one an administrator would recognise.
    const global = has('GLOBAL', 'ai.all')
    if (global) {
      return {
        blocked: true,
        scope: 'global',
        reason: global.reason ?? 'Pemrosesan AI dimatikan secara global oleh administrator platform.',
      }
    }

    const organization = has('ORGANIZATION', 'ai.all')
    if (organization) {
      return {
        blocked: true,
        scope: 'organization',
        reason: organization.reason ?? 'AI dimatikan untuk organisasi ini.',
      }
    }

    const workspace = has('WORKSPACE', 'ai.all')
    if (workspace) {
      return {
        blocked: true,
        scope: 'workspace',
        reason: workspace.reason ?? 'AI dimatikan untuk workspace ini.',
      }
    }

    const feature = flags.find((f) => f.flag === `ai.${query.feature}`)
    if (feature) {
      return {
        blocked: true,
        scope: 'feature',
        reason: feature.reason ?? `Fitur ${query.feature} sedang dinonaktifkan.`,
      }
    }

    const provider = flags.find((f) => f.flag === `provider.${query.provider}`)
    if (provider) {
      return {
        blocked: true,
        scope: 'provider',
        reason: provider.reason ?? `Penyedia ${query.provider} sedang dinonaktifkan.`,
      }
    }

    return { blocked: false }
  }

  /**
   * Sets a flag.
   *
   * Authorization is required at the scope being changed, and the change is audited with its
   * previous value — an audit line that only records the new state cannot answer "what did this
   * person actually change?".
   */
  async set(
    actor: Actor,
    input: {
      scope: 'GLOBAL' | 'ORGANIZATION' | 'WORKSPACE'
      scopeId?: string
      flag: string
      engaged: boolean
      reason?: string
    },
  ): Promise<{ flag: string; engaged: boolean }> {
    const scopeId = input.scope === 'GLOBAL' ? GLOBAL_SCOPE_ID : input.scopeId

    // Taking an AI provider out of service is a platform decision, not a tenant one: the
    // provider is shared infrastructure, and one organization's administrator disabling it
    // would silently stop AI for every other tenant on the same deployment.
    if (input.flag.startsWith('provider.') && input.scope !== 'GLOBAL') {
      throw Errors.providerFlagIsPlatformScoped()
    }

    if (input.scope === 'GLOBAL') {
      await this.authz.require(actor, 'ai.killSwitch.toggle', { kind: 'platform' })
    } else if (input.scope === 'ORGANIZATION') {
      if (!scopeId) throw new Error('scopeId is required for an organization flag')
      await this.authz.require(actor, 'ai.killSwitch.toggle', {
        kind: 'organization',
        organizationId: scopeId,
      })
    } else {
      if (!scopeId) throw new Error('scopeId is required for a workspace flag')
      await this.authz.require(actor, 'ai.killSwitch.toggle', {
        kind: 'workspace',
        workspaceId: scopeId,
      })
    }

    const previous = await this.prisma.emergencyFlag.findUnique({
      where: {
        scope_scopeId_flag: { scope: input.scope, scopeId: scopeId!, flag: input.flag },
      },
      select: { engaged: true },
    })

    const saved = await this.prisma.emergencyFlag.upsert({
      where: {
        scope_scopeId_flag: { scope: input.scope, scopeId: scopeId!, flag: input.flag },
      },
      create: {
        scope: input.scope,
        scopeId: scopeId!,
        flag: input.flag,
        engaged: input.engaged,
        reason: input.reason ?? null,
        updatedById: actor.userId,
      },
      update: {
        engaged: input.engaged,
        reason: input.reason ?? null,
        updatedById: actor.userId,
      },
      select: { flag: true, engaged: true },
    })

    await this.prisma.auditLog.create({
      data: {
        actorId: actor.userId,
        action: input.engaged ? 'ai.killSwitch.engaged' : 'ai.killSwitch.released',
        subjectType: 'emergency_flag',
        metadata: {
          scope: input.scope,
          scopeId,
          flag: input.flag,
          previous: previous?.engaged ?? false,
          next: input.engaged,
          ...(input.reason ? { reason: input.reason } : {}),
        },
      },
    })

    this.logger.warn(
      `AI kill switch ${input.engaged ? 'ENGAGED' : 'released'}: ${input.scope} ${input.flag} by ${actor.userId}`,
    )

    return saved
  }

  /** Everything currently engaged, for an administration surface. */
  async list(actor: Actor, organizationId: string) {
    // The published contract puts this in the request as a required query parameter. Without it the
    // check below asked "is this actor a member of some organization" and the query below dropped
    // the field entirely, so one tenant read every organization's flags (issue #48).
    if (!organizationId) throw Errors.organizationRequired()

    await this.authz.require(actor, 'organization.read', { kind: 'organization', organizationId })

    // Workspace flags are reachable only through the workspaces of the organization that was named.
    // `{ scope: 'WORKSPACE' }` on its own matched every workspace in the database, so an
    // administrator of one tenant read another tenant's workspace id and the reason its switch was
    // engaged, even on a correctly scoped request (issue #48).
    const rooms = await this.prisma.workspace.findMany({
      where: { organizationId, deletedAt: null },
      select: { id: true },
    })

    return this.prisma.emergencyFlag.findMany({
      where: {
        OR: [
          { scope: 'GLOBAL' },
          { scope: 'ORGANIZATION', scopeId: organizationId },
          { scope: 'WORKSPACE', scopeId: { in: rooms.map((room) => room.id) } },
        ],
      },
      orderBy: [{ scope: 'asc' }, { flag: 'asc' }],
      select: { scope: true, scopeId: true, flag: true, engaged: true, reason: true, updatedAt: true },
    })
  }
}
