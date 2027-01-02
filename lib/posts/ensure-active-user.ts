import type { Prisma, PrismaClient } from '@prisma/client'

export async function isActivePostUser(
  userId: string,
  db?: PrismaClient | Prisma.TransactionClient
) {
  const run = async (client: PrismaClient | Prisma.TransactionClient) => {
    const user = await client.user.findUnique({
      where: { id: userId },
      select: { isBanned: true },
    })
    return Boolean(user && !user.isBanned)
  }

  if (db) return run(db)
  const { withRuntimePrisma } = await import('@/lib/db/cloudflare')
  return withRuntimePrisma(run)
}
