import {
  parsePhoneNumberFromString,
  validatePhoneNumberLength,
  type CountryCode,
} from 'libphonenumber-js'

/**
 * Phone normalisation (§6.1 P0, founder amendment 2026-08-28).
 *
 * Indonesian users type `0812…`, not `+62812…`. The interface must accept what people actually
 * write while the database keeps one canonical identity per person.
 *
 * The pipeline, in order:
 *
 *   1. accept the user's input
 *   2. strip permitted visual separators
 *   3. parse against the selected country
 *   4. validate as a possible and valid number
 *   5. convert to canonical E.164
 *   6. only then compute the HMAC digest      (caller: PhoneService)
 *   7. encryption also stores the canonical value (caller: PhoneService)
 *
 * Steps 3 and 4 use libphonenumber. Hand-written regular expressions are not used to decide
 * validity — numbering plans change, and a regex that was right last year silently rejects a
 * new operator prefix. The only regular expressions here strip separators and reject
 * disallowed characters.
 *
 * The backend is the source of truth. Any normalisation a client performs is for display.
 */

export const DEFAULT_COUNTRY: CountryCode = 'ID'

/** Separators a person may reasonably type. Everything else is rejected. */
const ALLOWED_SEPARATORS = /[\s\-().]/g

/** After separators are removed, only an optional leading + and digits may remain. */
const DIGITS_ONLY = /^\+?\d+$/

export type PhoneErrorCode =
  | 'EMPTY'
  | 'DISALLOWED_CHARACTERS'
  | 'TOO_SHORT'
  | 'TOO_LONG'
  | 'WRONG_COUNTRY_PREFIX'
  | 'TRUNK_PREFIX_AFTER_COUNTRY_CODE'
  | 'INVALID'

export interface NormalisedPhone {
  /** Canonical identity. This, and only this, is hashed and encrypted. */
  e164: string
  country: CountryCode | undefined
  /** For display: 0812-3456-7890 in Indonesia. */
  national: string
}

export interface PhoneError {
  code: PhoneErrorCode
  /** Indonesian, because the first cohorts are Indonesian teams. */
  message: string
}

export type PhoneResult =
  | { ok: true; value: NormalisedPhone }
  | { ok: false; error: PhoneError }

const MESSAGES: Record<PhoneErrorCode, string> = {
  EMPTY: 'Nomor telepon belum diisi.',
  DISALLOWED_CHARACTERS:
    'Nomor hanya boleh berisi angka, spasi, tanda hubung, titik, dan tanda kurung.',
  TOO_SHORT: 'Nomor terlalu pendek. Periksa lagi digitnya.',
  TOO_LONG: 'Nomor terlalu panjang. Periksa lagi digitnya.',
  WRONG_COUNTRY_PREFIX: 'Awalan nomor tidak sesuai dengan negara yang dipilih.',
  TRUNK_PREFIX_AFTER_COUNTRY_CODE:
    'Hapus angka 0 setelah kode negara. Tulis 62812…, bukan 620812…',
  INVALID: 'Nomor itu sepertinya keliru. Periksa kode negara lalu coba lagi.',
}

function fail(code: PhoneErrorCode): PhoneResult {
  return { ok: false, error: { code, message: MESSAGES[code] } }
}

/**
 * `620812…` is a common and confusing mistake: the country code followed by the national trunk
 * prefix.
 *
 * This guard is not cosmetic. libphonenumber parses `6208123456789` to `+628123456789` — it
 * absorbs the stray `0` and returns a number one digit short of what the user meant. The input
 * is accepted, no error is raised, and the account is created against somebody else's number.
 * Catching it here turns a silent wrong answer into a clear instruction.
 */
function hasTrunkPrefixAfterCountryCode(digits: string, country: CountryCode): boolean {
  if (country !== 'ID') return false
  const bare = digits.startsWith('+') ? digits.slice(1) : digits
  return bare.startsWith('620')
}

/**
 * Normalises user input to canonical E.164.
 *
 * Accepts, for Indonesia: `0812 3456 7890`, `0812-3456-7890`, `81234567890`,
 * `6281234567890`, `+6281234567890` — all of which resolve to `+6281234567890`.
 */
export function normalisePhone(input: string, country: CountryCode = DEFAULT_COUNTRY): PhoneResult {
  // 1. accept input
  const trimmed = input.trim()
  if (trimmed.length === 0) return fail('EMPTY')

  // 2. strip permitted separators
  const stripped = trimmed.replace(ALLOWED_SEPARATORS, '')
  if (!DIGITS_ONLY.test(stripped)) return fail('DISALLOWED_CHARACTERS')

  if (hasTrunkPrefixAfterCountryCode(stripped, country)) {
    return fail('TRUNK_PREFIX_AFTER_COUNTRY_CODE')
  }

  // 3a. length first. `parsePhoneNumberFromString` returns null for an over-long number, which
  // would otherwise collapse a specific "too long" complaint into a generic rejection.
  const lengthProblem = validatePhoneNumberLength(stripped, country)

  if (lengthProblem === 'TOO_SHORT') return fail('TOO_SHORT')
  if (lengthProblem === 'TOO_LONG') return fail('TOO_LONG')
  if (lengthProblem === 'INVALID_LENGTH') return fail('INVALID')
  if (lengthProblem === 'NOT_A_NUMBER') return fail('INVALID')

  // A bare national number without a trunk prefix — `81234567890` — is what a user types when
  // the country selector already shows +62. libphonenumber treats a leading 8 as national for
  // Indonesia, so it parses correctly against the selected region without help.
  //
  // 3b. parse against the selected country
  const parsed = parsePhoneNumberFromString(stripped, country)

  if (!parsed) return fail('INVALID')

  // 4. validate
  if (parsed.country !== undefined && parsed.country !== country) {
    return fail('WRONG_COUNTRY_PREFIX')
  }

  if (!parsed.isPossible() || !parsed.isValid()) return fail('INVALID')

  // 5. canonical E.164
  return {
    ok: true,
    value: {
      e164: parsed.number,
      country: parsed.country,
      national: parsed.formatNational(),
    },
  }
}

/**
 * Masks a number for display in logs and error messages: +6281234567890 → +62·······7890.
 * Phone numbers are Restricted data and do not belong in logs in full (§13.3).
 */
export function maskPhone(e164: string): string {
  if (e164.length <= 7) return '·'.repeat(e164.length)
  return `${e164.slice(0, 3)}${'·'.repeat(e164.length - 7)}${e164.slice(-4)}`
}
