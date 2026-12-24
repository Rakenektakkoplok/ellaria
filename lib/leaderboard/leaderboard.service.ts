import { prisma } from '@/lib/db/prisma'
import { addDays } from 'date-fns'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'

export class LeaderboardService {
  static async calculateAndResetLeaderboard() {
    const now = new Date()
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)

    await prisma.$transaction(async (tx) => {
      // Entries must reference the real Leaderboard.id, not its category slug.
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

      // Reset only the reader board; never erase entries from other categories.
      await tx.leaderboardEntry.deleteMany({
        where: { leaderboardId: leaderboard.id },
      })

      const readers = await tx.user.findMany({
        where: {
          updatedAt: { gte: weekAgo },
        },
        select: {
          id: true,
          exp: true,
        },
        orderBy: [{ exp: 'desc' }, { id: 'asc' }],
        take: 100,
      })

      const entries = readers.map((user, index) => ({
        leaderboardId: leaderboard.id,
        userId: user.id,
        score: user.exp,
        rank: index + 1,
      }))

      if (entries.length > 0) {
        await tx.leaderboardEntry.createMany({
          data: entries,
          skipDuplicates: true,
        })
      }

      const topUsers = entries.slice(0, 3)
      const rewards = [
        { planId: 'vip-60-days', days: 60 },
        { planId: 'vip-30-days', days: 30 },
        { planId: 'vip-7-days', days: 7 },
      ]

      for (let i = 0; i < topUsers.length; i++) {
        const plan = await tx.vIPPlan.findFirst({
          where: { id: rewards[i].planId },
        })

        if (!plan) continue

        await tx.userVIP.upsert({
          where: { userId: topUsers[i].userId },
          update: {
            planId: plan.id,
            startedAt: now,
            expiresAt: addDays(now, rewards[i].days),
          },
          create: {
            userId: topUsers[i].userId,
            planId: plan.id,
            startedAt: now,
            expiresAt: addDays(now, rewards[i].days),
          },
        })

        const canNotify = await shouldSendNotification(
          topUsers[i].userId,
          'LEADERBOARD_REWARD'
        )

        if (canNotify) {
          await tx.notification.create({
            data: {
              userId: topUsers[i].userId,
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
      ? Math.min(Math.max(Math.floor(limit), 1), 100)
      : 20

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
