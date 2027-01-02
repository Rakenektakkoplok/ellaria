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
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return privateJson({ success: false, message: 'Akun tidak dapat mengakses riwayat membaca.' }, { status: 403 })
    }

    const history = await db.readingHistory.findMany({
      where: {
        userId: session.user.id,
        series: {
          is18Plus: false,
          published: true,
        },
        chapter: {
          isPublished: true,
        },
      },
      include: {
        series: {
          select: {
            id: true,
            title: true,
            slug: true,
            cover: true,
            type: true,
            status: true,
            label: true,
          },
        },
        chapter: {
          select: {
            id: true,
            chapterNumber: true,
            title: true,
            contentType: true,
            isPremium: true,
          },
        },
      },
      orderBy: {
        lastReadAt: 'desc',
      },
      take: 10,
    })

    return privateJson({
      success: true,
      data: history,
    })
  } catch (error) {
    console.error('CONTINUE_READING_ERROR:', error)

    return privateJson(
      {
        success: false,
        message: 'Gagal mengambil continue reading',
      },
      { status: 500 }
    )
  }
  })
}
