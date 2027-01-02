
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { randomUUID } from 'crypto'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActivePostUser } from '@/lib/posts/ensure-active-user'

type Context = {
  params: Promise<{ commentId: string }>
}

type OwnedCommentResult =
  | {
      ok: true
      comment: {
        id: string
        userId: string
        postId: string
      }
    }
  | {
      ok: false
      error: 'NOT_FOUND' | 'FORBIDDEN' | 'UNAVAILABLE'
    }

const userSelect = {
  id: true,
  username: true,
  displayName: true,
  avatar: true,
  role: true,
  level: true,
}

const mediaSchema = z.object({
  type: z.enum(['IMAGE', 'GIF', 'STICKER', 'VIDEO']),
  url: z.string().url().max(2048).refine(
    (value) => {
      try {
        return new URL(value).protocol === 'https:'
      } catch {
        return false
      }
    },
    { message: 'URL media harus menggunakan HTTPS' }
  ),
  altText: z.string().max(300).optional().nullable(),
  width: z.number().int().positive().max(10000).optional().nullable(),
  height: z.number().int().positive().max(10000).optional().nullable(),
  duration: z.number().int().min(0).max(60000).optional().nullable(),
})

const updateSchema = z.object({
  content: z.string().trim().max(2000).default(''),
  media: z.array(mediaSchema).max(4).default([]),
  mentions: z.array(z.string().cuid()).max(20).default([]),
}).refine(
  (data) => data.content.length > 0 || data.media.length > 0,
  { message: 'Komentar harus berisi teks atau media' }
)

async function canAccessPost(postId: string, userId: string, db: import('@prisma/client').PrismaClient) {
  const post = await db.post.findUnique({
    where: { id: postId },
    select: {
      id: true,
      userId: true,
      visibility: true,
    },
  })

  if (!post) return false

  if (post.userId !== userId) {
    const block = await db.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: userId, blockedId: post.userId },
          { blockerId: post.userId, blockedId: userId },
        ],
      },
      select: { id: true },
    })

    if (block) return false
  }

  if (post.visibility === 'PUBLIC') return true
  if (post.userId === userId) return true
  if (post.visibility === 'PRIVATE') return false

  const follow = await db.follow.findUnique({
    where: {
      followerId_followingId: {
        followerId: userId,
        followingId: post.userId,
      },
    },
    select: { followerId: true },
  })

  return Boolean(follow)
}

async function getOwnedComment(commentId: string, userId: string, db: import('@prisma/client').PrismaClient): Promise<OwnedCommentResult> {
  const comment = await db.postComment.findUnique({
    where: { id: commentId },
    select: {
      id: true,
      userId: true,
      postId: true,
    },
  })

  if (!comment) {
    return {
      ok: false,
      error: 'NOT_FOUND',
    }
  }

  if (comment.userId !== userId) {
    return {
      ok: false,
      error: 'FORBIDDEN',
    }
  }

  const allowed = await canAccessPost(comment.postId, userId, db)

  if (!allowed) {
    return {
      ok: false,
      error: 'UNAVAILABLE',
    }
  }

  return {
    ok: true,
    comment,
  }
}

function ownedCommentError(
  error: 'NOT_FOUND' | 'FORBIDDEN' | 'UNAVAILABLE',
  action: 'mengedit' | 'menghapus'
) {
  const status =
    error === 'NOT_FOUND' ? 404 :
    error === 'FORBIDDEN' ? 403 : 404

  const message =
    error === 'NOT_FOUND'
      ? 'Komentar tidak ditemukan'
      : error === 'FORBIDDEN'
        ? `Kamu hanya bisa ${action} komentarmu sendiri`
        : 'Postingan tidak tersedia'

  return NextResponse.json(
    { success: false, message },
    { status }
  )
}

export async function PATCH(req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu' },
        { status: 401 }
      )
    }

    if (!(await isActivePostUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat mengubah komentar.' },
        { status: 403 }
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format data komentar tidak valid' },
        { status: 400 }
      )
    }
    const data = updateSchema.parse(body)

    const result = await getOwnedComment(
      routeParams.commentId,
      session.user.id,
      db,
    )

    if (!result.ok) {
      return ownedCommentError(result.error, 'mengedit')
    }

    const uniqueMentionIds = [...new Set(data.mentions)]

    if (uniqueMentionIds.length > 0) {
      const mentionedUsers = await db.user.findMany({
        where: { id: { in: uniqueMentionIds } },
        select: { id: true },
      })

      if (mentionedUsers.length !== uniqueMentionIds.length) {
        return NextResponse.json(
          { success: false, message: 'Pengguna yang disebutkan tidak valid' },
          { status: 400 }
        )
      }
    }

    const updated = await db.$transaction(async (tx) => {
      await tx.postCommentMedia.deleteMany({
        where: { commentId: result.comment.id },
      })

      await tx.postCommentMention.deleteMany({
        where: { commentId: result.comment.id },
      })

      return tx.postComment.update({
        where: { id: result.comment.id },
        data: {
          content: data.content,
          media: {
            create: data.media.map((item) => ({
              id: randomUUID(),
              type: item.type,
              url: item.url,
              altText: item.altText || null,
              width: item.width || null,
              height: item.height || null,
              duration: item.duration || null,
            })),
          },
          mentions: {
            create: uniqueMentionIds.map((mentionedUserId) => ({
              id: randomUUID(),
              mentionedUserId,
            })),
          },
        },
        include: {
          user: { select: userSelect },
          media: {
            orderBy: { createdAt: 'asc' },
          },
          mentions: {
            include: {
              mentionedUser: { select: userSelect },
            },
          },
          _count: {
            select: { likes: true, replies: true },
          },
        },
      })
    })

    return NextResponse.json({
      success: true,
      message: 'Komentar berhasil diperbarui',
      comment: {
        ...updated,
        isOwner: true,
      },
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, message: 'Isi komentar atau media tidak valid' },
        { status: 400 }
      )
    }

    console.error('UPDATE POST COMMENT ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal mengedit komentar' },
      { status: 500 }
    )
  }
  })
}

export async function DELETE(req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu' },
        { status: 401 }
      )
    }

    if (!(await isActivePostUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat mengubah komentar.' },
        { status: 403 }
      )
    }

    const result = await getOwnedComment(
      routeParams.commentId,
      session.user.id,
      db,
    )

    if (!result.ok) {
      return ownedCommentError(result.error, 'menghapus')
    }

    await db.postComment.delete({
      where: { id: result.comment.id },
    })

    return NextResponse.json({
      success: true,
      message: 'Komentar berhasil dihapus',
    })
  } catch (error) {
    console.error('DELETE POST COMMENT ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal menghapus komentar' },
      { status: 500 }
    )
  }
  })
}
    
