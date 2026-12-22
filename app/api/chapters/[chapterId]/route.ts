
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'

import { prisma } from '@/lib/db/prisma'
import { authOptions } from '@/lib/auth/auth'

type Params = {
  params: Promise<{
    chapterId: string
  }>
}

export async function GET(
  _req: Request,
  { params }: Params
) {
  const { chapterId } = await params
  try {
    const chapter = await prisma.chapter.findUnique({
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

    const session = await getServerSession(authOptions)
    const userId = session?.user?.id

    const roles = Array.isArray(session?.user?.roles)
      ? session.user.roles
      : []

    const isPrivileged =
      session?.user?.role === 'ADMIN' ||
      session?.user?.role === 'FOUNDER' ||
      roles.includes('ADMIN') ||
      roles.includes('FOUNDER')

    const isOwner =
      Boolean(userId) &&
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
      if (!userId || session?.user?.isBanned) {
        return NextResponse.json(
          {
            success: false,
            message: 'Masuk ke akun untuk membuka chapter Premium',
          },
          { status: 401 }
        )
      }

      const entitlement = await prisma.chapterEntitlement.findUnique({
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
}
    
