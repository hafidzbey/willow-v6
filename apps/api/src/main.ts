/**
 * @format
 *
 * The OpenTelemetry SDK *must* be loaded before the Nest module graph. It wraps express, http,
 * and NestJS core with instrumentation so that every span is captured from the start.
 *
 * The import order is deliberate — ES modules evaluate top-to-bottom, so `./tracing` runs its
 * side-effect export before `reflect-metadata` or `@nestjs/core` touch anything.
 */
import './tracing'
import 'reflect-metadata'
import { Logger } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import type { Express } from 'express'
import { env, parseEnv } from '@willow/config'
import { AppModule } from './app.module'
import { CorrelationIdMiddleware } from './common/correlation-id.middleware'
import { RedactingLogger } from './common/redacting-logger'
import { UuidPathPipe } from './common/uuid-path.pipe'

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap')

  // Validate the environment before Nest builds the module graph, so a misconfigured deploy
  // fails immediately with a readable list of problems instead of at the first request.
  parseEnv()
  const config = env()

  // Installed as *the* logger, not wrapped around individual call sites: §13.3 redaction has to
  // apply to every line, including the ones Nest and its libraries write.
  const app = await NestFactory.create(AppModule, {
    logger: RedactingLogger.forEnvironment(config.NODE_ENV),
  })

  // Configure Express `trust proxy` to the exact hop count of the ingress proxy (DEC-011 / #57).
  // `0` disables proxy trust; `>= 1` trusts that many hops so `req.ip` reflects the caller
  // rather than the proxy while still ignoring attacker-prepended `X-Forwarded-For` values.
  ;(app.getHttpAdapter().getInstance() as Express).set('trust proxy', config.TRUST_PROXY_HOPS)

  app.setGlobalPrefix('v1')
  // Correlation ID: every request gets one, visible in logs and response headers.
  app.use(CorrelationIdMiddleware)
  // Validation is per-route via ZodValidationPipe (§69 schema validation). Nest's global
  // ValidationPipe is deliberately not installed — it needs class-validator, and running two
  // validation systems means two places for a rule to be defined and only one to be updated.
  //
  // The one global pipe checks the shape of a path parameter, because the contract already declares
  // every one of them a uuid and Prisma throws a 500 on anything else (`UuidPathPipe`). It passes
  // bodies and query strings through untouched.
  app.useGlobalPipes(new UuidPathPipe())
  app.enableCors({
    origin: [config.WEB_PUBLIC_URL],
    credentials: true,
  })
  app.enableShutdownHooks()

  await app.listen(config.API_PORT)
  logger.log(`Willow API listening on port ${config.API_PORT} (${config.NODE_ENV})`)
}

bootstrap().catch((error: unknown) => {
  // eslint-disable-next-line no-console -- the logger may not exist yet at this point
  console.error('Failed to start Willow API:', error)
  process.exit(1)
})
