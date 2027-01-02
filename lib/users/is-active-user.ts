import type { Prisma, PrismaClient } from '@prisma/client'

export async function isActiveUser(userId: string, db?: PrismaClient | Prisma.TransactionClient) {
  const client = db ?? (await import('@/lib/db/prisma')).prisma
  const user = await client.user.findUnique({
    where: { id: userId },
    select: { isBanned: true },
  })

  return Boolean(user && !user.isBanned)
}
