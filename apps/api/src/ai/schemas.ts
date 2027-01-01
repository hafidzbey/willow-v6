import { z } from 'zod'

/**
 * Versioned AI output schemas (§9.5, ADR-0006).
 *
 * A model's output is untrusted input. It is validated against these before a single field is
 * read, and the version is stored on the artifact so an old artifact stays interpretable after
 * the schema moves on.
 */

export const SUMMARY_SCHEMA_ID = 'willow.summary'
export const SUMMARY_SCHEMA_VERSION = '1.0'

/** A claim must name the messages it came from. A claim with no sources is not a claim. */
export const claimSchema = z.object({
  text: z.string().min(1).max(600),
  sourceMessageIds: z.array(z.string().uuid()).min(1),
})

export const summarySchema = z.object({
  /** Sections mirror §6.4 P0 exactly. */
  decisions: z.array(claimSchema),
  tasks: z.array(claimSchema),
  approvals: z.array(claimSchema),
  risks: z.array(claimSchema),
  questions: z.array(claimSchema),
  context: z.array(claimSchema),
})

export type Claim = z.infer<typeof claimSchema>
export type Summary = z.infer<typeof summarySchema>

export const EMPTY_SUMMARY: Summary = {
  decisions: [],
  tasks: [],
  approvals: [],
  risks: [],
  questions: [],
  context: [],
}

export function summaryIsEmpty(summary: Summary): boolean {
  return Object.values(summary).every((section) => section.length === 0)
}

/** Every claim across every section, for citation persistence. */
export function claimsOf(summary: Summary): { path: string; claim: Claim }[] {
  return Object.entries(summary).flatMap(([section, claims]) =>
    (claims as Claim[]).map((claim, index) => ({ path: `${section}.${index}`, claim })),
  )
}
