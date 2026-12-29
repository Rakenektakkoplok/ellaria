import { prisma } from '@/lib/db/prisma'

export class BruteForceProtection {
  private static readonly MAX_ATTEMPTS = 5
  private static readonly WINDOW_MS = 15 * 60 * 1000 // 15 minutes

  /**
   * Atomically reserves one attempt for an identifier.
   * The transaction-scoped advisory lock serializes concurrent requests
   * for the same identifier across serverless instances.
   */
  static async consumeAttempt(identifier: string): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${identifier}))`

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
          ipAddress: identifier,
        },
      })

      return true
    })
  }

  static async recordAttempt(identifier: string, success: boolean): Promise<void> {
    if (success) {
      // Clear old attempts on success
      await prisma.loginAttempt.deleteMany({
        where: { identifier },
      })
    } else {
      await prisma.loginAttempt.create({
        data: {
          identifier,
          ipAddress: identifier,
        },
      })
    }
  }

  static async getRemainingAttempts(identifier: string): Promise<number> {
    const now = new Date()
    const windowStart = new Date(now.getTime() - this.WINDOW_MS)

    const attempts = await prisma.loginAttempt.count({
      where: {
        identifier,
        lastAttempt: { gte: windowStart },
      },
    })

    return Math.max(0, this.MAX_ATTEMPTS - attempts)
  }
}
