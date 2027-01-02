import type { Prisma, PrismaClient } from '@prisma/client'

export async function getActiveTelegram(db?: PrismaClient | Prisma.TransactionClient): Promise<Prisma.JsonValue | null> {
  if (!db) {
    const { withRuntimePrisma } = await import('@/lib/db/cloudflare')
    return withRuntimePrisma((client) => getActiveTelegram(client))
  }
  const setting = await db.siteSetting.findUnique({
    where: { key: 'telegram_community_url' },
  })
  return setting?.value ?? null
}
