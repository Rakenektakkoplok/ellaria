import { prisma } from '@/lib/db/prisma'
import { addDays } from 'date-fns'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'

export class LeaderboardService {
  static async calculateAndResetLeaderboard() {
    const now = new Date()
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)

    await prisma.$transaction(async (tx) => {
      const existingLeaderboard = await tx.leaderboard.findFirst({
        where: { category: 'reader' },
        select: { id: true },
      })
      const leaderboard = existingLeaderboard
        ? existingLeaderboard
        : await tx.leaderboard.create({
            data: {
              name: 'Reader Leaderboard',
              category: 'reader',
            },
            select: { id: true },
          })

      await tx.leaderboardEntry.deleteMany({
        where: { leaderboardId: leaderboard.id },
      })

      const activity = await tx.readingHistory.groupBy({
        by: ['userId'],
        where: { lastReadAt: { gte: weekAgo } },
        _count: { _all: true },
        orderBy: [{ _count: { userId: 'desc' } }, { userId: 'asc' }],
        take: 500,
      })
      const activeUsers = await tx.user.findMany({
        where: {
          id: { in: activity.map((item) => item.userId) },
          isBanned: false,
        },
        select: { id: true },
      })
      const activeUserIds = new Set(activeUsers.map((user) => user.id))
      const eligibleActivity = activity
        .filter((item) => activeUserIds.has(item.userId))
        .slice(0, 100)

      const entries = eligibleActivity.map((item, index) => ({
        leaderboardId: leaderboard.id,
        userId: item.userId,
        score: item._count._all,
        rank: index + 1,
      }))

      if (entries.length > 0) {
        await tx.leaderboardEntry.createMany({
          data: entries,
          skipDuplicates: true,
        })
      }

      const rewards = [
        { planId: 'vip-60-days', days: 60 },
        { planId: 'vip-30-days', days: 30 },
        { planId: 'vip-7-days', days: 7 },
      ]

      for (let i = 0; i < entries.slice(0, 3).length; i++) {
        const plan = await tx.vIPPlan.findFirst({
          where: { id: rewards[i].planId },
        })

        if (!plan) continue

        const existingVIP = await tx.userVIP.findUnique({
          where: { userId: entries[i].userId },
          select: { startedAt: true, expiresAt: true },
        })
        const existingVIPIsActive = Boolean(existingVIP && existingVIP.expiresAt > now)
        const startedAt = existingVIPIsActive ? existingVIP!.startedAt : now
        const expiresAt = addDays(
          existingVIPIsActive ? existingVIP!.expiresAt : now,
          rewards[i].days
        )

        await tx.userVIP.upsert({
          where: { userId: entries[i].userId },
          update: {
            planId: plan.id,
            startedAt,
            expiresAt,
          },
          create: {
            userId: entries[i].userId,
            planId: plan.id,
            startedAt,
            expiresAt,
          },
        })

        const canNotify = await shouldSendNotification(
          entries[i].userId,
          'LEADERBOARD_REWARD'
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

  static async getLeaderboard(category: string, limit = 20) {
    const safeLimit = Number.isFinite(limit)
      ? Math.min(Math.max(Math.floor(limit), 1), 1000)
      : 20

    if (category === 'reader') {
      const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
      const activity = await prisma.readingHistory.groupBy({
        by: ['userId'],
        where: { lastReadAt: { gte: weekAgo } },
        _count: { _all: true },
        orderBy: [{ _count: { userId: 'desc' } }, { userId: 'asc' }],
        take: safeLimit,
      })

      if (activity.length === 0) return []

      const users = await prisma.user.findMany({
        where: {
          id: { in: activity.map((item) => item.userId) },
          isBanned: false,
        },
        select: {
          id: true,
          username: true,
          avatar: true,
          level: true,
        },
      })
      const usersById = new Map(users.map((user) => [user.id, user]))

      const eligibleActivity = activity.filter((item) => usersById.has(item.userId))
      return eligibleActivity.map((item, index) => {
        const user = usersById.get(item.userId)!
        return {
          id: `reader-weekly-${item.userId}`,
          leaderboardId: 'reader-weekly',
          userId: item.userId,
          score: item._count._all,
          rank: index + 1,
          user,
        }
      })
    }

    const leaderboard = await prisma.leaderboard.findFirst({
      where: { category },
      select: { id: true },
    })

    if (!leaderboard) return []

    return prisma.leaderboardEntry.findMany({
      where: { leaderboardId: leaderboard.id },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            avatar: true,
            level: true,
          },
        },
      },
      orderBy: [{ rank: 'asc' }, { score: 'desc' }],
      take: safeLimit,
    })
  }

  static async getUserRank(userId: string, category: string) {
    if (category === 'reader') {
      const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
      const activity = await prisma.readingHistory.groupBy({
        by: ['userId'],
        where: { lastReadAt: { gte: weekAgo } },
        _count: { _all: true },
        orderBy: [{ _count: { userId: 'desc' } }, { userId: 'asc' }],
      })
      const index = activity.findIndex((item) => item.userId === userId)
      return index === -1 ? null : index + 1
    }

    const leaderboard = await prisma.leaderboard.findFirst({
      where: { category },
      select: { id: true },
    })

    if (!leaderboard) return null

    const entry = await prisma.leaderboardEntry.findFirst({
      where: {
        leaderboardId: leaderboard.id,
        userId,
      },
    })

    return entry?.rank || null
  }
}
