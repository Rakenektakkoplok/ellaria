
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

type AccessibleCommentResult =
  | {
      ok: true
      comment: {
        id: string
        postId: string
      }
    }
  | {
      ok: false
      error: 'NOT_FOUND' | 'UNAVAILABLE'
    }

const reactionSchema = z.object({
  reaction: z.enum([
    'LIKE',
    'LOVE',
    'LAUGH',
    'WOW',
    'SAD',
    'SUPPORT',
  ]),
})

async function canAccessPost(postId: string, userId: string, db: import('@prisma/client').PrismaClient) {
  const post = await db.post.findUnique({
    where: { id: postId },
    select: {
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

async function getAccessibleComment(commentId: string, userId: string, db: import('@prisma/client').PrismaClient): Promise<AccessibleCommentResult> {
  const comment = await db.postComment.findUnique({
    where: { id: commentId },
    select: {
      id: true,
      postId: true,
    },
  })

  if (!comment) {
    return {
      ok: false,
      error: 'NOT_FOUND',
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

function accessError(error: 'NOT_FOUND' | 'UNAVAILABLE') {
  return NextResponse.json(
    {
      success: false,
      message: error === 'NOT_FOUND'
        ? 'Komentar tidak ditemukan'
        : 'Komentar tidak tersedia',
    },
    { status: error === 'NOT_FOUND' ? 404 : 403 }
  )
}

export async function POST(req: Request, { params }: Context) {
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
        { success: false, message: 'Akun tidak dapat memberi reaksi.' },
        { status: 403 }
      )
    }

    const body = await req.json()
    const data = reactionSchema.parse(body)

    const result = await getAccessibleComment(
      routeParams.commentId,
      session.user.id,
      db,
    )

    if (!result.ok) {
      return accessError(result.error)
    }

    const reaction = await db.postCommentReaction.upsert({
      where: {
        commentId_userId: {
          commentId: result.comment.id,
          userId: session.user.id,
        },
      },
      create: {
        id: randomUUID(),
        commentId: result.comment.id,
        userId: session.user.id,
        reaction: data.reaction,
      },
      update: {
        reaction: data.reaction,
      },
    })

    const counts = await db.postCommentReaction.groupBy({
      by: ['reaction'],
      where: { commentId: result.comment.id },
      _count: { reaction: true },
    })

    return NextResponse.json({
      success: true,
      reaction: reaction.reaction,
      counts: counts.map((item) => ({
        reaction: item.reaction,
        count: item._count.reaction,
      })),
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, message: 'Jenis reaksi tidak valid' },
        { status: 400 }
      )
    }

    console.error('CREATE COMMENT REACTION ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal memberikan reaksi' },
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
        { success: false, message: 'Akun tidak dapat memberi reaksi.' },
        { status: 403 }
      )
    }

    const result = await getAccessibleComment(
      routeParams.commentId,
      session.user.id,
      db,
    )

    if (!result.ok) {
      return accessError(result.error)
    }

    await db.postCommentReaction.deleteMany({
      where: {
        commentId: result.comment.id,
        userId: session.user.id,
      },
    })

    const counts = await db.postCommentReaction.groupBy({
      by: ['reaction'],
      where: { commentId: result.comment.id },
      _count: { reaction: true },
    })

    return NextResponse.json({
      success: true,
      reaction: null,
      counts: counts.map((item) => ({
        reaction: item.reaction,
        count: item._count.reaction,
      })),
    })
  } catch (error) {
    console.error('DELETE COMMENT REACTION ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal menghapus reaksi' },
      { status: 500 }
    )
  }
  })
}
    
