
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'

import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { createAuthOptions } from '@/lib/auth/auth'
import { isActiveUser } from '@/lib/users/is-active-user'

type Params = {
  params: Promise<{
    chapterId: string
  }>
}

export async function GET(
  _req: Request,
  { params }: Params
) {
  return withRuntimePrisma(async (db) => {
  const { chapterId } = await params
  try {
    const chapter = await db.chapter.findUnique({
      where: {
        id: chapterId,
      },
      include: {
        series: {
          include: {
            creator: {
              select: {
                userId: true,
              },
            },
          },
        },
      },
    })

    if (!chapter || chapter.series.is18Plus) {
      return NextResponse.json(
        {
          success: false,
          message: 'Chapter tidak tersedia',
        },
        { status: 404 }
      )
    }

    const session = await getServerSession(createAuthOptions(db))
    const userId = session?.user?.id

    const [account, activeAccount] = userId
      ? await Promise.all([
          db.user.findUnique({
            where: { id: userId },
            select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
          }),
          isActiveUser(userId, db),
        ])
      : [null, false]

    const roles = account && !account.isBanned && activeAccount
      ? [account.role, ...account.userRoles.map((item) => item.role)]
      : []

    const isPrivileged = roles.some((role) => ['ADMIN', 'FOUNDER'].includes(role))

    const isOwner =
      Boolean(userId && account && !account.isBanned && activeAccount) &&
      (
        chapter.series.ownerId === userId ||
        chapter.series.creator?.userId === userId
      )

    if (
      (!chapter.isPublished || !chapter.series.published) &&
      !isOwner &&
      !isPrivileged
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Chapter tidak tersedia',
        },
        { status: 404 }
      )
    }

    const coinPrice = Number(chapter.coinPrice || 0)
    const requiresUnlock =
      Boolean(chapter.isPremium || chapter.isLocked) &&
      coinPrice > 0

    if (requiresUnlock && !isOwner && !isPrivileged) {
      if (!userId || !account || account.isBanned || !activeAccount) {
        return NextResponse.json(
          {
            success: false,
            message: 'Masuk ke akun untuk membuka chapter Premium',
          },
          { status: 401 }
        )
      }

      const entitlement = await db.chapterEntitlement.findUnique({
        where: {
          userId_chapterId: {
            userId,
            chapterId: chapter.id,
          },
        },
        select: {
          id: true,
        },
      })

      if (!entitlement) {
        return NextResponse.json(
          {
            success: false,
            message: 'Chapter Premium belum dibuka',
          },
          { status: 403 }
        )
      }
    }

    return NextResponse.json({
      success: true,
      data: chapter,
    })
  } catch (error) {
    console.error('CHAPTER API ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil chapter',
      },
      { status: 500 }
    )
  }
  })
}
    
