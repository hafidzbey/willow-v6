import { z } from 'zod'

/**
 * Environment validation (§69: "environment validation").
 *
 * The process refuses to start with a malformed environment rather than failing at the first
 * request that happens to need a missing key. Every consumer imports the parsed object, so
 * there is exactly one place in the codebase that reads `process.env`.
 */

const durationString = z
  .string()
  .regex(/^\d+[smhd]$/, 'must look like 15m, 24h or 30d')

const baseSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),

  API_PORT: z.coerce.number().int().positive().default(4000),
  WS_PORT: z.coerce.number().int().positive().default(4001),
  API_PUBLIC_URL: z.string().url(),
  WEB_PUBLIC_URL: z.string().url(),
  /**
   * Number of trusted reverse-proxy hops in front of Express (`trust proxy`, DEC-011 / #57).
   * `0` disables proxy trust (direct connections); `1` trusts the single platform proxy hop
   * (e.g. Fly.io / NGINX) so `req.ip` reflects the real client address without allowing spoofed
   * `X-Forwarded-For` entries.
   */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(1),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_ACCESS_TTL: durationString.default('15m'),
  JWT_REFRESH_TTL: durationString.default('30d'),

  // ── ADR-0005 ──────────────────────────────────────────────────────────
  // Two independent keys. The lookup key produces the matching digest; the encryption key
  // protects the number itself. They are separate so that rotating one never forces the other,
  // and so that a compromise of the search index does not yield plaintext.
  //
  // Requirement 2: a distinct key per environment. Requirement 3: supplied by the secrets
  // manager, never read from a file inside the repository — asserted at boot.
  CONTACT_LOOKUP_KEY: z
    .string()
    .min(32, 'CONTACT_LOOKUP_KEY must be at least 32 characters'),
  CONTACT_LOOKUP_KEY_VERSION: z.coerce.number().int().positive().default(1),

  // 32 bytes, base64-encoded, for AES-256-GCM.
  PHONE_ENCRYPTION_KEY: z
    .string()
    .min(44, 'PHONE_ENCRYPTION_KEY must be a base64-encoded 32-byte key'),
  PHONE_ENCRYPTION_KEY_VERSION: z.coerce.number().int().positive().default(1),

  // Consent policy text version. Changing it invalidates prior consent and re-prompts (§6.3).
  CONSENT_POLICY_VERSION: z.string().min(1).default('2026-08-28.1'),

  OTP_PROVIDER: z.enum(['console', 'twilio']).default('console'),
  OTP_CODE_LENGTH: z.coerce.number().int().min(4).max(8).default(6),
  OTP_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  OTP_TWILIO_ACCOUNT_SID: z.string().optional(),
  OTP_TWILIO_AUTH_TOKEN: z.string().optional(),
  OTP_TWILIO_FROM: z.string().optional(),

  AI_PROVIDER: z.enum(['anthropic', 'openai', 'gemini', 'local']).default('anthropic'),
  ANTHROPIC_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  AI_MODEL_CHEAP: z.string().default('claude-haiku-4-5-20251001'),
  AI_MODEL_MEDIUM: z.string().default('claude-sonnet-5'),
  AI_MODEL_PREMIUM: z.string().default('claude-opus-5'),
  AI_EMBEDDING_MODEL: z.string().default('text-embedding-3-small'),
  AI_EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(1536),
  AI_DAILY_BUDGET_USD: z.coerce.number().nonnegative().default(25),

  S3_ENDPOINT: z.string().url(),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),

  LIVEKIT_URL: z.string().optional(),
  LIVEKIT_API_KEY: z.string().optional(),
  LIVEKIT_API_SECRET: z.string().optional(),

  FCM_PROJECT_ID: z.string().optional(),
  FCM_CLIENT_EMAIL: z.string().optional(),
  FCM_PRIVATE_KEY: z.string().optional(),
  APNS_KEY_ID: z.string().optional(),
  APNS_TEAM_ID: z.string().optional(),
  APNS_PRIVATE_KEY: z.string().optional(),
  APNS_BUNDLE_ID: z.string().default('com.willow.app'),

  RATE_LIMIT_OTP_PER_HOUR: z.coerce.number().int().positive().default(5),
  RATE_LIMIT_MESSAGES_PER_MINUTE: z.coerce.number().int().positive().default(120),
  RATE_LIMIT_AI_PER_HOUR: z.coerce.number().int().positive().default(60),
  /**
   * Contact-matching uploads per account per hour (ADR-0005). Each request may carry 2,000
   * digests, so the ceiling on probing is this number times 2,000 — which is why it is small.
   */
  RATE_LIMIT_DISCOVERY_PER_HOUR: z.coerce.number().int().positive().default(30),
  /**
   * Contact-matching uploads per *device* per hour (ADR-0005 names account, device and IP).
   *
   * The account budget bounds one account. It does not bound an installation: signing in again
   * mints a new account, and one client can carry several. This dimension bounds the installation
   * itself, across every account that uses it, at the same 30 as one account — one device is used
   * by one person in the ordinary case, so it earns no more than one account.
   *
   * A device id is a client-installation id, so a re-install escapes it the way a proxy escapes
   * the IP dimension. Dimensions are additive for exactly that reason: escaping one still leaves
   * the others metered.
   */
  RATE_LIMIT_DISCOVERY_PER_DEVICE_PER_HOUR: z.coerce.number().int().positive().default(30),
  /**
   * Contact-matching uploads per client IP per hour (ADR-0005, DEC-011 / #57).
   *
   * The third dimension alongside account and device. Higher than per-account/per-device so
   * legitimate users behind a shared NAT or office egress are not throttled, while still
   * bounding multi-account and reinstall probing from one address.
   */
  RATE_LIMIT_DISCOVERY_PER_IP_PER_HOUR: z.coerce.number().int().positive().default(60),

  /**
   * How long a filed report and the evidence disclosed with it are kept (ADR-0013).
   *
   * Policy, not client input: a reporter who could set this could keep evidence indefinitely, or
   * destroy it before moderation ever saw it.
   */
  REPORT_RETENTION_DAYS: z.coerce.number().int().positive().default(90),

  // ── Observability (§51) ────────────────────────────────────────────
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().url().optional(),
  OTEL_SERVICE_NAME: z.string().default('willow-api'),
  OTEL_SERVICE_VERSION: z.string().default('0.1.0'),
  OTEL_LOG_LEVEL: z.coerce.number().int().min(0).max(5).default(2),
  ADMIN_SECRET: z.string().min(16, 'ADMIN_SECRET must be at least 16 characters for security').optional(),
})

/**
 * Cross-field rules that a flat schema cannot express: a provider is only "configured" if the
 * credential it needs is actually present. Catching this at boot beats a 500 on first use.
 */
const envSchema = baseSchema
  .superRefine((env, ctx) => {
    if (env.OTP_PROVIDER === 'twilio') {
      for (const key of [
        'OTP_TWILIO_ACCOUNT_SID',
        'OTP_TWILIO_AUTH_TOKEN',
        'OTP_TWILIO_FROM',
      ] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} is required when OTP_PROVIDER=twilio`,
          })
        }
      }
    }

    if (env.NODE_ENV === 'production' && env.OTP_PROVIDER === 'console') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['OTP_PROVIDER'],
        message: 'OTP_PROVIDER=console prints codes to the log and must not run in production',
      })
    }

    // ADR-0005 requirement 2: environments must not share a key. A key that still carries a
    // development placeholder in production is the failure this catches.
    if (env.NODE_ENV === 'production') {
      for (const key of ['CONTACT_LOOKUP_KEY', 'PHONE_ENCRYPTION_KEY'] as const) {
        if (/dev|test|local|example|changeme|replace/i.test(env[key])) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} looks like a development placeholder and must not run in production`,
          })
        }
      }

      if (env.CONTACT_LOOKUP_KEY === env.PHONE_ENCRYPTION_KEY) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['PHONE_ENCRYPTION_KEY'],
          message:
            'PHONE_ENCRYPTION_KEY must differ from CONTACT_LOOKUP_KEY — one key per purpose (ADR-0005)',
        })
      }
    }

    const providerKey = {
      anthropic: 'ANTHROPIC_API_KEY',
      openai: 'OPENAI_API_KEY',
      gemini: 'GEMINI_API_KEY',
      local: null,
    } as const
    const required = providerKey[env.AI_PROVIDER]
    if (required && !env[required] && env.NODE_ENV === 'production') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [required],
        message: `${required} is required when AI_PROVIDER=${env.AI_PROVIDER}`,
      })
    }
  })

export type Env = z.infer<typeof baseSchema>

/**
 * Parses and validates the environment. Throws with every problem listed at once, because
 * fixing configuration one error per restart is miserable.
 */
export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source)

  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  • ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n')

    throw new Error(
      `Invalid environment configuration:\n${problems}\n\n` +
        'See .env.example for the full template.',
    )
  }

  return result.data
}

let cached: Env | undefined

/** The validated environment. Parsed once, on first access. */
export function env(): Env {
  cached ??= parseEnv()
  return cached
}

/** Test helper — clears the memoised environment between cases. */
export function resetEnvCache(): void {
  cached = undefined
}
