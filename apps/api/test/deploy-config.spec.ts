import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { parse } from 'smol-toml'
import { ROUTES } from '../src/openapi/registry'

/**
 * `fly.toml` must be a deployable configuration, and it must stay one.
 *
 * It was not. The file began with `version: "1"` — a YAML line in a TOML file, and a colon where
 * TOML requires `=`. `fly deploy` could not parse it at all, so the API had no working deployment
 * path, and nothing caught it: no test, no CI step, and the drift gates all compare documents to
 * each other rather than to this file.
 *
 * Parsing is the first assertion. The rest are the invariants that were wrong or fragile in the
 * same file, each of which fails silently in production rather than loudly at deploy time.
 */

const root = resolve(__dirname, '..', '..', '..')
const raw = readFileSync(resolve(root, 'fly.toml'), 'utf8')

interface FlyConfig {
  app: string
  primary_region: string
  build: { dockerfile: string }
  env: Record<string, string>
  http_service: {
    internal_port: number
    force_https: boolean
    checks: { path: string; method: string }[]
  }
  services: { internal_port: number }[]
  deploy: { release_command?: string }
}

// Parsed in a hook rather than at module scope, so a malformed file fails as a readable test
// failure. Parsing at import time aborts collection and reports "no tests", which tells whoever
// broke it nothing about what is wrong.
let document: FlyConfig

beforeAll(() => {
  try {
    document = parse(raw) as unknown as FlyConfig
  } catch (error) {
    throw new Error(
      `fly.toml is not valid TOML, so \`fly deploy\` cannot run: ${(error as Error).message}`,
    )
  }
})

/** Every string in the parsed document, with the path that reached it, so a failure names it. */
function stringValuesOf(node: unknown, path = ''): [string, string][] {
  if (typeof node === 'string') return [[path || '(root)', node]]

  if (Array.isArray(node)) {
    return node.flatMap((item, index) => stringValuesOf(item, `${path}[${index}]`))
  }

  if (node !== null && typeof node === 'object') {
    return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
      stringValuesOf(value, path ? `${path}.${key}` : key),
    )
  }

  return []
}

describe('the Fly deployment configuration', () => {
  it('is valid TOML', () => {
    // `parse` throws on the old file, which is the whole point of running it here. The hook above
    // already failed the file if this does; the assertion is the readable statement of why.
    expect(() => parse(raw)).not.toThrow()
    expect(document).toBeDefined()
  })

  it('builds from the API Dockerfile that exists', () => {
    expect(document.build.dockerfile).toBe('apps/api/Dockerfile')
    expect(() => readFileSync(resolve(root, document.build.dockerfile), 'utf8')).not.toThrow()
  })

  it('runs as production, not as whatever the last shell exported', () => {
    expect(document.env.NODE_ENV).toBe('production')
  })

  it('keeps credentials out of a committed file', () => {
    // The database connection string carries the database password, and this file is in git. It
    // used to hold a DATABASE_URL placeholder and the deploy guide told you to paste the real one
    // in — which commits a production credential.
    expect(Object.keys(document.env)).not.toContain('DATABASE_URL')
    expect(Object.keys(document.env)).not.toContain('REDIS_URL')

    const secretish = /SECRET|TOKEN|PASSWORD|_KEY|APIKEY/i
    for (const [key, value] of Object.entries(document.env)) {
      expect(secretish.test(key), `${key} looks like a secret and belongs in fly secrets`).toBe(false)
      void value
    }

    // Every configured *value*, rather than the raw text: a commented example of a connection
    // string is documentation and belongs in the file, and a regex over the raw text cannot tell
    // the two apart.
    const credentialInValue = /:\/\/[^/\s:]+:[^/\s@]+@/
    for (const [path, value] of stringValuesOf(document)) {
      expect(credentialInValue.test(value), `${path} carries credentials`).toBe(false)
    }
  })

  it('binds the published port to the port the process listens on', () => {
    // Two places name the port. If they disagree, the health check probes a closed socket and the
    // release is rolled back for a reason that looks like a crash.
    expect(document.http_service.internal_port).toBe(Number(document.env.API_PORT))
    expect(document.services[0]?.internal_port).toBe(Number(document.env.WS_PORT))
  })

  it('health-checks a route the API actually serves', () => {
    const check = document.http_service.checks[0]

    expect(check).toBeDefined()
    expect(check!.method).toBe('GET')

    // Cross-checked against the route registry rather than against a second copy of the string.
    const documented = ROUTES.map((route) => `/v1${route.path}`)
    expect(documented).toContain(check!.path)
  })

  it('runs migrations before traffic shifts', () => {
    // Deploying code against an un-migrated schema is the failure this command exists to prevent.
    expect(document.deploy.release_command).toBeTruthy()
    expect(document.deploy.release_command).toContain('migrate deploy')
  })

  it('publishes the API at the hostname it advertises to clients', () => {
    // API_PUBLIC_URL is what a client is told to call. A stale one after a rename produces a
    // working API that nothing can reach.
    expect(document.env.API_PUBLIC_URL).toBe(`https://${document.app}.fly.dev`)
  })

  it('encrypts traffic', () => {
    expect(document.http_service.force_https).toBe(true)
  })

  it('declares no volume, because the API keeps no local state', () => {
    // `[mounts]` was declared but unused. Fly provisions the volume on first deploy and fails the
    // release when it cannot — for a component that never writes to it.
    expect(raw).not.toMatch(/^\s*\[\[?mounts\]?\]/m)
  })
})

/**
 * Both images build from the repository root — each is a pnpm workspace build and needs the root
 * lockfile — so one `.dockerignore` governs both, and a pattern written for one image applies to
 * the other.
 *
 * That is how the web app came to have no buildable image. `apps/web` sat in `.dockerignore` under
 * the heading "Apps not needed by the API image": true of the API image, false of the web image
 * built from the same context. The failure does not name a Dockerfile or a cause — BuildKit reports
 * it as a context checksum:
 *
 *   COPY apps/web apps/web
 *   ERROR: failed to compute cache key: ... "/apps/web": not found
 *
 * This models the rules that can exclude a `COPY` source: an exact path, a directory prefix, an
 * unanchored basename, a leading-star suffix, and negations. It is a guard and not a substitute for
 * building the image — the `docker-build` CI job builds and runs both, and that job is what found
 * this.
 */
const ignoreLines = readFileSync(resolve(root, '.dockerignore'), 'utf8')
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line.length > 0 && !line.startsWith('#'))

const ignorePatterns = ignoreLines.filter((line) => !line.startsWith('!'))
const reIncluded = ignoreLines.filter((line) => line.startsWith('!')).map((line) => line.slice(1))

function matchesPattern(path: string, pattern: string): boolean {
  if (pattern === path) return true
  if (path.startsWith(`${pattern}/`)) return true

  const segments = path.split('/')
  if (!pattern.includes('/') && segments.includes(pattern)) return true

  if (pattern.startsWith('*') && !pattern.slice(1).includes('/')) {
    const suffix = pattern.slice(1)
    return segments.some((segment) => segment.endsWith(suffix))
  }

  return false
}

function excludedBy(path: string): string | undefined {
  if (reIncluded.some((pattern) => matchesPattern(path, pattern))) return undefined
  return ignorePatterns.find((pattern) => matchesPattern(path, pattern))
}

/** The paths a Dockerfile copies out of the context; `--from=<stage>` reads a stage, not the context. */
function copiedSources(dockerfile: string): string[] {
  return readFileSync(resolve(root, dockerfile), 'utf8')
    .split('\n')
    .filter((line) => /^\s*COPY\s/.test(line) && !line.includes('--from='))
    .flatMap((line) => line.trim().split(/\s+/).slice(1, -1))
}

describe.each(['apps/api/Dockerfile', 'apps/web/Dockerfile'])('%s build context', (dockerfile) => {
  it('copies only paths the build context actually contains', () => {
    const sources = copiedSources(dockerfile)

    // Without this the test passes vacuously the moment the parsing above stops matching.
    expect(sources.length).toBeGreaterThan(0)

    for (const source of sources) {
      expect(excludedBy(source), `${source} is excluded by .dockerignore`).toBeUndefined()
      expect(existsSync(resolve(root, source)), `${source} does not exist`).toBe(true)
    }
  })

  it('copies its own sources, because the context is the repository root', () => {
    // The specific shape of the defect: whichever app this Dockerfile builds must be copyable.
    const app = dockerfile.replace('/Dockerfile', '')

    expect(copiedSources(dockerfile)).toContain(app)
    expect(excludedBy(app)).toBeUndefined()
  })
})
