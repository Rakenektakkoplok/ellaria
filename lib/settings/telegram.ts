import { prisma } from '@/lib/db/prisma'
import type { Prisma, PrismaClient } from '@prisma/client'

export async function getActiveTelegram(db: PrismaClient | Prisma.TransactionClient = prisma) {
  const setting = await db.siteSetting.findUnique({
    where: { key: 'telegram_community_url' },
  })
  return setting?.value ?? null
}
