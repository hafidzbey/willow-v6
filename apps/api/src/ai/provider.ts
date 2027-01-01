/**
 * The AI provider boundary (ADR-0006, §42).
 *
 * Nothing in the application talks to a model except through this interface. Swapping Anthropic
 * for OpenAI is a configuration change, not a rewrite.
 */

export type AiTier = 'cheap' | 'medium' | 'premium'

export type AiTaskKind =
  | 'worth_indexing'
  | 'language_detect'
  | 'entity_extract'
  | 'summarize'
  | 'task_candidates'
  | 'answer'
  | 'document_analysis'

/**
 * Accounting travels with every result.
 *
 * Making usage part of the return type is what stops a call site from forgetting to record it —
 * the ledger row is written from the same object the caller already has (§43).
 */
export interface AiUsage {
  provider: string
  model: string
  tier: AiTier
  inputTokens: number
  outputTokens: number
  costUsd: number
  latencyMs: number
}

export interface AiResult<T> {
  value: T
  usage: AiUsage
}

/** One message as the model sees it. Identifiers are kept so output can cite its source. */
export interface ContextMessage {
  id: string
  seq: number
  authorName: string
  authorId: string | null
  at: string
  body: string
}

export interface GenerateRequest {
  kind: AiTaskKind
  tier: AiTier
  system: string
  messages: ContextMessage[]
  language: string
}

export interface ExtractRequest<T> {
  kind: AiTaskKind
  tier: AiTier
  messages: ContextMessage[]
  language: string
  /** Identifies the shape being requested; the provider validates against it. */
  schemaId: string
  schemaVersion: string
  /** Used by the local provider; a network provider sends it as a tool definition. */
  example?: T
}

export interface AIProvider {
  readonly name: string
  generate(request: GenerateRequest): Promise<AiResult<string>>
  extractStructuredData<T>(request: ExtractRequest<T>): Promise<AiResult<T>>
  classify<T extends string>(
    request: GenerateRequest & { labels: readonly T[] },
  ): Promise<AiResult<T>>
}
