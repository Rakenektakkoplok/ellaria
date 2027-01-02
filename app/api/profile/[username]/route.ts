import { NextResponse } from 'next/server'
import { withRuntimePrisma } from '@/lib/db/cloudflare'

interface Context {
  params: Promise<{
    username: string
  }>
}

export async function GET(
  _req: Request,
  { params }: Context
) {
  return withRuntimePrisma(async (db) => {
    const routeParams = await params

    try {
    const user =
      await db.user.findUnique({
        where: {
          username: routeParams.username,
        },
        select: {
          id: true,
          username: true,
          avatar: true,
          coverImage: true,
          bio: true,
          profileNameColor: true,
          profileNameFont: true,
          profileRoleIcon: true,
          profileVerifiedBadgeColor: true,
          role: true,
          userRoles: {
            select: {
              role: true,
            },
          },
          exp: true,
          level: true,
          followersCount: true,
          followingCount: true,
          createdAt: true,
          creatorProfile: true,
          translatorProfile: true,
          badges: {
            include: {
              badge: true,
            },
          },
          titles: {
            where: {
              isActive: true,
            },
            include: {
              title: true,
            },
          },
          frames: {
            where: {
              isActive: true,
            },
            include: {
              frame: true,
            },
          },
        },
      })

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          message: 'User tidak ditemukan',
        },
        { status: 404 }
      )
    }

    return NextResponse.json({
      success: true,
      data: {
        ...user,
        roles: Array.from(
          new Set([
            user.role,
            ...user.userRoles.map((item) => item.role),
          ])
        ),
      },
    })
  } catch (error) {
    console.error(
      'GET /api/profile/[username]:',
      error
    )

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil profile',
      },
      { status: 500 }
    )
  }
  })
}
