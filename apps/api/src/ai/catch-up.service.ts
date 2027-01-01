import { Injectable, Logger } from '@nestjs/common'
import { Prisma } from '@willow/database'
import { env } from '@willow/config'
import { PrismaService } from '../prisma/prisma.service'
import { AuthzService, type Actor } from '../authz/authz.service'
import { Errors } from '../common/errors'
import { RateLimitService } from '../auth/rate-limit.service'
import { KillSwitchService } from './kill-switch.service'
import { LocalDeterministicProvider } from './local-provider'
import { routeTier } from './routing'
import { SUMMARY_SCHEMA_ID, SUMMARY_SCHEMA_VERSION, claimsOf, summaryIsEmpty, summarySchema, type Summary } from './schemas'
import type { AIProvider, ContextMessage } from './provider'

/** Token budget for one catch-up. A fifty-thousand-message room costs the same as a fifty. */
/** Signals that another run committed an artifact for this window while this one was working. */
class WindowAlreadyBuilt extends Error {}

const CONTEXT_TOKEN_BUDGET = 6_000
const MAX_CONTEXT_MESSAGES = 300

export interface CatchUpResult {
  artifactId: string
  grounded: boolean
  summary: Summary
  citations: { claimPath: string; messageId: string; excerpt: string }[]
  fromSeq: number
  toSeq: number
  schemaVersion: string
  generatedAt: string
  /** Present when nothing was produced, so the client can explain rather than show a blank. */
  reason?: string
}

/**
 * Catch Up (§6.4 P0, ADR-0006).
 *
 * Four gates run before a single message reaches the provider, in this order:
 *
 *   1. **Authorization** — the actor may invoke AI in this conversation.
 *   2. **Privacy mode** — the room is an AI Workspace. A personal chat or Private Room is
 *      refused here, and the database constraint refuses it again underneath (ADR-0002).
 *   3. **Consent** — an unrevoked consent row exists for the current policy version.
 *   4. **Kill switch** — no engaged flag at any of the five scopes.
 *
 * Only then is a bounded context built, and only messages the member has not excluded.
 *
 * A fifth check is not a gate but a budget: `RATE_LIMIT_AI_PER_HOUR`, consumed per caller
 * immediately before a generation that will actually reach a provider. Answers that come from
 * nothing new, or from an artifact that already covers the window, cost nothing and are not
 * metered — the limit is on spending, not on asking.
 */
@Injectable()
export class CatchUpService {
  private readonly logger = new Logger(CatchUpService.name)
  private readonly provider: AIProvider = new LocalDeterministicProvider()

  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
    private readonly killSwitch: KillSwitchService,
    private readonly rateLimit: RateLimitService,
  ) {}

  async run(actor: Actor, conversationId: string, options: { sinceSeq?: number } = {}): Promise<CatchUpResult> {
    await this.authz.require(actor, 'ai.invoke', { kind: 'conversation', conversationId })

    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      select: {
        id: true,
        scope: true,
        privacyMode: true,
        organizationId: true,
        workspaceId: true,
        lastSeq: true,
        workspace: { select: { policy: { select: { aiEnabled: true } } } },
      },
    })

    if (!conversation) throw Errors.notFound('That conversation')

    // Gate 2 — privacy mode.
    if (conversation.privacyMode !== 'AI_WORKSPACE') {
      throw Errors.aiNotAvailable(
        conversation.scope === 'PERSONAL'
          ? 'Obrolan pribadi tidak diproses AI.'
          : 'Ruangan ini adalah Private Room, jadi Willow tidak membacanya.',
      )
    }

    // Gate 2b — the workspace administrator's own AI toggle (§6.3 P0, D-04).
    //
    // This is a normal governance control, separate from the emergency kill switch: an
    // administrator turning AI off for their workspace should not require a platform incident.
    // A workspace with no policy row has AI off, because the safe default for processing
    // someone's conversation is "no".
    if (conversation.workspaceId && conversation.workspace?.policy?.aiEnabled !== true) {
      throw Errors.aiNotAvailable('AI dimatikan untuk workspace ini oleh administrator.')
    }

    // Gate 3 — consent, bound to the policy text currently in force.
    const consent = await this.prisma.aiProcessingConsent.findFirst({
      where: {
        conversationId,
        userId: actor.userId,
        revokedAt: null,
        policyVersion: env().CONSENT_POLICY_VERSION,
      },
      select: { id: true },
    })

    if (!consent) {
      throw Errors.aiConsentRequired()
    }

    // Gate 4 — emergency flags.
    const blocked = await this.killSwitch.check({
      feature: 'summary',
      organizationId: conversation.organizationId,
      workspaceId: conversation.workspaceId,
      provider: this.provider.name,
    })

    if (blocked.blocked) {
      throw Errors.aiNotAvailable(blocked.reason ?? 'Pemrosesan AI sedang dinonaktifkan.')
    }

    // Incremental: resume from where the last summary stopped, unless the caller asked for a
    // specific window (§75, §9.4).
    const cursor = await this.prisma.memoryProcessorCursor.findUnique({
      where: { conversationId },
      select: { processedToSeq: true },
    })

    const fromSeq = options.sinceSeq ?? cursor?.processedToSeq ?? 0
    const toSeq = conversation.lastSeq

    if (toSeq <= fromSeq) {
      return this.emptyResult(fromSeq, toSeq, 'Tidak ada yang baru sejak terakhir kamu lihat.')
    }

    // A valid summary for exactly this window already answers the question. Replaying it makes
    // a repeated request free, and — more importantly — keeps a refresh from quietly charging
    // for a second identical generation.
    //
    // Checked here rather than relying on the job key, because the key must be free to change
    // when a rebuild is genuinely needed after an invalidation.
    const alreadyBuilt = await this.existingArtifact(conversationId, fromSeq, toSeq)
    if (alreadyBuilt) return alreadyBuilt

    // After the free paths, before the work: a caller who will spend budget is metered first, so a
    // refused call does not even pay for building the context it was not allowed to send.
    const limit = await this.rateLimit.consume(
      `ai:${actor.userId}`,
      env().RATE_LIMIT_AI_PER_HOUR,
      3_600,
    )

    if (!limit.allowed) {
      throw Errors.rateLimited(limit.retryAfterSeconds)
    }

    const context = await this.buildContext(conversationId, fromSeq, toSeq, {
      userId: actor.userId,
      workspaceId: conversation.workspaceId,
    })

    if (context.length === 0) {
      return this.emptyResult(fromSeq, toSeq, 'Tidak ada isi yang bisa diringkas di rentang ini.')
    }

    const tier = routeTier({ kind: 'summarize', messageCount: context.length })

    const result = await this.provider.extractStructuredData<Summary>({
      kind: 'summarize',
      tier,
      messages: context,
      language: 'id',
      schemaId: SUMMARY_SCHEMA_ID,
      schemaVersion: SUMMARY_SCHEMA_VERSION,
    })

    // Model output is untrusted input. Validate before reading a single field.
    const summary = summarySchema.parse(result.value)
    const grounded = !summaryIsEmpty(summary)

    let artifact: { id: string; generatedAt: string; citations: { claimPath: string; messageId: string; excerpt: string }[] }

    try {
      artifact = await this.persist({
        actor,
        conversation,
        summary,
        grounded,
        fromSeq,
        toSeq,
        usage: result.usage,
        tier,
      })
    } catch (error) {
      // Either the in-transaction check found a committed artifact, or two runs raced all the
      // way to the unique key. Both mean the same thing: somebody else already answered this,
      // so return their answer rather than generating a second identical summary (§12.1).
      const raced =
        error instanceof WindowAlreadyBuilt ||
        (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')

      if (raced) {
        const existing = await this.existingArtifact(conversationId, fromSeq, toSeq)
        if (existing) return existing
      }

      throw error
    }

    this.logger.log(
      `Catch Up ${conversationId} seq ${fromSeq}→${toSeq}: ${context.length} messages, grounded ${grounded}`,
    )

    return {
      artifactId: artifact.id,
      grounded,
      summary,
      citations: artifact.citations,
      fromSeq,
      toSeq,
      schemaVersion: SUMMARY_SCHEMA_VERSION,
      generatedAt: artifact.generatedAt,
      ...(grounded ? {} : { reason: 'Bukti tidak cukup untuk membuat ringkasan.' }),
    }
  }

  /**
   * Builds a token-budgeted context.
   *
   * Excluded messages are removed *before* the context is built, not filtered out of the answer
   * afterwards — a message a member excluded must never reach a model at all (§6.3 P0).
   *
   * When the range exceeds the budget, the **oldest** messages are dropped: recent context is
   * what a catch-up is for.
   */
  private async buildContext(
    conversationId: string,
    fromSeq: number,
    toSeq: number,
    viewer: { userId: string; workspaceId: string | null },
  ): Promise<ContextMessage[]> {
    // A guest may not be summarised material from before they joined (§6.3 P0).
    //
    // Guests cannot invoke AI today, so this is defence in depth rather than a live hole — but
    // the day guest AI is enabled, a summary is exactly how pre-join history would leak, and
    // the clamp would be easy to forget at that point.
    let floor = fromSeq

    if (viewer.workspaceId) {
      const guest = await this.prisma.guest.findFirst({
        where: { workspaceId: viewer.workspaceId, userId: viewer.userId, revokedAt: null },
        select: { historyFromSeq: true },
      })

      if (guest) floor = Math.max(floor, (guest.historyFromSeq ?? toSeq) - 1)
    }

    const rows = await this.prisma.message.findMany({
      where: {
        conversationId,
        seq: { gt: floor, lte: toSeq },
        deletedAt: null,
        type: { in: ['TEXT', 'DOCUMENT', 'IMAGE', 'VIDEO', 'VOICE'] },
        body: { not: null },
        excludedFromAi: false,
      },
      orderBy: { seq: 'desc' },
      take: MAX_CONTEXT_MESSAGES,
      select: {
        id: true,
        seq: true,
        body: true,
        createdAt: true,
        senderId: true,
        sender: { select: { displayName: true } },
      },
    })

    const selected: ContextMessage[] = []
    let tokens = 0

    for (const row of rows) {
      const body = row.body ?? ''
      const cost = Math.ceil(body.length / 4)
      if (tokens + cost > CONTEXT_TOKEN_BUDGET) break

      tokens += cost
      selected.push({
        id: row.id,
        seq: row.seq,
        authorId: row.senderId,
        authorName: row.sender?.displayName ?? 'Sistem',
        at: row.createdAt.toISOString(),
        body,
      })
    }

    return selected.reverse()
  }

  private async persist(input: {
    actor: Actor
    conversation: { id: string; organizationId: string | null }
    summary: Summary
    grounded: boolean
    fromSeq: number
    toSeq: number
    usage: { provider: string; model: string; inputTokens: number; outputTokens: number; costUsd: number; latencyMs: number }
    tier: string
  }) {
    return this.prisma.$transaction(async (tx) => {
      // Re-checked inside the transaction, not only before generating.
      //
      // Two runs started together both find nothing on the first check; the slower one then
      // finishes its provider call after the faster one has already committed. Without this
      // second look it would write a duplicate summary of identical content — and be billed
      // for it.
      const committed = await tx.aiArtifact.findFirst({
        where: {
          conversationId: input.conversation.id,
          fromSeq: input.fromSeq,
          toSeq: input.toSeq,
          invalidatedAt: null,
        },
        select: { id: true },
      })

      if (committed) throw new WindowAlreadyBuilt()

      // The idempotency key names the request *and the state it was made against*.
      //
      // Window alone is not enough: after an edit or an exclusion invalidates a summary, a
      // rebuild of the very same window is a different, necessary request — and a key that
      // ignored that would reject it forever, leaving the conversation permanently without
      // memory for that range.
      //
      // Counting prior artifacts gives both properties at once. Two concurrent runs read the
      // same count, collide, and one replays the other's result; a run after an invalidation
      // reads a higher count and proceeds.
      const revision = await tx.aiArtifact.count({
        where: {
          conversationId: input.conversation.id,
          fromSeq: input.fromSeq,
          toSeq: input.toSeq,
        },
      })

      const job = await tx.aiJob.create({
        data: {
          conversationId: input.conversation.id,
          requestedById: input.actor.userId,
          kind: 'CATCH_UP',
          status: 'SUCCEEDED',
          // Same window, same requester, same result — a retried request replays rather than
          // regenerating (§12.1).
          idempotencyKey: `catchup:${input.conversation.id}:${input.fromSeq}:${input.toSeq}:${input.actor.userId}:r${revision}`,
          fromSeq: input.fromSeq,
          toSeq: input.toSeq,
          completedAt: new Date(),
        },
        select: { id: true },
      })

      const artifact = await tx.aiArtifact.create({
        data: {
          jobId: job.id,
          conversationId: input.conversation.id,
          kind: 'SUMMARY',
          body: input.summary as unknown as object,
          schemaVersion: SUMMARY_SCHEMA_VERSION,
          promptVersion: 'catchup.v1',
          grounded: input.grounded,
          fromSeq: input.fromSeq,
          toSeq: input.toSeq,
          language: 'id',
        },
        select: { id: true, generatedAt: true },
      })

      // Every claim traces to the message that produced it. Without this there is no source
      // chip, and without a source chip the answer is a rumour (§6.4 P0).
      const citations = claimsOf(input.summary).flatMap(({ path, claim }) =>
        claim.sourceMessageIds.map((messageId) => ({
          claimPath: path,
          messageId,
          excerpt: claim.text.slice(0, 500),
        })),
      )

      if (citations.length > 0) {
        await tx.aiArtifactSource.createMany({
          data: citations.map((c) => ({
            artifactId: artifact.id,
            messageId: c.messageId,
            claimPath: c.claimPath,
            excerpt: c.excerpt,
          })),
          skipDuplicates: true,
        })
      }

      await tx.aiUsageLedger.create({
        data: {
          jobId: job.id,
          userId: input.actor.userId,
          organizationId: input.conversation.organizationId,
          conversationId: input.conversation.id,
          feature: 'catch_up',
          route: input.tier,
          provider: input.usage.provider,
          model: input.usage.model,
          inputTokens: input.usage.inputTokens,
          outputTokens: input.usage.outputTokens,
          costUsd: input.usage.costUsd,
          latencyMs: input.usage.latencyMs,
        },
      })

      await tx.memoryProcessorCursor.upsert({
        where: { conversationId: input.conversation.id },
        create: { conversationId: input.conversation.id, processedToSeq: input.toSeq },
        update: { processedToSeq: input.toSeq },
      })

      return { id: artifact.id, generatedAt: artifact.generatedAt.toISOString(), citations }
    })
  }

  /** Replays an artifact already produced for exactly this window. */
  private async existingArtifact(
    conversationId: string,
    fromSeq: number,
    toSeq: number,
  ): Promise<CatchUpResult | null> {
    const artifact = await this.prisma.aiArtifact.findFirst({
      where: { conversationId, fromSeq, toSeq, invalidatedAt: null },
      orderBy: { generatedAt: 'desc' },
      select: {
        id: true,
        body: true,
        grounded: true,
        generatedAt: true,
        sources: { select: { claimPath: true, messageId: true, excerpt: true } },
      },
    })

    if (!artifact) return null

    return {
      artifactId: artifact.id,
      grounded: artifact.grounded,
      summary: artifact.body as unknown as Summary,
      citations: artifact.sources,
      fromSeq,
      toSeq,
      schemaVersion: SUMMARY_SCHEMA_VERSION,
      generatedAt: artifact.generatedAt.toISOString(),
    }
  }

  private emptyResult(fromSeq: number, toSeq: number, reason: string): CatchUpResult {
    return {
      artifactId: '',
      grounded: false,
      summary: { decisions: [], tasks: [], approvals: [], risks: [], questions: [], context: [] },
      citations: [],
      fromSeq,
      toSeq,
      schemaVersion: SUMMARY_SCHEMA_VERSION,
      generatedAt: new Date().toISOString(),
      reason,
    }
  }
}
