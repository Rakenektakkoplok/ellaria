
import { prisma } from '@/lib/db/prisma'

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
  VIP_ACTIVATED: 'shopTransactions',
  VIP_EXPIRED: 'shopTransactions',
}

export async function shouldSendNotification(
  userId: string,
  type: string
): Promise<boolean> {
  try {
    const category = CATEGORY_BY_TYPE[type]

    if (!category) return false

    const setting = await prisma.siteSetting.findUnique({
      where: {
        key: `notification_preferences:${userId}`,
      },
      select: {
        value: true,
      },
    })

    if (!setting || !setting.value || typeof setting.value !== 'object') {
      return false
    }

    const preferences = setting.value as {
      enabled?: unknown
      categories?: Record<string, unknown>
    }

    if (preferences.enabled !== true) return false

    return preferences.categories?.[category] === true
  } catch (error) {
    console.error('NOTIFICATION PREFERENCE CHECK ERROR:', error)
    return false
  }
}
    
