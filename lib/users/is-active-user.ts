import { prisma } from '@/lib/db/prisma'

export async function isActiveUser(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { isBanned: true },
  })

  return Boolean(user && !user.isBanned)
}
