import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

/**
 * Keep the Vercel Node client on a single connection per warm instance.
 * Prisma 7 uses the node-postgres driver adapter, so pool limits are configured
 * here rather than through Prisma-specific URL query parameters.
 */
function getRuntimeDatabaseUrl() {
  const connectionString =
    process.env.DATABASE_URL ??
    process.env.DATABASE_URL_UNPOOLED ??
    process.env.DIRECT_URL
  if (!connectionString) return undefined

  try {
    const url = new URL(connectionString)
    // These are Prisma URL options, not node-postgres connection parameters.
    url.searchParams.delete('connection_limit')
    url.searchParams.delete('pool_timeout')
    url.searchParams.delete('pgbouncer')
    return url.toString()
  } catch {
    return connectionString
  }
}

function createVercelPrismaClient() {
  const connectionString = getRuntimeDatabaseUrl()
  const adapter = new PrismaPg({
    connectionString: connectionString ?? 'postgresql://build:build@127.0.0.1:5432/ellaria',
    max: 1,
    connectionTimeoutMillis: 20_000,
  })

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  })
}

export const prisma = globalForPrisma.prisma ?? createVercelPrismaClient()

// Reuse the same Node client in every warm Vercel runtime.
globalForPrisma.prisma = prisma
