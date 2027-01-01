import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.spec.ts', 'src/**/*.spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    setupFiles: ['./test/setup.ts'],
    // Integration tests share one database; running files in parallel would let fixtures from
    // one file delete another's rows mid-assertion.
    fileParallelism: false,
    testTimeout: 20_000,
    // Fixture setup talks to a real database; the default 10s is tight enough that a slow
    // machine turns a passing test into a confusing hook failure.
    hookTimeout: 30_000,
  },
})
