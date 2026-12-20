
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'

export const dynamic = 'force-dynamic'

export async function GET() {
  let stage = 'SESSION'

  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        {
          success: false,
          message: 'Silakan login terlebih dahulu',
        },
        { status: 401 }
      )
    }

    const userId = session.user.id

    stage = 'USER_SETTINGS'

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        storyArchiveEnabled: true,
      },
    })

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          message: 'Akun tidak ditemukan',
        },
        { status: 404 }
      )
    }

    if (!user.storyArchiveEnabled) {
      return NextResponse.json({
        success: true,
        enabled: false,
        stories: [],
      }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
    }

    const now = new Date()

    stage = 'ARCHIVE_EXPIRED_STORIES'

    await prisma.story.updateMany({
      where: {
        userId,
        isArchived: false,
        expiresAt: {
          lte: now,
        },
      },
      data: {
        isArchived: true,
      },
    })

    stage = 'FETCH_ARCHIVED_STORIES'

    const stories = await prisma.story.findMany({
      where: {
        userId,
        isArchived: true,
      },
      take: 60,
      orderBy: {
        createdAt: 'desc',
      },
      include: {
        _count: {
          select: {
            views: true,
            saves: true,
          },
        },
      },
    })

    return NextResponse.json({
      success: true,
      enabled: true,
      stories,
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    const diagnosticError =
      error instanceof Error
        ? `${error.name}: ${error.message}`.slice(0, 500)
        : String(error).slice(0, 500)

    console.error('[GET STORY ARCHIVE ERROR]', {
      stage,
      diagnosticError,
    })

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil arsip Story',
        diagnosticStage: stage,
        diagnosticError,
      },
      { status: 500 }
    )
  }
}
    
