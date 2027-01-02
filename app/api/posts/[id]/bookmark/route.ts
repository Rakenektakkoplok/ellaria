
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActivePostUser } from '@/lib/posts/ensure-active-user'

function privateJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers)
  headers.set('Cache-Control', 'private, no-store, max-age=0')
  return NextResponse.json(body, { ...init, headers })
}

type Context = {
  params: Promise<{ id: string }>
}

async function canAccessPost(postId: string, userId: string, db: import('@prisma/client').PrismaClient) {
  const post = await db.post.findUnique({
    where: { id: postId },
    select: {
      id: true,
      userId: true,
      visibility: true,
    },
  })

  if (!post) {
    return { allowed: false, status: 404, post: null }
  }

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

    if (block) {
      return { allowed: false, status: 403, post }
    }
  }

  if (post.userId === userId || post.visibility === 'PUBLIC') {
    return { allowed: true, status: 200, post }
  }

  if (post.visibility === 'PRIVATE') {
    return { allowed: false, status: 403, post }
  }

  const follow = await db.follow.findUnique({
    where: {
      followerId_followingId: {
        followerId: userId,
        followingId: post.userId,
      },
    },
    select: { id: true },
  })

  return {
    allowed: !!follow,
    status: follow ? 200 : 403,
    post,
  }
}

export async function POST(req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return privateJson(
        { success: false, message: 'Silakan login terlebih dahulu' },
        { status: 401 }
      )
    }

    if (!(await isActivePostUser(session.user.id, db))) {
      return privateJson(
        { success: false, message: 'Akun tidak dapat berinteraksi dengan postingan.' },
        { status: 403 }
      )
    }

    const access = await canAccessPost(routeParams.id, session.user.id, db)

    if (!access.allowed) {
      return privateJson(
        {
          success: false,
          message:
            access.status === 404
              ? 'Postingan tidak ditemukan'
              : 'Postingan tidak tersedia',
        },
        { status: access.status }
      )
    }

    await db.postBookmark.upsert({
      where: {
        postId_userId: {
          postId: routeParams.id,
          userId: session.user.id,
        },
      },
      create: {
        postId: routeParams.id,
        userId: session.user.id,
      },
      update: {},
    })

    return privateJson({
      success: true,
      bookmarked: true,
      message: 'Postingan disimpan',
    })
  } catch (error) {
    console.error('BOOKMARK POST ERROR:', error)
    return privateJson(
      { success: false, message: 'Gagal menyimpan postingan' },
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
      return privateJson(
        { success: false, message: 'Silakan login terlebih dahulu' },
        { status: 401 }
      )
    }

    if (!(await isActivePostUser(session.user.id, db))) {
      return privateJson(
        { success: false, message: 'Akun tidak dapat berinteraksi dengan postingan.' },
        { status: 403 }
      )
    }

    const access = await canAccessPost(routeParams.id, session.user.id, db)
    if (!access.allowed) {
      return privateJson(
        { success: false, message: 'Postingan tidak tersedia' },
        { status: access.status }
      )
    }

    await db.postBookmark.deleteMany({
      where: {
        postId: routeParams.id,
        userId: session.user.id,
      },
    })

    return privateJson({
      success: true,
      bookmarked: false,
      message: 'Postingan dihapus dari simpanan',
    })
  } catch (error) {
    console.error('UNBOOKMARK POST ERROR:', error)
    return privateJson(
      { success: false, message: 'Gagal menghapus simpanan' },
      { status: 500 }
    )
  }
  })
}
