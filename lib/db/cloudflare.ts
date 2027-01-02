import { getCloudflareContext } from '@opennextjs/cloudflare'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'

type CloudflareDatabaseEnvironment = {
  HYPERDRIVE: {
    connectionString: string
  }
}

/**
 * Execute database work with the runtime-appropriate client.
 * Cloudflare receives a request-scoped Hyperdrive client. Vercel dynamically
 * loads and reuses its existing bounded Node singleton only when no Worker
 * request context is available. The callback must pass db into nested helpers.
 */
export async function withRuntimePrisma<T>(
  operation: (db: PrismaClient) => Promise<T>,
): Promise<T> {
  let cloudflareContext: Awaited<ReturnType<typeof getCloudflareContext>>

  try {
    cloudflareContext = await getCloudflareContext({ async: true })
  } catch (error) {
    const isNodeRuntime =
      process.env.VERCEL === '1' ||
      process.env.VERCEL === 'true' ||
      process.env.NETLIFY === 'true' ||
      process.env.NODE_ENV === 'development' ||
      process.env.NODE_ENV === 'test'
    if (!isNodeRuntime) {
      // Never hide a missing Worker request context by falling back to a
      // module-global Node client inside Cloudflare.
      throw error
    }

    const { prisma } = await import('./prisma')
    return operation(prisma)
  }

  const databaseEnvironment = cloudflareContext.env as unknown as CloudflareDatabaseEnvironment
  const connectionString = databaseEnvironment.HYPERDRIVE?.connectionString

  if (!connectionString) {
    throw new Error('Cloudflare HYPERDRIVE binding is unavailable for this request.')
  }

  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString, maxUses: 1 }),
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  })

  try {
    return await operation(db)
  } finally {
    const workerContext = cloudflareContext as typeof cloudflareContext & { ctx: { waitUntil(promise: Promise<unknown>): void } }
    workerContext.ctx.waitUntil(db.$disconnect())
  }
}
