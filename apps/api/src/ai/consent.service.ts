import { Injectable } from '@nestjs/common'
import { env } from '@willow/config'
import { PrismaService } from '../prisma/prisma.service'
import { AuthzService, type Actor } from '../authz/authz.service'
import { Errors } from '../common/errors'
import { MemoryConsistencyService } from './memory-consistency.service'

/**
 * AI processing consent, per conversation, per person, per policy version (§6.3 P0, ADR-0004).
 *
 * Consent is bound to the policy *text* it was given under. Changing the wording invalidates
 * every prior consent and re-prompts — otherwise "they agreed" quietly comes to mean "they
 * agreed to something else".
 */
@Injectable()
export class ConsentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
    private readonly memory: MemoryConsistencyService,
  ) {}

  private get policyVersion(): string {
    return env().CONSENT_POLICY_VERSION
  }

  async grant(actor: Actor, conversationId: string) {
    await this.authz.require(actor, 'ai.consent.grant', { kind: 'conversation', conversationId })

    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { scope: true, privacyMode: true },
    })

    if (!conversation) throw Errors.notFound('That conversation')

    // The database trigger refuses this too. Checking here as well turns a raw constraint
    // violation into a sentence a person can act on.
    if (conversation.scope === 'PERSONAL') {
      throw Errors.aiNotAvailable('Obrolan pribadi tidak dapat mengaktifkan AI.')
    }

    if (conversation.privacyMode !== 'AI_WORKSPACE') {
      throw Errors.aiNotAvailable('Ruangan ini adalah Private Room, bukan AI Workspace.')
    }

    const consent = await this.prisma.aiProcessingConsent.upsert({
      where: {
        conversationId_userId_policyVersion: {
          conversationId,
          userId: actor.userId,
          policyVersion: this.policyVersion,
        },
      },
      create: { conversationId, userId: actor.userId, policyVersion: this.policyVersion },
      update: { revokedAt: null },
      select: { policyVersion: true, grantedAt: true },
    })

    await this.prisma.auditLog.create({
      data: {
        actorId: actor.userId,
        action: 'ai.consent.granted',
        subjectType: 'conversation',
        subjectId: conversationId,
        metadata: { policyVersion: consent.policyVersion },
      },
    })

    return {
      granted: true,
      policyVersion: consent.policyVersion,
      grantedAt: consent.grantedAt.toISOString(),
    }
  }

  /**
   * Revokes consent.
   *
   * Stops future processing. Existing artifacts are **not** deleted here — removing generated
   * work that colleagues have already acted on is a separate, deliberate operation, not a side
   * effect of one person changing their mind (§13.5).
   */
  async revoke(actor: Actor, conversationId: string) {
    await this.authz.require(actor, 'ai.consent.grant', { kind: 'conversation', conversationId })

    const { count } = await this.prisma.aiProcessingConsent.updateMany({
      where: { conversationId, userId: actor.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    })

    await this.prisma.auditLog.create({
      data: {
        actorId: actor.userId,
        action: 'ai.consent.revoked',
        subjectType: 'conversation',
        subjectId: conversationId,
        metadata: { revoked: count },
      },
    })

    return { granted: false, revoked: count }
  }

  async status(actor: Actor, conversationId: string) {
    await this.authz.require(actor, 'conversation.read', { kind: 'conversation', conversationId })

    const consent = await this.prisma.aiProcessingConsent.findFirst({
      where: {
        conversationId,
        userId: actor.userId,
        revokedAt: null,
        policyVersion: this.policyVersion,
      },
      select: { grantedAt: true },
    })

    const members = await this.prisma.conversationMember.findMany({
      where: { conversationId, leftAt: null },
      select: { userId: true, user: { select: { displayName: true } } },
    })

    const consented = await this.prisma.aiProcessingConsent.findMany({
      where: { conversationId, revokedAt: null, policyVersion: this.policyVersion },
      select: { userId: true },
    })

    const consentedIds = new Set(consented.map((c) => c.userId))

    return {
      granted: consent !== null,
      policyVersion: this.policyVersion,
      grantedAt: consent?.grantedAt.toISOString() ?? null,
      // Shown in the room so members can see who has agreed, rather than assuming (§6.3 P0).
      members: members.map((m) => ({
        userId: m.userId,
        displayName: m.user.displayName,
        consented: consentedIds.has(m.userId),
      })),
    }
  }

  /**
   * §6.3 P0 — exclude a message from AI memory.
   *
   * ## Who may exclude
   *
   * | Actor | May exclude | May reverse |
   * |---|---|---|
   * | The message's author | Their own message | An `AUTHOR` exclusion on their own message |
   * | A workspace administrator | Any message in the workspace | Either kind |
   * | Anyone else | No | No |
   *
   * ## Why both, and how conflicts resolve
   *
   * An author needs it because they may have written something they do not want summarised
   * back to the room. An administrator needs it because governance sometimes requires removing
   * content from memory that the author will not remove — a pasted credential, a customer's
   * personal data.
   *
   * **Exclusion wins over inclusion.** While any exclusion is active the message stays out. An
   * `ADMIN` exclusion cannot be reversed by the author, because a governance decision that one
   * person can undo is not a governance decision. An `AUTHOR` exclusion *can* be reversed by an
   * administrator, since they already have the authority to exclude anything in the room —
   * withholding the reverse would be inconsistent rather than protective.
   *
   * Excluding also invalidates memory that already drew on the message and rewinds the
   * processing cursor, so the exclusion applies retroactively rather than only going forward.
   */
  async setMessageExclusion(actor: Actor, messageId: string, excluded: boolean) {
    const message = await this.prisma.message.findUnique({
      where: { id: messageId },
      select: {
        conversationId: true,
        senderId: true,
        excludedFromAi: true,
        excludedByRole: true,
      },
    })

    if (!message) throw Errors.notFound('That message')

    await this.authz.require(actor, 'conversation.read', {
      kind: 'conversation',
      conversationId: message.conversationId,
    })

    const isAuthor = message.senderId === actor.userId
    const adminDecision = await this.authz.check(actor, 'workspace.policy.update', {
      kind: 'conversation',
      conversationId: message.conversationId,
    })
    const isAdmin = adminDecision.allowed

    if (!isAuthor && !isAdmin) {
      throw Errors.forbidden()
    }

    if (excluded) {
      // An administrator's exclusion outranks an author's and is recorded as such, so a later
      // reversal is judged against the stronger authority.
      const role = isAdmin ? 'ADMIN' : 'AUTHOR'

      await this.prisma.$transaction(async (tx) => {
        await tx.message.update({
          where: { id: messageId },
          data: {
            excludedFromAi: true,
            excludedById: actor.userId,
            excludedByRole: role,
            excludedAt: new Date(),
          },
        })

        // Same transaction: an exclusion that commits while its invalidation rolls back would
        // leave memory quoting the message the author just removed.
        await this.memory.onMessageChanged(messageId, 'message_excluded', tx)
      })

      await this.prisma.auditLog.create({
        data: {
          actorId: actor.userId,
          action: 'ai.message.excluded',
          subjectType: 'message',
          subjectId: messageId,
          metadata: { role },
        },
      })

      return { messageId, excludedFromAi: true, excludedByRole: role }
    }

    if (!message.excludedFromAi) {
      return { messageId, excludedFromAi: false, excludedByRole: null }
    }

    if (message.excludedByRole === 'ADMIN' && !isAdmin) {
      throw Errors.exclusionLocked()
    }

    await this.prisma.message.update({
      where: { id: messageId },
      data: {
        excludedFromAi: false,
        excludedById: null,
        excludedByRole: null,
        excludedAt: null,
      },
    })

    await this.prisma.auditLog.create({
      data: {
        actorId: actor.userId,
        action: 'ai.message.exclusion_removed',
        subjectType: 'message',
        subjectId: messageId,
      },
    })

    return { messageId, excludedFromAi: false, excludedByRole: null }
  }
}
