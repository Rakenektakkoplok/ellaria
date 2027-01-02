
import { NextResponse } from 'next/server'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'

async function getCurrentUserRoles(userId: string, db: import('@prisma/client').PrismaClient) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      isBanned: true,
      role: true,
      userRoles: { select: { role: true } },
    },
  })

  const active = await isActiveUser(userId, db)
  if (!user || user.isBanned || !active) return null

  return Array.from(
    new Set([
      user.role,
      ...user.userRoles.map((item) => item.role),
    ])
  )
}

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const userId = session.user.id
    const roles = await getCurrentUserRoles(userId, db)

    if (!roles) {
      return NextResponse.json(
        {
          success: false,
          message: 'Akun tidak tersedia atau diblokir',
        },
        { status: 403 }
      )
    }

    const canViewStats = roles.some((role) =>
      ['CREATOR', 'ADMIN', 'FOUNDER'].includes(role)
    )

    if (!canViewStats) {
      return NextResponse.json(
        { success: false, message: 'Forbidden' },
        { status: 403 }
      )
    }

    // Match the ownership rules used by the Creator workspace:
    // a series can belong to the account directly or through its linked Creator.
    const managedSeriesWhere = {
      OR: [
        { ownerId: userId },
        { creator: { is: { userId } } },
      ],
    }

    const [
      seriesCount,
      chapterCount,
      totalViews,
      totalBookmarks,
      creatorProfile,
    ] = await Promise.all([
      db.series.count({
        where: managedSeriesWhere,
      }),
      db.chapter.count({
        where: { series: managedSeriesWhere },
      }),
      db.series.aggregate({
        where: managedSeriesWhere,
        _sum: { views: true },
      }),
      db.bookmark.count({
        where: { series: managedSeriesWhere },
      }),
      db.creatorProfile.findUnique({
        where: { userId },
        select: { id: true },
      }),
    ])

    let earnings = {
      totalTransactions: 0,
      totalSalesCoins: 0,
      totalCreatorCoins: 0,
      availableCreatorCoins: 0,
      pendingCreatorCoins: 0,
      reversedCreatorCoins: 0,
    }

    if (creatorProfile) {
      const [
        allEarnings,
        availableEarnings,
        pendingEarnings,
        reversedEarnings,
      ] = await Promise.all([
        db.creatorEarning.aggregate({
          where: {
            creatorProfileId: creatorProfile.id,
          },
          _count: { id: true },
          _sum: {
            grossCoins: true,
            creatorCoins: true,
          },
        }),
        db.creatorEarning.aggregate({
          where: {
            creatorProfileId: creatorProfile.id,
            status: 'AVAILABLE',
          },
          _sum: { creatorCoins: true },
        }),
        db.creatorEarning.aggregate({
          where: {
            creatorProfileId: creatorProfile.id,
            status: 'PENDING',
          },
          _sum: { creatorCoins: true },
        }),
        db.creatorEarning.aggregate({
          where: {
            creatorProfileId: creatorProfile.id,
            status: 'REVERSED',
          },
          _sum: { creatorCoins: true },
        }),
      ])

      earnings = {
        totalTransactions: allEarnings._count.id,
        totalSalesCoins: allEarnings._sum.grossCoins || 0,
        totalCreatorCoins: allEarnings._sum.creatorCoins || 0,
        availableCreatorCoins:
          availableEarnings._sum.creatorCoins || 0,
        pendingCreatorCoins:
          pendingEarnings._sum.creatorCoins || 0,
        reversedCreatorCoins:
          reversedEarnings._sum.creatorCoins || 0,
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        seriesCount,
        chapterCount,
        totalViews: totalViews._sum.views || 0,
        totalBookmarks,
        earnings,
      },
    }, {
      headers: {
        'Cache-Control': 'private, no-store, max-age=0',
      },
    })
  } catch (error) {
    console.error('GET /api/creator/stats error:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Internal server error',
      },
      { status: 500 }
    )
  }
  })
}
    
