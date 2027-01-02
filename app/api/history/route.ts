import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

function privateJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers)
  headers.set('Cache-Control', 'private, no-store, max-age=0')
  return NextResponse.json(body, { ...init, headers })
}

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return privateJson(
        {
          success: false,
          message: 'Unauthorized',
        },
        { status: 401 }
      )
    }
    if (!(await isActiveUser(session.user.id, db))) {
      return privateJson(
        { success: false, message: 'Akun tidak dapat mengakses riwayat baca.' },
        { status: 403 }
      )
    }

    const { searchParams } = new URL(req.url)
    const requestedSeriesId = searchParams.get('seriesId')
    const requestedChapterId = searchParams.get('chapterId')

    if (requestedSeriesId && requestedChapterId) {
      const chapterHistory = await db.readingHistory.findFirst({
        where: {
          userId: session.user.id,
          chapterId: requestedChapterId,
          seriesId: requestedSeriesId,
          chapter: { is: { isPublished: true } },
          series: { is: { published: true, is18Plus: false } },
        },
        select: {
          id: true,
          seriesId: true,
          chapterId: true,
          progress: true,
          lastReadAt: true,
        },
      })

      if (!chapterHistory || chapterHistory.seriesId !== requestedSeriesId) {
        return privateJson({ success: true, data: null })
      }

      return privateJson({ success: true, data: chapterHistory })
    }

    const requestedLimit = Number(searchParams.get('limit') ?? 20)
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(50, Math.max(1, Math.floor(requestedLimit)))
      : 20

    const history = await db.readingHistory.findMany({
      where: {
        userId: session.user.id,
        series: {
          is: {
            published: true,
            is18Plus: false,
          },
        },
        chapter: {
          is: {
            isPublished: true,
          },
        },
      },
      include: {
        series: {
          select: {
            id: true,
            title: true,
            slug: true,
            cover: true,
            type: true,
            status: true,
            label: true,
          },
        },
        chapter: {
          select: {
            id: true,
            chapterNumber: true,
            title: true,
            contentType: true,
          },
        },
      },
      orderBy: {
        lastReadAt: 'desc',
      },
      take: limit,
    })

    return privateJson({
      success: true,
      data: history,
    })
  } catch (error) {
    console.error('HISTORY_GET_ERROR:', error)

    return privateJson(
      {
        success: false,
        message: 'Gagal mengambil riwayat baca',
      },
      { status: 500 }
    )
  }
  })
}

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return privateJson(
        {
          success: false,
          message: 'Unauthorized',
        },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return privateJson(
        { success: false, message: 'Akun tidak dapat mengakses riwayat baca.' },
        { status: 403 }
      )
    }

    let body: {
      seriesId?: unknown
      chapterId?: unknown
      progress?: unknown
    }

    try {
      const parsedBody: unknown = await req.json()
      if (
        !parsedBody ||
        typeof parsedBody !== 'object' ||
        Array.isArray(parsedBody)
      ) {
        return privateJson(
          {
            success: false,
            message: 'Format data riwayat tidak valid',
          },
          { status: 400 }
        )
      }
      body = parsedBody as {
        seriesId?: unknown
        chapterId?: unknown
        progress?: unknown
      }
    } catch {
      return privateJson(
        {
          success: false,
          message: 'Format JSON tidak valid',
        },
        { status: 400 }
      )
    }

    const seriesId =
      typeof body.seriesId === 'string' ? body.seriesId.trim() : ''
    const chapterId =
      typeof body.chapterId === 'string' ? body.chapterId.trim() : ''

    if (!seriesId || !chapterId) {
      return privateJson(
        {
          success: false,
          message: 'seriesId dan chapterId diperlukan',
        },
        { status: 400 }
      )
    }

    if (
      body.progress !== undefined &&
      (typeof body.progress !== 'number' ||
        !Number.isFinite(body.progress) ||
        body.progress < 0 ||
        body.progress > 100)
    ) {
      return privateJson(
        {
          success: false,
          message: 'Progress harus berupa angka antara 0 dan 100',
        },
        { status: 400 }
      )
    }

    const progress =
      typeof body.progress === 'number'
        ? Math.max(0, Math.min(100, body.progress))
        : 0

    const chapter = await db.chapter.findFirst({
      where: {
        id: chapterId,
        seriesId,
        isPublished: true,
        series: {
          id: seriesId,
          published: true,
        },
      },
      select: {
        id: true,
        seriesId: true,
        isPremium: true,
        isLocked: true,
        coinPrice: true,
        series: {
          select: {
            ownerId: true,
            is18Plus: true,
            creator: { select: { userId: true } },
          },
        },
      },
    })

    if (!chapter) {
      return privateJson(
        {
          success: false,
          message: 'Chapter atau karya tidak ditemukan atau belum dipublikasikan',
        },
        { status: 404 }
      )
    }

    if (chapter.series.is18Plus) {
      return privateJson(
        { success: false, message: 'Konten ini tidak tersedia di reader umum.' },
        { status: 404 }
      )
    }

    const roles = new Set([
      session.user.role,
      ...(Array.isArray(session.user.roles) ? session.user.roles : []),
    ])
    const isPrivileged = roles.has('ADMIN') || roles.has('FOUNDER')
    const isOwner =
      chapter.series.ownerId === session.user.id ||
      chapter.series.creator?.userId === session.user.id
    const requiresUnlock =
      Boolean(chapter.isPremium || chapter.isLocked) &&
      Number(chapter.coinPrice || 0) > 0

    if (requiresUnlock && !isOwner && !isPrivileged) {
      const entitlement = await db.chapterEntitlement.findUnique({
        where: {
          userId_chapterId: {
            userId: session.user.id,
            chapterId: chapter.id,
          },
        },
        select: { id: true },
      })

      if (!entitlement) {
        return privateJson(
          { success: false, message: 'Chapter Premium belum dibuka.' },
          { status: 403 }
        )
      }
    }

    const history = await db.$transaction(async (tx) => {
      const now = new Date()

      await tx.readingHistory.upsert({
        where: {
          userId_chapterId: {
            userId: session.user.id,
            chapterId: chapter.id,
          },
        },
        update: {
          seriesId: chapter.seriesId,
          lastReadAt: now,
        },
        create: {
          userId: session.user.id,
          seriesId: chapter.seriesId,
          chapterId: chapter.id,
          progress,
          lastReadAt: now,
        },
      })

      // Simpan progres tertinggi agar request lama tidak menurunkan progres.
      await tx.readingHistory.updateMany({
        where: {
          userId: session.user.id,
          chapterId: chapter.id,
          progress: { lt: progress },
        },
        data: { progress },
      })

      return tx.readingHistory.findUnique({
        where: {
          userId_chapterId: {
            userId: session.user.id,
            chapterId: chapter.id,
          },
        },
      })
    })

    return privateJson({
      success: true,
      data: history,
    })
  } catch (error) {
    console.error('HISTORY_POST_ERROR:', error)

    return privateJson(
      {
        success: false,
        message: 'Gagal menyimpan riwayat',
      },
      { status: 500 }
    )
  }
  })
}

export async function DELETE(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return privateJson(
        {
          success: false,
          message: 'Unauthorized',
        },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return privateJson(
        { success: false, message: 'Akun tidak dapat mengakses riwayat baca.' },
        { status: 403 }
      )
    }

    const { searchParams } = new URL(req.url)
    const historyId = searchParams.get('id')?.trim() || ''
    const deleteAll = searchParams.get('all') === 'true'

    if (historyId) {
      const history = await db.readingHistory.findFirst({
        where: { id: historyId, userId: session.user.id },
        select: { chapterId: true },
      })

      if (!history) {
        return privateJson(
          { success: false, message: 'Riwayat tidak ditemukan' },
          { status: 404 }
        )
      }

      await db.$transaction([
        db.readingHistory.deleteMany({
          where: { id: historyId, userId: session.user.id },
        }),
        db.readingProgress.deleteMany({
          where: {
            userId: session.user.id,
            chapterId: history.chapterId,
          },
        }),
      ])

      return privateJson({
        success: true,
        message: 'Riwayat dan progres chapter berhasil dihapus',
      })
    }

    if (deleteAll) {
      await db.$transaction([
        db.readingHistory.deleteMany({
          where: { userId: session.user.id },
        }),
        db.readingProgress.deleteMany({
          where: { userId: session.user.id },
        }),
      ])

      return privateJson({
        success: true,
        message: 'Seluruh riwayat dan progres membaca berhasil dihapus',
      })
    }

    return privateJson(
      {
        success: false,
        message: 'Parameter id atau all=true diperlukan',
      },
      { status: 400 }
    )
  } catch (error) {
    console.error('HISTORY_DELETE_ERROR:', error)

    return privateJson(
      {
        success: false,
        message: 'Gagal menghapus riwayat',
      },
      { status: 500 }
    )
  } catch (error) {
    console.error('HISTORY_DELETE_ERROR:', error)
    return privateJson(
      { success: false, message: 'Gagal menghapus riwayat' },
      { status: 500 }
    )
  }
  })
}
