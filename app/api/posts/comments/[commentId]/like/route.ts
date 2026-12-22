
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { isActivePostUser } from '@/lib/posts/ensure-active-user'

type Context = {
  params: Promise<{ commentId: string }>
}

type AccessibleCommentResult =
  | { ok: true; comment: { id: string; postId: string } }
  | { ok: false; error: 'NOT_FOUND' | 'UNAVAILABLE' }

async function canAccessPost(postId: string, userId: string) {
  const post = await prisma.post.findUnique({
    where: { id: postId },
    select: {
      userId: true,
      visibility: true,
    },
  })

  if (!post) return false

  if (post.userId !== userId) {
    const block = await prisma.userBlock.findFirst({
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

  const follow = await prisma.follow.findUnique({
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

async function getAccessibleComment(
  commentId: string,
  userId: string
): Promise<AccessibleCommentResult> {
  const comment = await prisma.postComment.findUnique({
    where: { id: commentId },
    select: {
      id: true,
      postId: true,
    },
  })

  if (!comment) {
    return { ok: false, error: 'NOT_FOUND' }
  }

  const allowed = await canAccessPost(comment.postId, userId)

  if (!allowed) {
    return { ok: false, error: 'UNAVAILABLE' }
  }

  return { ok: true, comment }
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
  const routeParams = await params

  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu' },
        { status: 401 }
      )
    }

    if (!(await isActivePostUser(session.user.id))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat berinteraksi dengan komentar.' },
        { status: 403 }
      )
    }

    const result = await getAccessibleComment(
      routeParams.commentId,
      session.user.id
    )

    if (!result.ok) {
      return accessError(result.error)
    }

    await prisma.postCommentLike.upsert({
      where: {
        commentId_userId: {
          commentId: result.comment.id,
          userId: session.user.id,
        },
      },
      create: {
        commentId: result.comment.id,
        userId: session.user.id,
      },
      update: {},
    })

    const likeCount = await prisma.postCommentLike.count({
      where: { commentId: result.comment.id },
    })

    return NextResponse.json({
      success: true,
      liked: true,
      likeCount,
    })
  } catch (error) {
    console.error('LIKE POST COMMENT ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal menyukai komentar' },
      { status: 500 }
    )
  }
}

export async function DELETE(req: Request, { params }: Context) {
  const routeParams = await params

  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu' },
        { status: 401 }
      )
    }

    if (!(await isActivePostUser(session.user.id))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat berinteraksi dengan komentar.' },
        { status: 403 }
      )
    }

    const result = await getAccessibleComment(
      routeParams.commentId,
      session.user.id
    )

    if (!result.ok) {
      return accessError(result.error)
    }

    await prisma.postCommentLike.deleteMany({
      where: {
        commentId: result.comment.id,
        userId: session.user.id,
      },
    })

    const likeCount = await prisma.postCommentLike.count({
      where: { commentId: result.comment.id },
    })

    return NextResponse.json({
      success: true,
      liked: false,
      likeCount,
    })
  } catch (error) {
    console.error('UNLIKE POST COMMENT ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal membatalkan suka' },
      { status: 500 }
    )
  }
}
    
