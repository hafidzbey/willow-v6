import type { AiTaskKind, AiTier } from './provider'

/**
 * Model routing (§43, ADR-0006).
 *
 * A pure function of task kind and context size, unit-tested — because a routing regression
 * does not throw, it just quietly sends everything to the most expensive model and shows up as
 * an invoice a month later.
 */

/** Above this many messages, a summary is doing real work and earns the better model. */
const PREMIUM_CONTEXT_THRESHOLD = 120

const BASE_TIER: Record<AiTaskKind, AiTier> = {
  worth_indexing: 'cheap',
  language_detect: 'cheap',
  entity_extract: 'cheap',
  summarize: 'medium',
  task_candidates: 'medium',
  answer: 'medium',
  document_analysis: 'premium',
}

export interface RoutingInput {
  kind: AiTaskKind
  messageCount: number
  /** Set when a budget cap has been reached; premium work degrades rather than failing. */
  degraded?: boolean
}

export function routeTier(input: RoutingInput): AiTier {
  const base = BASE_TIER[input.kind]

  // A large context makes a summary genuinely harder, so it escalates once — but only from
  // medium. Cheap tasks stay cheap no matter how much text is involved; that is the entire
  // reason they are cheap tasks.
  const escalated =
    base === 'medium' && input.messageCount >= PREMIUM_CONTEXT_THRESHOLD ? 'premium' : base

  if (!input.degraded) return escalated

  // Under budget pressure premium degrades to medium and medium to cheap. The request still
  // completes; §74 asks for graceful degradation, not a failure mid-conversation.
  if (escalated === 'premium') return 'medium'
  if (escalated === 'medium') return 'cheap'
  return 'cheap'
}
