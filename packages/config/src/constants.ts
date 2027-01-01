/** Brand tokens, verbal system and product limits. Single source for all clients. */

/** Brand §22 — the palette. Willow Iris + Deep Ink + clean space; New Leaf as accent only. */
export const COLORS = {
  willowIris: '#6257FF',
  deepInk: '#111318',
  willowWhite: '#FAFAF8',
  cloud: '#F1F2F4',
  newLeaf: '#BDF564',
  signalBlue: '#48B8FF',
  alertCoral: '#FF665F',
} as const

/** Brand §24 — dark mode is sophisticated, not gaming-oriented. */
export const DARK = {
  background: '#0E1014',
  surface: '#181A20',
  textPrimary: '#F5F5F3',
  textSecondary: '#969AA4',
} as const

/**
 * Brand §23 — colour ratio. Willow must not become a giant purple interface;
 * the brand colour is strongest used with restraint.
 */
export const COLOR_RATIO = { neutral: 0.65, deepInk: 0.2, willowIris: 0.1, accents: 0.05 } as const

/** Brand §44 — friendly without becoming childish. */
export const RADIUS = { card: 16, button: 13, input: 12, bubble: 18 } as const

/** Brand §45 — simple, 2px stroke, geometric, slightly softened. No filled cartoon icons. */
export const ICON = { strokeWidth: 2, size: 24 } as const

export const TYPOGRAPHY = {
  family: 'Inter',
  fallback: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  weights: { light: 300, regular: 400, medium: 500, semibold: 600, bold: 700 },
} as const

export const BRAND = {
  name: 'Willow',
  tagline: 'The World, In Sync.',
  taglineId: 'Dari Indonesia, untuk dunia.',
  origin: 'Built in Indonesia. Made for everyone.',
} as const

/** §18 — MVP navigation stays simple. Discover/Create arrive only as the platform expands. */
export const MVP_TABS = ['chats', 'work', 'contacts', 'me'] as const
export type MvpTab = (typeof MVP_TABS)[number]

/** Brand §17 — the verbal system. Technology disappears behind plain language. */
export const FEATURE_NAMES = {
  summary: 'Catch Up',
  assistant: 'Ask Willow',
  actions: 'Actions',
  knowledge: 'Memory',
  discovery: 'Discover',
} as const

export const LIMITS = {
  groupMembersMax: 512,
  messageBodyMaxChars: 8_000,
  messagePageSize: 50,
  displayNameMaxChars: 64,
  bioMaxChars: 160,
  usernameMinChars: 3,
  usernameMaxChars: 32,
  contactSyncBatchMax: 2_000,
  attachmentMaxBytes: 100 * 1024 * 1024,
  voiceNoteMaxSeconds: 300,
} as const

/** §43 — routing tiers. A routing regression is a silent invoice, so the names are typed. */
export const AI_TIERS = ['cheap', 'medium', 'premium'] as const
export type AiTier = (typeof AI_TIERS)[number]
