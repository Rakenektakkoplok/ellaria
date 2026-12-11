import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'

async function getCurrentUserRoles(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      isBanned: true,
      role: true,
      userRoles: { select: { role: true } },
    },
  })

  if (!user || user.isBanned) return null

  return Array.from(new Set([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ]))
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const roles = await getCurrentUserRoles(session.user.id)

    if (!roles) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak tersedia atau diblokir' },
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

    const [seriesCount, chapterCount, totalViews, totalBookmarks] = await Promise.all([
      prisma.series.count({ where: { ownerId: session.user.id } }),
      prisma.chapter.count({
        where: { series: { ownerId: session.user.id } },
      }),
      prisma.series.aggregate({
        where: { ownerId: session.user.id },
        _sum: { views: true },
      }),
      prisma.bookmark.count({
        where: { series: { ownerId: session.user.id } },
      }),
    ])

    return NextResponse.json({
      success: true,
      data: {
        seriesCount,
        chapterCount,
        totalViews: totalViews._sum.views || 0,
        totalBookmarks,
      },
    })
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error' },
      { status: 500 }
    )
  }
}
