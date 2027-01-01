import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { PrismaClient } from '@willow/database'

/**
 * Issue #60 — serialize concurrent Vitest runs that share the same `TEST_DATABASE_URL`.
 *
 * `fileParallelism: false` keeps files serial inside one Vitest process, but two worktrees (or two
 * terminals) pointed at the same test database still truncate tables out from under each other and
 * surface deadlocks / foreign-key errors that read like product regressions.
 *
 * Taking a Postgres session-level advisory lock on a dedicated single-connection client (`connection_limit=1`)
 * serializes concurrent runs cleanly: the second run logs that it is waiting and proceeds as soon
 * as the first finishes (or exits abnormally, since Postgres drops session locks on disconnect).
 */

const LOCK_CLASS_ID = 199911
const LOCK_OBJ_ID = 60

function readTestDatabaseUrl(): string | undefined {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL
  try {
    const raw = readFileSync(resolve(__dirname, '..', '.env'), 'utf8')
    for (const line of raw.split('\n')) {
      const trimmed = line.trim()
      if (trimmed.length === 0 || trimmed.startsWith('#')) continue
      const eq = trimmed.indexOf('=')
      if (eq === -1) continue
      const key = trimmed.slice(0, eq).trim()
      const value = trimmed.slice(eq + 1).trim()
      if (key === 'TEST_DATABASE_URL' && value.length > 0) return value
    }
  } catch {
    // Pure unit runs without a `.env` file do not need a DB lock.
  }
  return undefined
}

function withSingleConnection(urlString: string): { url: string; dbName: string } {
  const parsed = new URL(urlString)
  parsed.searchParams.set('connection_limit', '1')
  const dbName = parsed.pathname.replace(/^\//, '') || '(unknown)'
  return { url: parsed.toString(), dbName }
}

export default async function globalSetup(): Promise<() => Promise<void>> {
  const testUrl = readTestDatabaseUrl()
  if (!testUrl) return async () => {}

  const { url, dbName } = withSingleConnection(testUrl)
  const lockClient = new PrismaClient({ datasources: { db: { url } } })

  try {
    await lockClient.$connect()
    const [attempt] = await lockClient.$queryRaw<Array<{ locked: boolean }>>`
      SELECT pg_try_advisory_lock(${LOCK_CLASS_ID}::int, ${LOCK_OBJ_ID}::int) AS locked
    `
    if (!attempt?.locked) {
      process.stderr.write(
        `[test-db] Waiting for advisory lock on "${dbName}" — another Vitest run is using this test database (#60).\n`,
      )
      await lockClient.$queryRaw`
        SELECT pg_advisory_lock(${LOCK_CLASS_ID}::int, ${LOCK_OBJ_ID}::int)
      `
    }
  } catch {
    // If Postgres is unavailable (e.g. a targeted unit test run), do not block startup here;
    // integration tests that actually need Postgres will surface the connection error directly.
    await lockClient.$disconnect().catch(() => undefined)
    return async () => {}
  }

  return async () => {
    try {
      await lockClient.$queryRaw`
        SELECT pg_advisory_unlock(${LOCK_CLASS_ID}::int, ${LOCK_OBJ_ID}::int)
      `
    } catch {
      // Closing the connection releases session-scoped advisory locks regardless.
    } finally {
      await lockClient.$disconnect().catch(() => undefined)
    }
  }
}
