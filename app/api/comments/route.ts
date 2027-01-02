import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'
import { z } from 'zod'
import { canAccessChapterDiscussion } from '@/lib/comments/access'

const createCommentSchema = z.object({
  seriesId: z.string().optional(),
  chapterId: z.string().optional(),
  content: z.string().max(2000).optional().default(''),
  mediaUrl: z.string().url().max(2048).optional().nullable(),
  mediaType: z.enum(['image']).optional().nullable(),
  isSpoiler: z.boolean().optional().default(false),
})

const commentUserSelect = {
  id: true,
  displayName: true,
  username: true,
  avatar: true,
  frames: { where: { isActive: true }, select: { frame: { select: { image: true, name: true } } }, take: 1 },
  role: true,
  userRoles: { select: { role: true } },
  level: true,
}

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const { searchParams } = new URL(req.url)
    const seriesId = searchParams.get('seriesId')
    const chapterId = searchParams.get('chapterId')

    if (!seriesId && !chapterId) {
      return NextResponse.json(
        { success: false, message: 'seriesId atau chapterId diperlukan' },
        { status: 400 }
      )
    }

    if (seriesId) {
      const series = await db.series.findUnique({
        where: { id: seriesId },
        select: { published: true, is18Plus: true },
      })

      if (!series || !series.published || series.is18Plus) {
        return NextResponse.json(
          { success: false, message: 'Komentar tidak tersedia' },
          { status: 404, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
        )
      }
    }

    if (chapterId) {
      const chapter = await db.chapter.findUnique({
        where: { id: chapterId },
        select: {
          isPublished: true,
          seriesId: true,
          series: { select: { published: true, is18Plus: true } },
        },
      })

      if (
        !chapter ||
        !chapter.isPublished ||
        !chapter.series.published ||
        chapter.series.is18Plus ||
        (seriesId && chapter.seriesId !== seriesId)
      ) {
        return NextResponse.json(
          { success: false, message: 'Komentar tidak tersedia' },
          { status: 404, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
        )
      }
    }

    if (chapterId) {
      const viewer = await getServerSession(createAuthOptions(db))
      const canViewDiscussion = await canAccessChapterDiscussion(
        chapterId,
        viewer?.user?.id,
        [viewer?.user?.role ?? '', ...(viewer?.user?.roles ?? [])],
        db,
      )

      if (!canViewDiscussion) {
        return NextResponse.json(
          { success: false, message: 'Buka chapter terlebih dahulu untuk melihat diskusi.' },
          { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
        )
      }
    }

    const comments = await db.comment.findMany({
      where: {
        ...(seriesId ? { seriesId } : {}),
        ...(chapterId ? { chapterId } : {}),
        isHidden: false,
      },
      include: {
        user: { select: commentUserSelect },
        likes: {
          select: { userId: true },
        },
        replies: {
          orderBy: { createdAt: 'asc' },
          include: {
            user: { select: commentUserSelect },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json(
      { success: true, comments },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    )
  } catch (error) {
    console.error('GET COMMENTS ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal mengambil komentar' },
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
      return NextResponse.json(
        {
          success: false,
          message: 'Silakan login terlebih dahulu',
        },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat melakukan tindakan ini.' },
        { status: 403 }
      )
    }

    const body = await req.json()
    const data = createCommentSchema.parse(body)

    if (!data.content.trim() && !data.mediaUrl) return NextResponse.json({ success: false, message: 'Tulis komentar atau lampirkan gambar.' }, { status: 400 })
    if (data.mediaUrl && (!data.mediaUrl.startsWith('https://') || data.mediaType !== 'image')) return NextResponse.json({ success: false, message: 'Lampiran gambar tidak valid.' }, { status: 400 })

    if (!data.seriesId && !data.chapterId) {
      return NextResponse.json(
        {
          success: false,
          message: 'seriesId atau chapterId diperlukan',
        },
        { status: 400 }
      )
    }

    let seriesId = data.seriesId
    let creatorId: string | null = null

    if (data.seriesId) {
      const series = await db.series.findUnique({
        where: { id: data.seriesId },
        select: {
          id: true,
          ownerId: true,
          published: true,
          is18Plus: true,
        },
      })

      if (!series || !series.published || series.is18Plus) {
        return NextResponse.json(
          { success: false, message: 'Karya tidak tersedia untuk komentar.' },
          { status: 404 }
        )
      }

      creatorId = series.ownerId
    }

    if (data.chapterId) {
      const chapter = await db.chapter.findUnique({
        where: { id: data.chapterId },
        select: {
          id: true,
          seriesId: true,
          isPublished: true,
          isPremium: true,
          isLocked: true,
          coinPrice: true,
          series: {
            select: {
              ownerId: true,
              published: true,
              is18Plus: true,
              creator: { select: { userId: true } },
            },
          },
        },
      })

      if (
        !chapter ||
        !chapter.isPublished ||
        !chapter.series.published ||
        chapter.series.is18Plus ||
        (data.seriesId && data.seriesId !== chapter.seriesId)
      ) {
        return NextResponse.json(
          { success: false, message: 'Chapter tidak tersedia untuk komentar.' },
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
          return NextResponse.json(
            { success: false, message: 'Buka chapter terlebih dahulu untuk berkomentar.' },
            { status: 403 }
          )
        }
      }

      seriesId = chapter.seriesId
      creatorId = chapter.series.ownerId
    }

    const comment = await db.comment.create({
      data: {
        userId: session.user.id,
        seriesId,
        chapterId: data.chapterId,
        content: data.content.trim(),
        mediaUrl: data.mediaUrl ?? null,
        mediaType: data.mediaUrl ? 'image' : null,
        isSpoiler: data.isSpoiler,
      },
      include: {
        user: { select: commentUserSelect },
      },
    })

    if (creatorId && creatorId !== session.user.id) {
      const shouldNotify = await shouldSendNotification(creatorId, 'COMMENT', new Date(), db)

      if (shouldNotify) {
        await db.notification.create({
          data: {
            userId: creatorId,
            type: 'COMMENT',
            title: 'Komentar baru',
            message: `${session.user.username ?? 'Seseorang'} memberikan komentar pada komik Anda`,
            data: {
              commentId: comment.id,
              seriesId,
              chapterId: data.chapterId ?? null,
            },
          },
        })
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Komentar berhasil dibuat',
        comment,
      },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          success: false,
          message: 'Komentar tidak valid',
          errors: error.flatten(),
        },
        { status: 400 }
      )
    }

    console.error('POST COMMENT ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal membuat komentar' },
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
      return NextResponse.json(
        {
          success: false,
          message: 'Silakan login terlebih dahulu',
        },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat melakukan tindakan ini.' },
        { status: 403 }
      )
    }

    const { searchParams } = new URL(req.url)
    const commentId = searchParams.get('id')

    if (!commentId) {
      return NextResponse.json(
        { success: false, message: 'ID komentar diperlukan' },
        { status: 400 }
      )
    }

    const comment = await db.comment.findUnique({
      where: { id: commentId },
      select: {
        id: true,
        userId: true,
      },
    })

    if (!comment) {
      return NextResponse.json(
        { success: false, message: 'Komentar tidak ditemukan' },
        { status: 404 }
      )
    }

    const roles = new Set([session.user.role, ...(session.user.roles ?? [])])

    const canDelete =
      comment.userId === session.user.id ||
      roles.has('ADMIN') ||
      roles.has('FOUNDER') ||
      roles.has('MODERATOR')

    if (!canDelete) {
      return NextResponse.json(
        { success: false, message: 'Tidak memiliki izin' },
        { status: 403 }
      )
    }

    await db.comment.delete({
      where: { id: commentId },
    })

    return NextResponse.json({
      success: true,
      message: 'Komentar berhasil dihapus',
    })
  } catch (error) {
    console.error('DELETE COMMENT ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal menghapus komentar' },
      { status: 500 }
    )
  }
  })
}
