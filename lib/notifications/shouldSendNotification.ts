import type { Prisma, PrismaClient } from '@prisma/client'

const CATEGORY_BY_TYPE: Record<string, string> = {
  FOLLOW: 'communityActivity',
  POST_MENTION: 'communityActivity',
  POST_SHARE: 'communityActivity',
  SHARING_CLAIM: 'communityActivity',
  SHARING_SELECTED: 'communityActivity',
  SHARING_NOT_SELECTED: 'communityActivity',
  SHARING_CANCELLED: 'communityActivity',
  SHARING_WAITING_FOR_ITEM: 'communityActivity',
  SHARING_READY_TO_SEND: 'communityActivity',
  SHARING_SENT: 'communityActivity',
  SHARING_COMPLETED: 'communityActivity',
  NEW_SERIES: 'comicUpdates',
  NEW_CHAPTER: 'comicUpdates',
  TRANSLATION_ASSIGNED: 'comicUpdates',
  TRANSLATION_SUBMITTED: 'comicUpdates',
  TRANSLATION_REVIEWED: 'comicUpdates',
  COMMENT: 'commentsReplies',
  COMMENT_REPLY: 'commentsReplies',
  COMMENT_LIKE: 'commentsReplies',
  COMMUNITY_MESSAGE: 'groupMessages',
  COMMUNITY_PRIVATE_MESSAGE: 'privateMessages',
  LEADERBOARD_REWARD: 'rankingsAchievements',
  BADGE_EARNED: 'rankingsAchievements',
  ACHIEVEMENT: 'rankingsAchievements',
  DAILY_REWARD: 'rankingsAchievements',
  MISSION_COMPLETED: 'rankingsAchievements',
  ANNOUNCEMENT: 'announcements',
  SYSTEM: 'announcements',
  TOPUP_COMPLETED: 'shopTransactions',
  PAYMENT_APPROVED: 'shopTransactions',
  PAYMENT_REJECTED: 'shopTransactions',
  VIP_ACTIVATED: 'shopTransactions',
  VIP_EXPIRED: 'shopTransactions',
}

function isWithinDoNotDisturb(
  now: Date,
  start: string,
  end: string,
  timeZone: string
): boolean {
  if (start === end) return false

  let currentMinutes: number
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now)
    const hour = Number(parts.find((part) => part.type === 'hour')?.value)
    const minute = Number(parts.find((part) => part.type === 'minute')?.value)
    if (!Number.isInteger(hour) || !Number.isInteger(minute)) return false
    currentMinutes = hour * 60 + minute
  } catch {
    return false
  }

  const toMinutes = (value: string) => {
    const [hour, minute] = value.split(':').map(Number)
    return hour * 60 + minute
  }

  const startMinutes = toMinutes(start)
  const endMinutes = toMinutes(end)

  return startMinutes < endMinutes
    ? currentMinutes >= startMinutes && currentMinutes < endMinutes
    : currentMinutes >= startMinutes || currentMinutes < endMinutes
}

type NotificationSettingsClient = Pick<PrismaClient, 'siteSetting'> | Prisma.TransactionClient

export async function shouldSendNotification(
  userId: string,
  type: string,
  now: Date = new Date(),
  db?: NotificationSettingsClient
): Promise<boolean> {
  try {
    const read = async (client: NotificationSettingsClient) => {
    const category = CATEGORY_BY_TYPE[type]
    if (!category) return false

    const setting = await client.siteSetting.findUnique({
      where: { key: `notification_preferences:${userId}` },
      select: { value: true },
    })

    if (!setting || !setting.value || typeof setting.value !== 'object') {
      return false
    }

    const preferences = setting.value as {
      enabled?: unknown
      categories?: Record<string, unknown>
      doNotDisturb?: {
        enabled?: unknown
        start?: unknown
        end?: unknown
      }
      timeZone?: unknown
    }

    if (preferences.enabled !== true) return false
    if (preferences.categories?.[category] !== true) return false

    const dnd = preferences.doNotDisturb
    if (
      dnd?.enabled === true &&
      typeof dnd.start === 'string' &&
      typeof dnd.end === 'string' &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(dnd.start) &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(dnd.end)
    ) {
      const timeZone = typeof preferences.timeZone === 'string'
        ? preferences.timeZone
        : 'UTC'
      if (isWithinDoNotDisturb(now, dnd.start, dnd.end, timeZone)) {
        return false
      }
    }

    return true
    }

    if (db) return await read(db)
    const { withRuntimePrisma } = await import('@/lib/db/cloudflare')
    return await withRuntimePrisma(read)
  } catch (error) {
    console.error('NOTIFICATION PREFERENCE CHECK ERROR:', error)
    return false
  }
}
