import { PrismaClient } from '@prisma/client'

export * from '@prisma/client'

/**
 * A single PrismaClient per process. In development the module is re-evaluated on every hot
 * reload, so the instance is parked on globalThis — otherwise each reload opens a new pool and
 * Postgres runs out of connections within a few minutes.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }

export function createPrismaClient(): PrismaClient {
  return new PrismaClient({
    log:
      process.env.NODE_ENV === 'development'
        ? ['warn', 'error']
        : ['error'],
  })
}

export const prisma: PrismaClient = globalForPrisma.prisma ?? createPrismaClient()

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}
