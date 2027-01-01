import { createHash } from 'node:crypto'
import type {
  AIProvider,
  AiResult,
  AiUsage,
  ContextMessage,
  ExtractRequest,
  GenerateRequest,
} from './provider'
import { EMPTY_SUMMARY, summarySchema, type Claim, type Summary } from './schemas'

/**
 * Deterministic local provider (ADR-0006, §25 slice requirements).
 *
 * Given the same messages it returns the same output, byte for byte, including the same source
 * ids. That is what makes the grounding and citation tests assertions rather than guesses.
 *
 * It is **not** a mock that returns canned text regardless of input. It reads the messages,
 * classifies them by the cues an Indonesian work group actually uses, and cites the message it
 * drew each claim from — so a summary that cites the wrong message fails a test here exactly as
 * it would with a real model.
 *
 * No network call. This provider is what lets the whole AI path be exercised before a
 * data-processing agreement exists (§24.2).
 */

interface Cue {
  section: keyof Summary
  patterns: RegExp[]
}

/**
 * Cues are Indonesian first, because the pilots are Indonesian teams and a summariser tuned to
 * English would look like it worked while missing every real decision.
 */
const CUES: Cue[] = [
  {
    section: 'decisions',
    patterns: [/\bsaya setujui\b/i, /\bdisetujui\b/i, /\bkita (?:pilih|putuskan|pakai)\b/i, /\bsetuju\b/i, /\bwe (?:decided|approve)\b/i],
  },
  {
    section: 'approvals',
    patterns: [/\bperlu persetujuan\b/i, /\bminta persetujuan\b/i, /\bmohon (?:approval|persetujuan)\b/i, /\bneeds approval\b/i],
  },
  {
    section: 'tasks',
    patterns: [/\btolong\b/i, /\bharus (?:sudah|dikirim|selesai)\b/i, /\bpaling lambat\b/i, /\bsebelum \d/i, /\bdeadline\b/i, /@\w+/],
  },
  {
    section: 'risks',
    patterns: [/\bturun (?:ke|dari)\b/i, /\bterlambat\b/i, /\brisiko\b/i, /\bmasalah\b/i, /\bterlalu (?:tinggi|rendah)\b/i],
  },
  {
    section: 'questions',
    patterns: [/\bbelum (?:dikunci|jelas|ada|diketahui)\b/i, /\?\s*$/, /\bmenunggu\b/i],
  },
]

/** Trimmed to a readable claim without inventing words that were never written. */
function excerpt(message: ContextMessage): string {
  const text = message.body.replace(/\s+/g, ' ').trim()
  return text.length <= 240 ? text : `${text.slice(0, 237)}…`
}

/** Rough token estimate. Good enough for budgeting; never used for billing. */
function estimateTokens(messages: ContextMessage[]): number {
  return Math.ceil(messages.reduce((total, m) => total + m.body.length, 0) / 4)
}

export class LocalDeterministicProvider implements AIProvider {
  readonly name = 'local-deterministic'

  async generate(request: GenerateRequest): Promise<AiResult<string>> {
    const text = request.messages.map((m) => `${m.authorName}: ${excerpt(m)}`).join('\n')
    return { value: text, usage: this.usage(request.messages, text.length) }
  }

  async classify<T extends string>(
    request: GenerateRequest & { labels: readonly T[] },
  ): Promise<AiResult<T>> {
    // Deterministic label selection from a content hash, so repeated calls agree.
    const digest = createHash('sha256')
      .update(request.messages.map((m) => m.id).join('|'))
      .digest()
    const first = request.labels[0]
    if (!first) throw new Error('classify requires at least one label')

    const index = digest.readUInt32BE(0) % request.labels.length
    return { value: request.labels[index] ?? first, usage: this.usage(request.messages, 1) }
  }

  async extractStructuredData<T>(request: ExtractRequest<T>): Promise<AiResult<T>> {
    const summary = this.summarise(request.messages)

    // Validated on the way out, exactly as a network provider's output would be. If this ever
    // fails, the bug is here rather than in the consumer — which is the point of validating.
    const parsed = summarySchema.parse(summary)

    return {
      value: parsed as unknown as T,
      usage: this.usage(request.messages, JSON.stringify(parsed).length),
    }
  }

  /**
   * Builds the summary.
   *
   * Every claim carries the id of the message it came from. A message matching no cue produces
   * no claim — which is how an inconsequential conversation correctly yields "not enough
   * evidence" rather than a paragraph of filler.
   */
  private summarise(messages: ContextMessage[]): Summary {
    const summary: Summary = {
      decisions: [],
      tasks: [],
      approvals: [],
      risks: [],
      questions: [],
      context: [],
    }

    for (const message of messages) {
      for (const cue of CUES) {
        if (!cue.patterns.some((pattern) => pattern.test(message.body))) continue

        const claim: Claim = {
          text: `${message.authorName}: ${excerpt(message)}`,
          sourceMessageIds: [message.id],
        }

        summary[cue.section].push(claim)
        // One section per message: the strongest cue wins, so a message does not appear five
        // times in five sections.
        break
      }
    }

    return summary
  }

  private usage(messages: ContextMessage[], outputChars: number): AiUsage {
    return {
      provider: this.name,
      model: 'local-deterministic-1',
      tier: 'cheap',
      inputTokens: estimateTokens(messages),
      outputTokens: Math.ceil(outputChars / 4),
      // Zero, but the row is still written — the ledger shape is proven before real money.
      costUsd: 0,
      latencyMs: 0,
    }
  }
}

export { EMPTY_SUMMARY }
