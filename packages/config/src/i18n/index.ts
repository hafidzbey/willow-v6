import { en, type Messages } from './en'
import { id } from './id'

export const LOCALES = ['en', 'id'] as const
export type Locale = (typeof LOCALES)[number]

export const DEFAULT_LOCALE: Locale = 'en'

const catalogues: Record<Locale, Messages> = { en, id }

export function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value)
}

/**
 * Resolves a locale from an Accept-Language header or a stored user preference,
 * falling back to English rather than throwing (§56).
 */
export function resolveLocale(preferred: string | null | undefined): Locale {
  if (!preferred) return DEFAULT_LOCALE
  const primary = preferred.split(',')[0]?.split('-')[0]?.toLowerCase()
  return primary && isLocale(primary) ? primary : DEFAULT_LOCALE
}

export function messages(locale: Locale): Messages {
  return catalogues[locale]
}

/**
 * Substitutes `{name}` placeholders. Unknown placeholders are left intact so a missing
 * value shows up in review instead of silently rendering "undefined" to a user.
 */
export function format(template: string, values: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  )
}

export { en, id }
export type { Messages }
