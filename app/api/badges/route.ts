import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { isActiveUser } from '@/lib/users/is-active-user'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'

export async function GET() {
  try {
    const session = await getServerSession(authOptions)

    if (!session) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    if (!session.user?.id || !(await isActiveUser(session.user.id))) {
      return NextResponse.json({ success: false, message: 'Akun tidak dapat mengakses badge.' }, { status: 403 })
    }

    const badges = await prisma.userBadge.findMany({
      where: { userId: session.user.id },
      include: { badge: true },
      orderBy: { awardedAt: 'desc' },
    })

    return NextResponse.json({
      success: true,
      data: badges,
    })
  } catch {
    return NextResponse.json(
      { success: false, message: 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)

    if (!session) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    if (!session.user?.id) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 })
    }
    const [actor, active] = await Promise.all([
      prisma.user.findUnique({
        where: { id: session.user.id },
        select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
      }),
      isActiveUser(session.user.id),
    ])
    const roles = new Set(actor ? [actor.role, ...actor.userRoles.map((item) => item.role)] : [])
    if (!actor || actor.isBanned || !active || (!roles.has('ADMIN') && !roles.has('FOUNDER'))) {
      return NextResponse.json(
        { success: false, message: 'Forbidden' },
        { status: 403 }
      )
    }

    const body = await req.json()
    const userId =
      typeof body.userId === 'string' ? body.userId.trim() : ''
    const badgeId =
      typeof body.badgeId === 'string' ? body.badgeId.trim() : ''

    if (!userId || !badgeId) {
      return NextResponse.json(
        { success: false, message: 'userId dan badgeId diperlukan' },
        { status: 400 }
      )
    }

    const [user, badge] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { id: true },
      }),
      prisma.badge.findUnique({
        where: { id: badgeId },
      }),
    ])

    if (!user) {
      return NextResponse.json(
        { success: false, message: 'Pengguna tidak ditemukan' },
        { status: 404 }
      )
    }

    if (!badge) {
      return NextResponse.json(
        { success: false, message: 'Badge tidak ditemukan' },
        { status: 404 }
      )
    }

    const created = await prisma.userBadge.createMany({
      data: {
        userId,
        badgeId,
      },
      skipDuplicates: true,
    })

    const userBadge = await prisma.userBadge.findUnique({
      where: {
        userId_badgeId: {
          userId,
          badgeId,
        },
      },
    })

    if (created.count > 0) {
      const canNotify = await shouldSendNotification(
        userId,
        'BADGE_EARNED'
      )

      if (canNotify) {
        await prisma.notification.create({
          data: {
            userId,
            type: 'BADGE_EARNED',
            title: 'Badge Baru',
            message: `Selamat! Anda mendapatkan badge ${badge.name}.`,
            data: {
              badgeId: badge.id,
            },
          },
        })
      }
    }

    return NextResponse.json({
      success: true,
      data: userBadge,
    })
  } catch {
    return NextResponse.json(
      { success: false, message: 'Internal server error' },
      { status: 500 }
    )
  }
}
