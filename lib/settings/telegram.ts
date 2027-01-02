import { prisma } from '@/lib/db/prisma'
import type { PrismaClient } from '@prisma/client'

export async function getActiveTelegram(db: PrismaClient = prisma) {
  const setting = await db.siteSetting.findUnique({
    where: { key: 'telegram_community_url' },
  })
  return setting?.value ?? null
}
