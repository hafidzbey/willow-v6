import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * Loads `.env` for integration tests.
 *
 * Written by hand rather than pulled in as a dependency: the parsing needed here is trivial,
 * and the API process itself loads its environment from the shell, so a dotenv dependency
 * would exist only for tests.
 */
function loadEnvFile(): void {
  try {
    const raw = readFileSync(resolve(__dirname, '..', '.env'), 'utf8')
    for (const line of raw.split('\n')) {
      const trimmed = line.trim()
      if (trimmed.length === 0 || trimmed.startsWith('#')) continue
      const eq = trimmed.indexOf('=')
      if (eq === -1) continue
      const key = trimmed.slice(0, eq).trim()
      const value = trimmed.slice(eq + 1).trim()
      if (process.env[key] === undefined) process.env[key] = value
    }
  } catch {
    // Unit tests do not need it; the guard below fails loudly if a database is involved.
  }
}

loadEnvFile()

/**
 * Redirects integration tests to their own database.
 *
 * Integration tests truncate tables. Pointing them at the development database deletes the pilot
 * seed data on every run — which is exactly what happened once, before this redirect existed.
 *
 * Failing loudly is deliberate. Silently falling back to `DATABASE_URL` is the mistake this
 * guards against, so an unset `TEST_DATABASE_URL` stops the suite rather than quietly
 * destroying development data.
 */
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
} else if (process.env.DATABASE_URL) {
  throw new Error(
    'TEST_DATABASE_URL is not set. Integration tests truncate tables and must not run against ' +
      'the development database. Run: createdb willow_test && pnpm db:migrate:test  (see .env.example)',
  )
}
