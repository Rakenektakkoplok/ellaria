import type { Prisma, PrismaClient } from '@prisma/client'

async function withDatabase<T>(
  db: PrismaClient | undefined,
  operation: (client: PrismaClient) => Promise<T>,
): Promise<T> {
  if (db) return operation(db)
  const { withRuntimePrisma } = await import('@/lib/db/cloudflare')
  return withRuntimePrisma(operation)
}

export class BruteForceProtection {
  private static readonly MAX_ATTEMPTS = 5
  private static readonly WINDOW_MS = 15 * 60 * 1000

  static async consumeAttempt(
    identifier: string,
    ipAddress = 'unknown',
    db?: PrismaClient,
  ): Promise<boolean> {
    return withDatabase(db, (client) => client.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(hashtext(${identifier}))) AS advisory_lock`
      const windowStart = new Date(Date.now() - this.WINDOW_MS)
      const attempts = await tx.loginAttempt.count({
        where: { identifier, lastAttempt: { gte: windowStart } },
      })
      if (attempts >= this.MAX_ATTEMPTS) return false
      await tx.loginAttempt.create({ data: { identifier, ipAddress } })
      return true
    }))
  }

  static async recordAttempt(
    identifier: string,
    success: boolean,
    db?: PrismaClient,
  ): Promise<void> {
    if (!success) {
      await this.consumeAttempt(identifier, 'unknown', db)
      return
    }

    await withDatabase(db, (client) => client.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(hashtext(${identifier}))) AS advisory_lock`
      await tx.loginAttempt.deleteMany({ where: { identifier } })
    }))
  }

  static async getRemainingAttempts(
    identifier: string,
    db?: PrismaClient | Prisma.TransactionClient,
  ): Promise<number> {
    const read = async (client: PrismaClient | Prisma.TransactionClient) => {
      const now = new Date()
      const windowStart = new Date(now.getTime() - this.WINDOW_MS)
      const attempts = await client.loginAttempt.count({
        where: { identifier, lastAttempt: { gte: windowStart } },
      })
      return Math.max(0, this.MAX_ATTEMPTS - attempts)
    }

    if (db) return read(db)
    const { withRuntimePrisma } = await import('@/lib/db/cloudflare')
    return withRuntimePrisma(read)
  }
}
