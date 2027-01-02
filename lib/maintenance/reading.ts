import type { Prisma, PrismaClient } from '@prisma/client'

export const READING_MAINTENANCE_KEY = 'reading_maintenance'

export type ReadingMaintenanceSettings = {
  enabled: boolean
  message: string
  estimatedEndAt: string | null
  updatedAt: string | null
}

const DEFAULT_SETTINGS: ReadingMaintenanceSettings = {
  enabled: false,
  message: 'Fitur membaca sedang dalam pemeliharaan.',
  estimatedEndAt: null,
  updatedAt: null,
}

export async function getReadingMaintenance(
  db?: PrismaClient | Prisma.TransactionClient
): Promise<ReadingMaintenanceSettings> {
  if (!db) {
    const { withRuntimePrisma } = await import('@/lib/db/cloudflare')
    return withRuntimePrisma((runtimeDb) => getReadingMaintenance(runtimeDb))
  }

  try {
    const setting = await db.siteSetting.findUnique({
      where: { key: READING_MAINTENANCE_KEY },
      select: { value: true, updatedAt: true },
    })

    if (!setting) return DEFAULT_SETTINGS

    const value = setting.value

    if (
      typeof value !== 'object' ||
      value === null ||
      Array.isArray(value)
    ) {
      return DEFAULT_SETTINGS
    }

    const data = value as Record<string, unknown>

    return {
      enabled: data.enabled === true,
      message:
        typeof data.message === 'string' && data.message.trim()
          ? data.message
          : DEFAULT_SETTINGS.message,
      estimatedEndAt:
        typeof data.estimatedEndAt === 'string'
          ? data.estimatedEndAt
          : null,
      updatedAt: setting.updatedAt.toISOString(),
    }
  } catch (error) {
    console.error('READING MAINTENANCE CHECK ERROR:', error)
    throw new Error('Gagal memeriksa status pemeliharaan pembacaan.')
  }
}
