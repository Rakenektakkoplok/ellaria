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
  content: z.string().min(1).max(2000),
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
    const data = schema.parse(body)

    const comment = await findAccessibleComment(
      data.commentId,
      session.user.id,
      [session.user.role, ...(session.user.roles ?? [])],
      db,
    )

    if (!comment) {
      return NextResponse.json(
        {
          success: false,
          message: 'Komentar tidak ditemukan',
        },
        { status: 404 }
      )
    }

    const reply = await db.commentReply.create({
      data: {
        commentId: data.commentId,
        userId: session.user.id,
        content: data.content.trim(),
      },
      include: {
        user: {
          select: {
            id: true,
            displayName: true,
            username: true,
            avatar: true,
            role: true,
            level: true,
          },
        },
      },
    })

    if (comment.userId !== session.user.id) {
      const shouldNotify = await shouldSendNotification(comment.userId, 'COMMENT_REPLY', new Date(), db)

      if (shouldNotify) {
        await db.notification.create({
          data: {
            userId: comment.userId,
            type: 'COMMENT_REPLY',
            title: 'Balasan komentar baru',
            message: `${session.user.username ?? 'Seseorang'} membalas komentar Anda`,
            data: {
              commentId: comment.id,
              replyId: reply.id,
            },
          },
        })
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Balasan berhasil dibuat',
        reply,
      },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          success: false,
          message: 'Data balasan tidak valid',
        },
        { status: 400 }
      )
    }

    console.error('COMMENT REPLY ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal membuat balasan',
      },
      { status: 500 }
    )
  }
  })
}
