import { prisma } from '@/lib/db/prisma'
import type { Prisma, PrismaClient } from '@prisma/client'

export class BruteForceProtection {
  private static readonly MAX_ATTEMPTS = 5
  private static readonly WINDOW_MS = 15 * 60 * 1000 // 15 minutes

  /**
   * Atomically reserves one attempt for an identifier.
   * The transaction-scoped advisory lock serializes concurrent requests
   * for the same identifier across serverless instances.
   */
  static async consumeAttempt(
    identifier: string,
    ipAddress = 'unknown',
    db: PrismaClient = prisma
  ): Promise<boolean> {
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(hashtext(${identifier}))) AS advisory_lock`

      const windowStart = new Date(Date.now() - this.WINDOW_MS)
      const attempts = await tx.loginAttempt.count({
        where: {
          identifier,
          lastAttempt: { gte: windowStart },
        },
      })

      if (attempts >= this.MAX_ATTEMPTS) return false

      await tx.loginAttempt.create({
        data: {
          identifier,
          ipAddress,
        },
      })

      return true
    })
  }

  /**
   * Keeps legacy callers safe while they are migrated to consumeAttempt.
   * Failed attempts go through the same atomic reservation path.
   * Successful authentication clears attempts while holding the same lock,
   * preventing a concurrent failed attempt from being erased accidentally.
   */
  static async recordAttempt(
    identifier: string,
    success: boolean,
    db: PrismaClient = prisma
  ): Promise<void> {
    if (!success) {
      await this.consumeAttempt(identifier, 'unknown', db)
      return
    }

    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(hashtext(${identifier}))) AS advisory_lock`
      await tx.loginAttempt.deleteMany({
        where: { identifier },
      })
    })
  }

  static async getRemainingAttempts(
    identifier: string,
    db: PrismaClient | Prisma.TransactionClient = prisma
  ): Promise<number> {
    const now = new Date()
    const windowStart = new Date(now.getTime() - this.WINDOW_MS)

    const attempts = await db.loginAttempt.count({
      where: {
        identifier,
        lastAttempt: { gte: windowStart },
      },
    })

    return Math.max(0, this.MAX_ATTEMPTS - attempts)
  }
}
