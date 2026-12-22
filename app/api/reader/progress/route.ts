
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'

function privateJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers)
  headers.set('Cache-Control', 'private, no-store, max-age=0')
  return NextResponse.json(body, { ...init, headers })
}

async function getReaderAccess(
  userId: string,
  roles: string[],
  chapterId: string,
  seriesId: string
) {
  const chapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: {
      id: true,
      seriesId: true,
      isPublished: true,
      isPremium: true,
      isLocked: true,
      coinPrice: true,
      series: {
        select: {
          published: true,
          is18Plus: true,
          ownerId: true,
          creator: {
            select: { userId: true },
          },
        },
      },
    },
  })

  if (!chapter || chapter.seriesId !== seriesId || chapter.series.is18Plus) {
    return { allowed: false, status: 404 }
  }

  const isPrivileged = roles.some(role =>
    ['ADMIN', 'FOUNDER'].includes(role)
  )

  const isOwner =
    chapter.series.ownerId === userId ||
    chapter.series.creator?.userId === userId

  if (
    (!chapter.isPublished || !chapter.series.published) &&
    !isOwner &&
    !isPrivileged
  ) {
    return { allowed: false, status: 404 }
  }

  const requiresUnlock =
    Boolean(chapter.isPremium || chapter.isLocked) &&
    Number(chapter.coinPrice || 0) > 0

  if (requiresUnlock && !isOwner && !isPrivileged) {
    const entitlement = await prisma.chapterEntitlement.findUnique({
      where: {
        userId_chapterId: {
          userId,
          chapterId,
        },
      },
      select: { id: true },
    })

    if (!entitlement) {
      return { allowed: false, status: 403 }
    }
  }

  return { allowed: true, status: 200 }
}

async function getAuthenticatedReader() {
  const session = await getServerSession(authOptions)

  if (!session?.user?.id) {
    return { error: 'Unauthorized', status: 401 }
  }

  if (session.user.isBanned) {
    return {
      error: 'Akun tidak dapat mengakses fitur membaca',
      status: 403,
    }
  }

  // Role sudah bertipe Role dari session, jadi tidak perlu type predicate.
  const roles = Array.from(
    new Set([
      session.user.role,
      ...(Array.isArray(session.user.roles)
        ? session.user.roles
        : []),
    ])
  )

  return {
    userId: session.user.id,
    roles,
  }
}

export async function POST(req: Request) {
  try {
    const reader = await getAuthenticatedReader()

    if ('error' in reader) {
      return privateJson(
        { success: false, message: reader.error },
        { status: reader.status }
      )
    }

    const body = await req.json()

    if (
      typeof body.seriesId !== 'string' ||
      typeof body.chapterId !== 'string' ||
      !body.seriesId ||
      !body.chapterId
    ) {
      return privateJson(
        {
          success: false,
          message: 'seriesId dan chapterId diperlukan',
        },
        { status: 400 }
      )
    }

    const access = await getReaderAccess(
      reader.userId,
      reader.roles,
      body.chapterId,
      body.seriesId
    )

    if (!access.allowed) {
      return privateJson(
        {
          success: false,
          message:
            access.status === 403
              ? 'Chapter Premium belum dibuka'
              : 'Chapter tidak tersedia',
        },
        { status: access.status }
      )
    }

    const rawLastPage = Number(body.lastPage ?? 0)
    const rawProgress = Number(body.progress ?? 0)

    if (
      !Number.isFinite(rawLastPage) ||
      !Number.isFinite(rawProgress)
    ) {
      return privateJson(
        { success: false, message: 'Progress tidak valid' },
        { status: 400 }
      )
    }

    const lastPage = Math.max(0, Math.floor(rawLastPage))
    const progress = Math.max(0, Math.min(100, rawProgress))

    const result = await prisma.$transaction(async (tx) => {
      const progressRecord = await tx.readingProgress.upsert({
        where: {
          userId_seriesId_chapterId: {
            userId: reader.userId,
            seriesId: body.seriesId,
            chapterId: body.chapterId,
          },
        },
        update: {
          lastPage,
          progress,
          lastReadAt: new Date(),
        },
        create: {
          userId: reader.userId,
          seriesId: body.seriesId,
          chapterId: body.chapterId,
          lastPage,
          progress,
          lastReadAt: new Date(),
        },
      })

      await tx.readingHistory.upsert({
        where: {
          userId_chapterId: {
            userId: reader.userId,
            chapterId: body.chapterId,
          },
        },
        update: {
          seriesId: body.seriesId,
          progress,
          lastReadAt: new Date(),
        },
        create: {
          userId: reader.userId,
          seriesId: body.seriesId,
          chapterId: body.chapterId,
          progress,
          lastReadAt: new Date(),
        },
      })

      return progressRecord
    })

    return privateJson({
      success: true,
      data: result,
    })
  } catch (error) {
    console.error('READING_PROGRESS_ERROR:', error)

    return privateJson(
      {
        success: false,
        message: 'Gagal menyimpan progress',
      },
      { status: 500 }
    )
  }
}

export async function GET(req: Request) {
  try {
    const reader = await getAuthenticatedReader()

    if ('error' in reader) {
      return privateJson(
        { success: false, message: reader.error },
        { status: reader.status }
      )
    }

    const { searchParams } = new URL(req.url)
    const chapterId = searchParams.get('chapterId')
    const seriesId = searchParams.get('seriesId')

    if (!chapterId || !seriesId) {
      return privateJson(
        {
          success: false,
          message: 'chapterId dan seriesId diperlukan',
        },
        { status: 400 }
      )
    }

    const access = await getReaderAccess(
      reader.userId,
      reader.roles,
      chapterId,
      seriesId
    )

    if (!access.allowed) {
      return privateJson(
        {
          success: false,
          message:
            access.status === 403
              ? 'Chapter Premium belum dibuka'
              : 'Chapter tidak tersedia',
        },
        { status: access.status }
      )
    }

    const progress = await prisma.readingProgress.findUnique({
      where: {
        userId_seriesId_chapterId: {
          userId: reader.userId,
          seriesId,
          chapterId,
        },
      },
    })

    return privateJson({
      success: true,
      data: progress,
    })
  } catch (error) {
    console.error('READING_PROGRESS_GET_ERROR:', error)

    return privateJson(
      {
        success: false,
        message: 'Gagal mengambil progress',
      },
      { status: 500 }
    )
  }
}
    
