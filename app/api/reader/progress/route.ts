
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { Prisma } from '@prisma/client'
import type { PrismaClient } from '@prisma/client'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

function privateJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers)
  headers.set('Cache-Control', 'private, no-store, max-age=0')
  return NextResponse.json(body, { ...init, headers })
}

async function getReaderAccess(
  userId: string,
  roles: string[],
  chapterId: string,
  seriesId: string,
  client: PrismaClient | Prisma.TransactionClient
) {
  const account = await client.user.findUnique({
    where: { id: userId },
    select: { isBanned: true },
  })
  if (!account || account.isBanned) {
    return { allowed: false, status: 403 }
  }

  const chapter = await client.chapter.findUnique({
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
    const entitlement = await client.chapterEntitlement.findUnique({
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

async function getAuthenticatedReader(db: PrismaClient) {
  const session = await getServerSession(createAuthOptions(db))

  if (!session?.user?.id) {
    return { error: 'Unauthorized', status: 401 }
  }

  const [user, active] = await Promise.all([
    db.user.findUnique({
      where: { id: session.user.id },
      select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
    }),
    isActiveUser(session.user.id, db),
  ])

  if (!user || user.isBanned || !active) {
    return {
      error: 'Akun tidak dapat mengakses fitur membaca',
      status: 403,
    }
  }

  const roles = Array.from(
    new Set([user.role, ...user.userRoles.map((item) => item.role)])
  )

  return {
    userId: session.user.id,
    roles,
  }
}

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const reader = await getAuthenticatedReader(db)

    if ('error' in reader) {
      return privateJson(
        { success: false, message: reader.error },
        { status: reader.status }
      )
    }

    let body: Record<string, unknown>
    try {
      const parsed: unknown = await req.json()
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Invalid JSON body')
      }
      body = parsed as Record<string, unknown>
    } catch {
      return privateJson(
        { success: false, message: 'Format JSON tidak valid' },
        { status: 400 }
      )
    }

    const seriesId = typeof body.seriesId === 'string' ? body.seriesId.trim() : ''
    const chapterId = typeof body.chapterId === 'string' ? body.chapterId.trim() : ''

    if (!seriesId || !chapterId) {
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
      chapterId,
      seriesId,
      db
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

    const rawLastPage = body.lastPage === undefined ? 0 : body.lastPage
    const rawProgress = body.progress === undefined ? 0 : body.progress

    if (
      typeof rawLastPage !== 'number' ||
      !Number.isFinite(rawLastPage) ||
      rawLastPage < 0 ||
      typeof rawProgress !== 'number' ||
      !Number.isFinite(rawProgress) ||
      rawProgress < 0 ||
      rawProgress > 100
    ) {
      return privateJson(
        { success: false, message: 'Progress tidak valid' },
        { status: 400 }
      )
    }

    const lastPage = Math.floor(rawLastPage)
    const progress = rawProgress

    const result = await db.$transaction(async (tx) => {
      const currentAccess = await getReaderAccess(
        reader.userId,
        reader.roles,
        chapterId,
        seriesId,
        tx
      )
      if (!currentAccess.allowed) {
        throw new Error(
          currentAccess.status === 403
            ? 'READING_ACCESS_REVOKED_PREMIUM'
            : 'READING_ACCESS_REVOKED'
        )
      }

      const now = new Date()
      const [existingProgress, existingHistory] = await Promise.all([
        tx.readingProgress.findUnique({
          where: {
            userId_seriesId_chapterId: {
              userId: reader.userId,
              seriesId,
              chapterId,
            },
          },
          select: { lastPage: true, progress: true },
        }),
        tx.readingHistory.findUnique({
          where: {
            userId_chapterId: {
              userId: reader.userId,
              chapterId,
            },
          },
          select: { progress: true },
        }),
      ])

      // Progress hanya bergerak maju agar request lama tidak menimpa posisi terbaru.
      const safeLastPage = Math.max(existingProgress?.lastPage ?? 0, lastPage)
      const safeProgress = Math.max(
        existingProgress?.progress ?? 0,
        existingHistory?.progress ?? 0,
        progress
      )

      const savedProgress = await tx.readingProgress.upsert({
        where: {
          userId_seriesId_chapterId: {
            userId: reader.userId,
            seriesId,
            chapterId,
          },
        },
        update: {
          lastPage: safeLastPage,
          progress: safeProgress,
          lastReadAt: now,
        },
        create: {
          userId: reader.userId,
          seriesId,
          chapterId,
          lastPage: safeLastPage,
          progress: safeProgress,
          lastReadAt: now,
        },
      })

      await tx.readingHistory.upsert({
        where: {
          userId_chapterId: {
            userId: reader.userId,
            chapterId,
          },
        },
        update: {
          seriesId,
          progress: safeProgress,
          lastReadAt: now,
        },
        create: {
          userId: reader.userId,
          seriesId,
          chapterId,
          progress: safeProgress,
          lastReadAt: now,
        },
      })

      return savedProgress
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })

    return privateJson({
      success: true,
      data: result,
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'READING_ACCESS_REVOKED_PREMIUM') {
      return privateJson(
        { success: false, message: 'Chapter Premium belum dibuka' },
        { status: 403 }
      )
    }
    if (error instanceof Error && error.message === 'READING_ACCESS_REVOKED') {
      return privateJson(
        { success: false, message: 'Chapter tidak tersedia' },
        { status: 404 }
      )
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      return privateJson(
        { success: false, message: 'Status akses berubah. Muat ulang chapter lalu coba lagi.' },
        { status: 409 }
      )
    }
    console.error('READING_PROGRESS_ERROR:', error)

    return privateJson(
      {
        success: false,
        message: 'Gagal menyimpan progress',
      },
      { status: 500 }
    )
  }
  })
}

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const reader = await getAuthenticatedReader(db)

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
      seriesId,
      db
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

    const progress = await db.readingProgress.findUnique({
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
  })
}
    
