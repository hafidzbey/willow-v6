import { describe, expect, it } from 'vitest'
import { DEFAULT_LOCALE, en, format, id, isLocale, messages, resolveLocale } from '../src/i18n'

/** Walks a nested catalogue and returns every leaf path, e.g. "auth.phoneTitle". */
function leafPaths(value: unknown, prefix = ''): string[] {
  if (typeof value === 'string') return [prefix]
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, child]) =>
    leafPaths(child, prefix ? `${prefix}.${key}` : key),
  )
}

describe('locale catalogues', () => {
  it('has identical key structure in English and Indonesian', () => {
    // A missing translation must be a build failure, not an English string appearing on an
    // Indonesian screen.
    expect(leafPaths(id).sort()).toEqual(leafPaths(en).sort())
  })

  it('actually translates — the two catalogues are not the same strings', () => {
    expect(id.ai.askWillow).toBe('Tanya Willow')
    expect(en.ai.askWillow).toBe('Ask Willow')
    expect(id.work.title).not.toBe(en.work.title)
  })

  it('leaves no empty strings', () => {
    for (const catalogue of [en, id]) {
      const values = leafPaths(catalogue).map((path) =>
        path.split('.').reduce<unknown>((acc, key) => (acc as Record<string, unknown>)[key], catalogue),
      )
      expect(values.every((value) => typeof value === 'string' && value.trim().length > 0)).toBe(true)
    }
  })
})

describe('resolveLocale', () => {
  it('reads the primary tag from an Accept-Language header', () => {
    expect(resolveLocale('id-ID,id;q=0.9,en;q=0.8')).toBe('id')
    expect(resolveLocale('en-GB,en;q=0.9')).toBe('en')
  })

  it('falls back to English for unsupported or absent locales', () => {
    expect(resolveLocale('fr-FR')).toBe(DEFAULT_LOCALE)
    expect(resolveLocale(null)).toBe(DEFAULT_LOCALE)
    expect(resolveLocale(undefined)).toBe(DEFAULT_LOCALE)
    expect(resolveLocale('')).toBe(DEFAULT_LOCALE)
  })

  it('is case-insensitive', () => {
    expect(resolveLocale('ID')).toBe('id')
  })
})

describe('isLocale', () => {
  it('recognises supported locales only', () => {
    expect(isLocale('en')).toBe(true)
    expect(isLocale('id')).toBe(true)
    expect(isLocale('fr')).toBe(false)
  })
})

describe('messages', () => {
  it('returns the requested catalogue', () => {
    expect(messages('id').common.send).toBe('Kirim')
    expect(messages('en').common.send).toBe('Send')
  })
})

describe('format', () => {
  it('substitutes named placeholders', () => {
    expect(format(en.auth.codeSubtitle, { phone: '+62···7890' })).toBe('Sent to +62···7890')
    expect(format(id.auth.invalidCode, { attempts: 3 })).toBe('Kode tidak cocok. Sisa 3 percobaan.')
  })

  it('leaves unknown placeholders intact rather than rendering undefined', () => {
    // "Sent to undefined" is the kind of thing that reaches production; "{phone}" gets noticed.
    expect(format('Sent to {phone}')).toBe('Sent to {phone}')
  })

  it('substitutes every occurrence', () => {
    expect(format('{a} and {a}', { a: 'x' })).toBe('x and x')
  })
})
