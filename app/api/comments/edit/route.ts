
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { findAccessibleComment } from '@/lib/comments/access'

const schema = z.object({
  commentId: z.string().min(1),
  content: z.string().trim().min(1).max(2000),
  isSpoiler: z.boolean().default(false),
})

export async function PATCH(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu.' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat melakukan tindakan ini.' },
        { status: 403 }
      )
    }

    const parsed = schema.safeParse(await req.json())

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, message: 'Data ulasan tidak valid.' },
        { status: 400 }
      )
    }

    const { commentId, content, isSpoiler } = parsed.data

    const comment = await findAccessibleComment(
      commentId,
      session.user.id,
      [session.user.role, ...(session.user.roles ?? [])],
      db,
    )

    if (!comment) {
      return NextResponse.json(
        { success: false, message: 'Ulasan tidak ditemukan.' },
        { status: 404 }
      )
    }

    if (comment.userId !== session.user.id) {
      return NextResponse.json(
        { success: false, message: 'Kamu hanya dapat mengedit ulasan sendiri.' },
        { status: 403 }
      )
    }

    const updated = await db.comment.update({
      where: { id: commentId },
      data: {
        content,
        isSpoiler,
      },
      select: {
        id: true,
        content: true,
        isSpoiler: true,
        updatedAt: true,
      },
    })

    return NextResponse.json({
      success: true,
      message: 'Ulasan berhasil diperbarui.',
      data: updated,
    })
  } catch (error) {
    console.error('EDIT_SERIES_REVIEW_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal memperbarui ulasan.' },
      { status: 500 }
    )
  }
  })
}
    
