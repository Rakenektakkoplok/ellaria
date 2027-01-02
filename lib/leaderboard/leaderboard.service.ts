import { addDays } from 'date-fns'
import type { Prisma, PrismaClient } from '@prisma/client'

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

type ScoreMap = Map<string, number>
type LeaderboardEntry = {
  id: string
  leaderboardId: string
  userId: string
  score: number
  rank: number
  user: { id: string; username: string; avatar: string | null; level: number }
}

function addScore(scores: ScoreMap, userId: string, points: number) {
  scores.set(userId, (scores.get(userId) || 0) + points)
}

export class LeaderboardService {
  static async calculateAndResetLeaderboard(db?: PrismaClient): Promise<void> {
    if (!db) {
      const { withRuntimePrisma } = await import('@/lib/db/cloudflare')
      return withRuntimePrisma((client) => this.calculateAndResetLeaderboard(client))
    }
    const client = db
    const { shouldSendNotification } = await import('@/lib/notifications/shouldSendNotification')
    const now = new Date()
    const weekAgo = new Date(now.getTime() - WEEK_MS)

    await client.$transaction(async (tx) => {
      const existingLeaderboard = await tx.leaderboard.findFirst({
        where: { category: 'reader' },
        select: { id: true },
      })
      const leaderboard = existingLeaderboard
        ? existingLeaderboard
        : await tx.leaderboard.create({
            data: { name: 'Reader Leaderboard', category: 'reader' },
            select: { id: true },
          })

      await tx.leaderboardEntry.deleteMany({
        where: { leaderboardId: leaderboard.id },
      })

      const activity = await tx.readingHistory.groupBy({
        by: ['userId'],
        where: { lastReadAt: { gte: weekAgo }, user: { isBanned: false } },
        _count: { _all: true },
        orderBy: [{ _count: { userId: 'desc' } }, { userId: 'asc' }],
        take: 500,
      })
      const activeUsers = await tx.user.findMany({
        where: { id: { in: activity.map((item) => item.userId) }, isBanned: false },
        select: { id: true },
      })
      const activeUserIds = new Set(activeUsers.map((user) => user.id))
      const eligibleActivity = activity.filter((item) => activeUserIds.has(item.userId)).slice(0, 100)
      const entries = eligibleActivity.map((item, index) => ({
        leaderboardId: leaderboard.id,
        userId: item.userId,
        score: item._count._all,
        rank: index + 1,
      }))

      if (entries.length > 0) {
        await tx.leaderboardEntry.createMany({ data: entries, skipDuplicates: true })
      }

      const rewards = [
        { planId: 'vip-60-days', days: 60 },
        { planId: 'vip-30-days', days: 30 },
        { planId: 'vip-7-days', days: 7 },
      ]

      for (let i = 0; i < entries.slice(0, 3).length; i++) {
        const plan = await tx.vIPPlan.findFirst({ where: { id: rewards[i].planId } })
        if (!plan) continue

        const existingVIP = await tx.userVIP.findUnique({
          where: { userId: entries[i].userId },
          select: { startedAt: true, expiresAt: true },
        })
        const existingVIPIsActive = Boolean(existingVIP && existingVIP.expiresAt > now)
        const startedAt = existingVIPIsActive ? existingVIP!.startedAt : now
        const expiresAt = addDays(existingVIPIsActive ? existingVIP!.expiresAt : now, rewards[i].days)

        await tx.userVIP.upsert({
          where: { userId: entries[i].userId },
          update: { planId: plan.id, startedAt, expiresAt },
          create: { userId: entries[i].userId, planId: plan.id, startedAt, expiresAt },
        })

        const canNotify = await shouldSendNotification(
          entries[i].userId,
          'LEADERBOARD_REWARD',
          new Date(),
          tx
        )
        if (canNotify) {
          await tx.notification.create({
            data: {
              userId: entries[i].userId,
              type: 'LEADERBOARD_REWARD',
              title: 'Leaderboard Reward',
              message: `Selamat! Anda berada di posisi #${i + 1} dan mendapatkan VIP ${rewards[i].days} hari!`,
            },
          })
        }
      }
    })
  }

  static async getLeaderboard(category: string, limit = 20, db?: PrismaClient | Prisma.TransactionClient): Promise<LeaderboardEntry[]> {
    if (!db) {
      const { withRuntimePrisma } = await import('@/lib/db/cloudflare')
      return withRuntimePrisma((client) => this.getLeaderboard(category, limit, client))
    }
    const client = db
    const safeLimit = Number.isFinite(limit) ? Math.min(Math.max(Math.floor(limit), 1), 1000) : 20
    const weekAgo = new Date(Date.now() - WEEK_MS)
    let scores: ScoreMap = new Map()

    if (category === 'reader') {
      const activity = await client.readingHistory.groupBy({
        by: ['userId'],
        where: { lastReadAt: { gte: weekAgo }, user: { isBanned: false } },
        _count: { _all: true },
        orderBy: [{ _count: { userId: 'desc' } }, { userId: 'asc' }],
        take: safeLimit,
      })
      scores = new Map(activity.map((item) => [item.userId, item._count._all]))
    } else if (category === 'creator-translator') {
      const [completedTranslations, publishedSeries] = await Promise.all([
        client.translationAssignment.groupBy({
          by: ['translatorId'],
          where: { status: 'APPROVED', updatedAt: { gte: weekAgo }, translator: { isBanned: false } },
          _count: { _all: true },
        }),
        client.series.groupBy({
          by: ['creatorId'],
          where: { published: true, creatorId: { not: null }, createdAt: { gte: weekAgo }, creator: { is: { user: { isBanned: false } } } },
          _count: { _all: true },
        }),
      ])
      for (const item of completedTranslations) addScore(scores, item.translatorId, item._count._all)
      const creatorProfiles = await client.creatorProfile.findMany({
        where: { id: { in: publishedSeries.map((item) => item.creatorId).filter((id): id is string => id !== null) } },
        select: { id: true, userId: true, user: { select: { isBanned: true } } },
      })
      const creatorUsers = new Map(creatorProfiles.filter((profile) => !profile.user.isBanned).map((profile) => [profile.id, profile.userId]))
      for (const item of publishedSeries) {
        const userId = item.creatorId ? creatorUsers.get(item.creatorId) : undefined
        if (userId) addScore(scores, userId, item._count._all)
      }
    } else if (category === 'donator') {
      const payments = await client.payment.groupBy({
        by: ['userId'],
        where: { status: 'PAID', reviewedAt: { gte: weekAgo }, user: { isBanned: false } },
        _sum: { amount: true },
        orderBy: [{ _sum: { amount: 'desc' } }, { userId: 'asc' }],
        take: safeLimit,
      })
      scores = new Map(payments.map((item) => [item.userId, Math.round(item._sum.amount || 0)]))
    } else if (category === 'community') {
      const [posts, comments] = await Promise.all([
        client.post.groupBy({
          by: ['userId'],
          where: { visibility: 'PUBLIC', createdAt: { gte: weekAgo }, user: { isBanned: false } },
          _count: { _all: true },
        }),
        client.postComment.groupBy({
          by: ['userId'],
          where: { createdAt: { gte: weekAgo }, post: { visibility: 'PUBLIC' }, user: { isBanned: false } },
          _count: { _all: true },
        }),
      ])

      for (const item of posts) addScore(scores, item.userId, item._count._all * 3)
      for (const item of comments) addScore(scores, item.userId, item._count._all * 2)
      // Read engagement records in bounded pages to keep memory stable.
      const engagementBatchSize = 2000

      let postLikeCursor: { id: string } | undefined
      while (true) {
        const batch = await client.postLike.findMany({
          where: { createdAt: { gte: weekAgo }, post: { visibility: 'PUBLIC' }, user: { isBanned: false } },
          select: { id: true, userId: true, post: { select: { userId: true } } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: engagementBatchSize,
          ...(postLikeCursor ? { cursor: postLikeCursor, skip: 1 } : {}),
        })
        for (const item of batch) {
          if (item.userId !== item.post.userId) addScore(scores, item.post.userId, 1)
        }
        if (batch.length < engagementBatchSize) break
        postLikeCursor = { id: batch[batch.length - 1].id }
      }

      let commentLikeCursor: { id: string } | undefined
      while (true) {
        const batch = await client.postCommentLike.findMany({
          where: { createdAt: { gte: weekAgo }, comment: { post: { visibility: 'PUBLIC' } }, user: { isBanned: false } },
          select: { id: true, userId: true, comment: { select: { userId: true } } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: engagementBatchSize,
          ...(commentLikeCursor ? { cursor: commentLikeCursor, skip: 1 } : {}),
        })
        for (const item of batch) {
          if (item.userId !== item.comment.userId) addScore(scores, item.comment.userId, 1)
        }
        if (batch.length < engagementBatchSize) break
        commentLikeCursor = { id: batch[batch.length - 1].id }
      }

      let reactionCursor: { id: string } | undefined
      while (true) {
        const batch = await client.postCommentReaction.findMany({
          where: { createdAt: { gte: weekAgo }, comment: { post: { visibility: 'PUBLIC' } }, user: { isBanned: false } },
          select: { id: true, userId: true, reaction: true, comment: { select: { userId: true } } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: engagementBatchSize,
          ...(reactionCursor ? { cursor: reactionCursor, skip: 1 } : {}),
        })
        for (const item of batch) {
          if (item.userId !== item.comment.userId) addScore(scores, item.comment.userId, 1)
        }
        if (batch.length < engagementBatchSize) break
        reactionCursor = { id: batch[batch.length - 1].id }
      }

      // Process messages in bounded batches to avoid loading a full week's
      // activity from busy communities into memory at once.
      const dailyMessageCounts = new Map<string, number>()
      const messageBatchSize = 2000
      let messageCursor: { id: string } | undefined

      while (true) {
        const messages = await client.chatMessage.findMany({
          where: {
            createdAt: { gte: weekAgo },
            user: { isBanned: false },
            community: { isActive: true },
          },
          select: { id: true, userId: true, communityId: true, createdAt: true },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: messageBatchSize,
          ...(messageCursor ? { cursor: messageCursor, skip: 1 } : {}),
        })

        if (messages.length === 0) break

        for (const message of messages) {
          const day = message.createdAt.toISOString().slice(0, 10)
          const key = message.userId + ':' + message.communityId + ':' + day
          const count = dailyMessageCounts.get(key) || 0
          if (count < 10) {
            addScore(scores, message.userId, 1)
            dailyMessageCounts.set(key, count + 1)
          }
        }

        if (messages.length < messageBatchSize) break
        messageCursor = { id: messages[messages.length - 1].id }
      }
    } else {
      return []
    }

    if (scores.size === 0) return []
    const users = await client.user.findMany({
      where: { id: { in: [...scores.keys()] }, isBanned: false },
      select: { id: true, username: true, avatar: true, level: true },
    })
    const usersById = new Map(users.map((user) => [user.id, user]))
    return [...scores.entries()]
      .filter(([userId, score]) => score > 0 && usersById.has(userId))
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, safeLimit)
      .map(([userId, score], index) => ({
        id: `${category}-weekly-${userId}`,
        leaderboardId: `${category}-weekly`,
        userId,
        score: category === 'donator' ? 1 : score,
        rank: index + 1,
        user: usersById.get(userId)!,
      }))
  }

  static async getUserRank(
    userId: string,
    category: string,
    db?: PrismaClient | Prisma.TransactionClient
  ) {
    const entries = await this.getLeaderboard(category, 1000, db)
    const entry = entries.find((item) => item.userId === userId)
    return entry?.rank || null
  }
}
