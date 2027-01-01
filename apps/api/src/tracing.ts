/**
 * OpenTelemetry bootstrap (§51 observability).
 *
 * This file is imported *before* the module graph is built — it registers the SDK globally so
 * that instrumentation wrapping (express, http, NestJS core) is in place before any controller
 * or service is instantiated.
 *
 * Imported at the very top of `main.ts`.
 */

import { diag, type DiagLogLevel } from '@opentelemetry/api'
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { registerInstrumentations } from '@opentelemetry/instrumentation'
import { NestInstrumentation } from '@opentelemetry/instrumentation-nestjs-core'
import { Resource } from '@opentelemetry/resources'
import { BasicTracerProvider, BatchSpanProcessor } from '@opentelemetry/sdk-trace-base'
import {
  ATTR_SERVICE_NAME,
  ATTR_SERVICE_VERSION,
  ATTR_DEPLOYMENT_ENVIRONMENT_NAME,
} from '@opentelemetry/semantic-conventions'

function loadTracer(): void {
  const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT
  const serviceName = process.env.OTEL_SERVICE_NAME ?? 'willow-api'

  // When no exporter is configured, the telemetry SDK is a noop — no spans leak out.
  if (!endpoint) {
    diag.setLogger(
      { verbose: () => {}, debug: () => {}, info: () => {}, warn: () => {}, error: () => {} },
      (Number(process.env.OTEL_LOG_LEVEL) ?? 1) as DiagLogLevel,
    )
    diag.info('OpenTelemetry exporter not configured — traces are disabled')
    return
  }

  diag.setLogger(
    {
      verbose: (msg) => console.debug(`[OTEL] ${msg}`),
      debug: (msg) => console.debug(`[OTEL] ${msg}`),
      info: (msg) => console.info(`[OTEL] ${msg}`),
      warn: (msg) => console.warn(`[OTEL] ${msg}`),
      error: (msg) => console.error(`[OTEL] ${msg}`),
    },
    (Number(process.env.OTEL_LOG_LEVEL) ?? 3) as DiagLogLevel,
  )

  const resource = new Resource({
    [ATTR_SERVICE_NAME]: serviceName,
    [ATTR_SERVICE_VERSION]: process.env.OTEL_SERVICE_VERSION ?? '0.1.0',
    [ATTR_DEPLOYMENT_ENVIRONMENT_NAME]: process.env.NODE_ENV ?? 'development',
  })

  const provider = new BasicTracerProvider({ resource })
  const exporter = new OTLPTraceExporter({ url: endpoint })
  provider.addSpanProcessor(new BatchSpanProcessor(exporter))
  provider.register()

  registerInstrumentations({
    instrumentations: [
      getNodeAutoInstrumentations({
        '@opentelemetry/instrumentation-http': { ignoreIncomingPaths: ['/health'] },
        '@opentelemetry/instrumentation-fs': { enabled: false },
      }),
      new NestInstrumentation(),
    ],
  })

  diag.info(`OpenTelemetry initialised — exporting traces to ${endpoint}`)
}

loadTracer()

export {}