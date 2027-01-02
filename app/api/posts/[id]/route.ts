
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActivePostUser } from '@/lib/posts/ensure-active-user'
function privateJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers)
  headers.set('Cache-Control', 'private, no-store, max-age=0')
  return NextResponse.json(body, { ...init, headers })
}


export const dynamic = 'force-dynamic'

type Context = {
  params: Promise<{ id: string }>
}

const updatePostSchema = z.object({
  content: z.string().max(5000).nullable().optional(),
})

const userSelect = {
  id: true,
  username: true,
  displayName: true,
  avatar: true,
  role: true,
  level: true,
}

// GET POST DETAIL
export async function GET(
  req: Request,
  { params }: Context
) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))
    const userId = session?.user?.id

    const post = await db.post.findUnique({
      where: { id: routeParams.id },
      include: {
        user: {
          select: userSelect,
        },
        _count: {
          select: {
            likes: true,
            comments: true,
          },
        },
        ...(userId
          ? {
              likes: {
                where: { userId },
                select: { id: true },
              },
              bookmarks: {
                where: { userId },
                select: { id: true },
              },
            }
          : {}),
      },
    })

    if (!post) {
      return privateJson(
        {
          success: false,
          message: 'Postingan tidak ditemukan',
        },
        { status: 404 }
      )
    }

    if (post.userId !== userId) {
      if (userId) {
        const block = await db.userBlock.findFirst({
          where: {
            OR: [
              {
                blockerId: userId,
                blockedId: post.userId,
              },
              {
                blockerId: post.userId,
                blockedId: userId,
              },
            ],
          },
          select: { id: true },
        })

        if (block) {
          return privateJson(
            {
              success: false,
              message: 'Postingan tidak tersedia',
            },
            { status: 404 }
          )
        }
      }

      if (post.visibility === 'PRIVATE') {
        return privateJson(
          {
            success: false,
            message: 'Postingan tidak tersedia',
          },
          { status: 404 }
        )
      }

      if (post.visibility === 'FOLLOWERS') {
        if (!userId) {
          return privateJson(
            {
              success: false,
              message: 'Postingan tidak tersedia',
            },
            { status: 404 }
          )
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

        if (!follow) {
          return privateJson(
            {
              success: false,
              message: 'Postingan tidak tersedia',
            },
            { status: 404 }
          )
        }
      }
    }

    return privateJson({
      success: true,
      post: {
        ...post,
        isOwner: post.userId === userId,
        isLiked:
          'likes' in post
            ? post.likes.length > 0
            : false,
        isBookmarked:
          'bookmarks' in post
            ? post.bookmarks.length > 0
            : false,
      },
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('GET POST DETAIL ERROR:', error)

    return privateJson(
      {
        success: false,
        message: 'Gagal mengambil postingan',
      },
      { status: 500 }
    )
  }
  })
}

// UPDATE OWN POST
export async function PATCH(
  req: Request,
  { params }: Context
) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return privateJson(
        {
          success: false,
          message: 'Silakan login terlebih dahulu',
        },
        { status: 401 }
      )
    }

    if (!(await isActivePostUser(session.user.id, db))) {
      return privateJson(
        { success: false, message: 'Akun tidak dapat mengubah postingan.' },
        { status: 403 }
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return privateJson(
        { success: false, message: 'Format perubahan postingan tidak valid' },
        { status: 400 }
      )
    }
    const data = updatePostSchema.parse(body)

    if (data.content === undefined) {
      return privateJson(
        {
          success: false,
          message: 'Tidak ada perubahan yang dikirim',
        },
        { status: 400 }
      )
    }

    const post = await db.post.findUnique({
      where: { id: routeParams.id },
      select: {
        id: true,
        userId: true,
        mediaUrls: true,
      },
    })

    if (!post) {
      return privateJson(
        {
          success: false,
          message: 'Postingan tidak ditemukan',
        },
        { status: 404 }
      )
    }

    if (post.userId !== session.user.id) {
      return privateJson(
        {
          success: false,
          message: 'Kamu hanya bisa mengedit postingan sendiri',
        },
        { status: 403 }
      )
    }

    const content = data.content?.trim() || null

    if (!content && post.mediaUrls.length === 0) {
      return privateJson(
        {
          success: false,
          message: 'Postingan harus memiliki tulisan atau gambar',
        },
        { status: 400 }
      )
    }

    const updatedPost = await db.post.update({
      where: { id: post.id },
      data: { content },
      include: {
        user: {
          select: userSelect,
        },
        _count: {
          select: {
            likes: true,
            comments: true,
          },
        },
      },
    })

    return privateJson({
      success: true,
      message: 'Postingan berhasil diperbarui',
      post: {
        ...updatedPost,
        isOwner: true,
        isLiked: false,
        isBookmarked: false,
      },
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return privateJson(
        {
          success: false,
          message: 'Isi postingan tidak valid',
        },
        { status: 400 }
      )
    }

    console.error('UPDATE POST ERROR:', error)

    return privateJson(
      {
        success: false,
        message: 'Gagal mengedit postingan',
      },
      { status: 500 }
    )
  }
  })
}

// DELETE OWN POST
export async function DELETE(
  req: Request,
  { params }: Context
) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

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

    if (!(await isActivePostUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat mengubah postingan.' },
        { status: 403 }
      )
    }

    const post = await db.post.findUnique({
      where: { id: routeParams.id },
      select: {
        id: true,
        userId: true,
      },
    })

    if (!post) {
      return NextResponse.json(
        {
          success: false,
          message: 'Postingan tidak ditemukan',
        },
        { status: 404 }
      )
    }

    if (post.userId !== session.user.id) {
      return NextResponse.json(
        {
          success: false,
          message: 'Kamu hanya bisa menghapus postingan sendiri',
        },
        { status: 403 }
      )
    }

    await db.post.delete({
      where: { id: post.id },
    })

    return NextResponse.json({
      success: true,
      message: 'Postingan berhasil dihapus',
    })
  } catch (error) {
    console.error('DELETE POST ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal menghapus postingan',
      },
      { status: 500 }
    )
  }
  })
}
    
