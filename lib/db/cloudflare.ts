import { getCloudflareContext } from '@opennextjs/cloudflare'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'

type CloudflareDatabaseEnvironment = {
  HYPERDRIVE: {
    connectionString: string
  }
}

/**
 * Run one request's database work with a request-scoped Hyperdrive client.
 * The callback must pass this client into every nested service/helper and use
 * transaction clients inside transaction callbacks. Do not store the client
 * outside this callback or in module/global state.
 */
export async function withCloudflarePrisma<T>(
  operation: (db: PrismaClient) => Promise<T>,
): Promise<T> {
  const { env, ctx } = await getCloudflareContext({ async: true })
  const databaseEnvironment = env as unknown as CloudflareDatabaseEnvironment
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
    // Defer pool cleanup until the request work has completed without blocking
    // the response on the adapter's disconnect operation.
    ctx.waitUntil(db.$disconnect())
  }
}
