import { NextResponse } from 'next/server'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { isActiveUser } from '@/lib/users/is-active-user'
import type { PrismaClient } from '@prisma/client'

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    if (!session.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const [user, active] = await Promise.all([
      db.user.findUnique({
        where: { id: session.user.id },
        select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
      }),
      isActiveUser(session.user.id, db),
    ])
    const roles = user ? [user.role, ...user.userRoles.map((item) => item.role)] : []

    // Only active admin and founder accounts.
    if (!user || user.isBanned || !active || !roles.some((role) => ['ADMIN', 'FOUNDER'].includes(role))) {
      return NextResponse.json(
        { success: false, message: 'Forbidden' },
        { status: 403 }
      )
    }

    const now = new Date()
    const today = new Date(now.setHours(0, 0, 0, 0))
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
    const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)

    const [
      totalUsers,
      activeUsers,
      totalSeries,
      totalChapters,
      totalViews,
      totalRevenue,
      popularSeries,
      popularGenres,
      dailyActive,
    ] = await Promise.all([
      db.user.count(),
      db.user.count({
        where: { lastActiveAt: { gte: weekAgo } },
      }),
      db.series.count({ where: { published: true } }),
      db.chapter.count({ where: { isPublished: true } }),
      db.series.aggregate({
        _sum: { views: true },
      }),
      // Revenue from coin purchases (simplified)
      db.coinTransaction.aggregate({
        where: {
          type: 'PURCHASE',
          createdAt: { gte: monthAgo },
        },
        _sum: { amount: true },
      }),
      // Popular series
      db.series.findMany({
        where: { published: true },
        orderBy: { views: 'desc' },
        take: 10,
        select: {
          id: true,
          title: true,
          views: true,
          cover: true,
        },
      }),
      // Popular genres
      db.genre.findMany({
        take: 10,
        orderBy: {
          series: {
            _count: 'desc',
          },
        },
        include: {
          _count: {
            select: { series: true },
          },
        },
      }),
      // Daily active users (last 7 days)
      db.readingHistory.groupBy({
        by: ['lastReadAt'],
        where: {
          lastReadAt: { gte: weekAgo },
        },
        _count: {
          userId: true,
        },
        orderBy: { lastReadAt: 'desc' },
      }),
    ])

    return NextResponse.json({
      success: true,
      data: {
        overview: {
          totalUsers,
          activeUsers,
          totalSeries,
          totalChapters,
          totalViews: totalViews._sum.views || 0,
          totalRevenue: Math.abs(totalRevenue._sum.amount || 0),
        },
        popularSeries,
        popularGenres,
        dailyActive,
      },
    })
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error' },
      { status: 500 }
    )
  }
  })
}
