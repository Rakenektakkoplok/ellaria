import { prisma } from '@/lib/db/prisma'
import type { PrismaClient } from '@prisma/client'

export async function isActivePostUser(
  userId: string,
  db: PrismaClient = prisma
) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { isBanned: true },
  })

  return Boolean(user && !user.isBanned)
}
