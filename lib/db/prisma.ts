import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

/**
 * Vercel runs many short-lived function instances. Prisma's default pool
 * (five connections per instance on this deployment) can multiply quickly
 * and exhaust the small Neon pool. Keep one connection per warm instance and
 * allow requests in that instance to queue instead of opening five at once.
 *
 * This only changes the runtime Prisma client. Prisma CLI migrations continue
 * to use the original DATABASE_URL / DIRECT_URL environment configuration.
 */
function getRuntimeDatabaseUrl() {
  const configuredUrl = process.env.DATABASE_URL
  if (!configuredUrl) return undefined

  try {
    const url = new URL(configuredUrl)
    url.searchParams.set('connection_limit', '1')
    url.searchParams.set('pool_timeout', '20')
    return url.toString()
  } catch {
    // Preserve the configured URL if it uses a format URL cannot parse.
    return configuredUrl
  }
}

const runtimeDatabaseUrl = getRuntimeDatabaseUrl()

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    ...(runtimeDatabaseUrl
      ? { datasources: { db: { url: runtimeDatabaseUrl } } }
      : {}),
    log: process.env.NODE_ENV === 'development'
      ? ['error', 'warn']
      : ['error'],
  })

// Reuse the same client in every warm runtime, including production.
globalForPrisma.prisma = prisma
