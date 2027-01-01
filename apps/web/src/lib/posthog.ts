import posthog from 'posthog-js'

const BUILD_POSTHOG_KEY = (import.meta.env.VITE_PUBLIC_POSTHOG_KEY ?? '').trim()
const BUILD_POSTHOG_HOST = (
  import.meta.env.VITE_PUBLIC_POSTHOG_HOST ?? 'https://us.i.posthog.com'
).trim()

let initialized = false
let initPromise: Promise<void> | null = null

function startPostHog(key: string, host: string) {
  if (initialized || !key) return
  posthog.init(key, {
    api_host: host || 'https://us.i.posthog.com',
    person_profiles: 'identified_only',
    capture_pageview: true,
    capture_pageleave: true,
    autocapture: true,
    session_recording: {
      maskAllInputs: true,
    },
  })
  initialized = true
}

export function initPostHog(): void {
  if (initialized) return
  if (BUILD_POSTHOG_KEY) {
    startPostHog(BUILD_POSTHOG_KEY, BUILD_POSTHOG_HOST)
    return
  }
  if (initPromise) return
  initPromise = fetch('/api/auth/public-config')
    .then(async (res) => {
      if (!res.ok) return
      const data = (await res.json()) as {
        posthogKey?: string
        posthogHost?: string
      }
      const runtimeKey = String(data.posthogKey || '').trim()
      const runtimeHost = String(data.posthogHost || BUILD_POSTHOG_HOST).trim()
      if (runtimeKey) {
        startPostHog(runtimeKey, runtimeHost)
      }
    })
    .catch(() => {
      // Safe no-op if public config endpoint is unreachable
    })
}

export function isPostHogReady(): boolean {
  return initialized
}

export function identifyWillowUser(username: string): void {
  if (!initialized || !username) return
  posthog.identify(username, {
    username,
    app: 'willow-web-v6',
  })
}

export function resetWillowAnalytics(): void {
  if (!initialized) return
  posthog.reset()
}

export function trackWillowEvent(
  event: string,
  properties?: Record<string, unknown>
): void {
  if (!initialized) return
  posthog.capture(event, properties)
}

export { posthog }
