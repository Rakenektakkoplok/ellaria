import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'
import { z } from 'zod'
import { findAccessibleComment } from '@/lib/comments/access'

const schema = z.object({
  commentId: z.string().min(1),
})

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
    const { commentId } = schema.parse(body)

    const comment = await findAccessibleComment(
      commentId,
      session.user.id,
      [session.user.role, ...(session.user.roles ?? [])],
      db,
    )

    if (!comment) {
      return NextResponse.json(
        { success: false, message: 'Komentar tidak ditemukan' },
        { status: 404 }
      )
    }

    const existingLike = await db.commentLike.findUnique({
      where: {
        userId_commentId: {
          userId: session.user.id,
          commentId,
        },
      },
    })

    if (existingLike) {
      await db.commentLike.delete({
        where: { id: existingLike.id },
      })

      const count = await db.commentLike.count({
        where: { commentId },
      })

      return NextResponse.json({
        success: true,
        liked: false,
        likes: count,
      })
    }

    await db.commentLike.create({
      data: {
        userId: session.user.id,
        commentId,
      },
    })

    if (comment.userId !== session.user.id) {
      const shouldNotify = await shouldSendNotification(comment.userId, 'COMMENT_LIKE', new Date(), db)

      if (shouldNotify) {
        await db.notification.create({
          data: {
            userId: comment.userId,
            type: 'COMMENT_LIKE',
            title: 'Komentar disukai',
            message: `${session.user.username ?? 'Seseorang'} menyukai komentar Anda`,
            data: {
              commentId: comment.id,
              likerId: session.user.id,
            },
          },
        })
      }
    }

    const count = await db.commentLike.count({
      where: { commentId },
    })

    return NextResponse.json({
      success: true,
      liked: true,
      likes: count,
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, message: 'Data tidak valid' },
        { status: 400 }
      )
    }

    console.error('COMMENT LIKE ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal memproses like' },
      { status: 500 }
    )
  }
  })
}
