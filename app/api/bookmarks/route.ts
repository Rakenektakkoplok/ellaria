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

export async function GET() {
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
        { success: false, message: 'Akun tidak dapat mengakses bookmark.' },
        { status: 403 }
      )
    }

    const bookmarks = await db.bookmark.findMany({
      where: {
        userId: session.user.id,
        series: {
          published: true,
          is18Plus: false,
        },
      },

      include: {
        series: {
          include: {
            genres: {
              include: {
                genre: true,
              },
            },
          },
        },
      },

      orderBy: {
        createdAt: 'desc',
      },
    })

    return privateJson({
      success: true,
      data: bookmarks,
    })
  } catch (error) {
    console.error('BOOKMARK_GET_ERROR:', error)

    return privateJson(
      {
        success: false,
        message: 'Gagal mengambil bookmark',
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
        { success: false, message: 'Akun tidak dapat mengakses bookmark.' },
        { status: 403 }
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return privateJson({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }

    const seriesId = body && typeof body === 'object' && 'seriesId' in body && typeof body.seriesId === 'string'
      ? body.seriesId.trim()
      : ''

    if (!seriesId) {
      return privateJson(
        {
          success: false,
          message: 'seriesId diperlukan',
        },
        { status: 400 }
      )
    }

    const series = await db.series.findFirst({
      where: {
        id: seriesId,
        published: true,
        is18Plus: false,
      },
      select: { id: true },
    })

    if (!series) {
      return privateJson(
        {
          success: false,
          message: 'Series tidak ditemukan',
        },
        { status: 404 }
      )
    }

    const existingBookmark = await db.bookmark.findUnique({
      where: {
        userId_seriesId: {
          userId: session.user.id,
          seriesId,
        },
      },
      select: { id: true },
    })

    const bookmark = await db.bookmark.upsert({
      where: {
        userId_seriesId: {
          userId: session.user.id,
          seriesId,
        },
      },

      update: {},

      create: {
        userId: session.user.id,
        seriesId,
      },
    })

    return privateJson({
      success: true,
      data: bookmark,
      created: !existingBookmark,
    })
  } catch (error) {
    console.error('BOOKMARK_POST_ERROR:', error)

    return privateJson(
      {
        success: false,
        message: 'Gagal menambahkan bookmark',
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
        { success: false, message: 'Akun tidak dapat mengakses bookmark.' },
        { status: 403 }
      )
    }

    const { searchParams } = new URL(req.url)
    const seriesId = searchParams.get('seriesId')

    if (!seriesId) {
      return privateJson(
        {
          success: false,
          message: 'seriesId diperlukan',
        },
        { status: 400 }
      )
    }

    const deleted = await db.bookmark.deleteMany({
      where: {
        userId: session.user.id,
        seriesId,
      },
    })

    return privateJson({
      success: true,
      message: 'Bookmark dihapus',
      deleted: deleted.count,
    })
  } catch (error) {
    console.error('BOOKMARK_DELETE_ERROR:', error)

    return privateJson(
      {
        success: false,
        message: 'Gagal menghapus bookmark',
      },
      { status: 500 }
    )
  }
  })
}
