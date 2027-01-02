
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

const DEFAULT_LIMIT = 20
const MAX_LIMIT = 50

function privateJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers)
  headers.set('Cache-Control', 'private, no-store, max-age=0')
  return NextResponse.json(body, { ...init, headers })
}

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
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

    const userId = session.user.id

    if (!(await isActiveUser(userId, db))) {
      return privateJson(
        { success: false, message: 'Akun tidak dapat mengakses daftar blokir.' },
        { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }
    const { searchParams } = new URL(req.url)

    const requestedLimit = Number(
      searchParams.get('limit') || DEFAULT_LIMIT
    )

    const limit = Number.isFinite(requestedLimit)
      ? Math.min(Math.max(Math.floor(requestedLimit), 1), MAX_LIMIT)
      : DEFAULT_LIMIT

    const cursor = searchParams.get('cursor')

    if (cursor) {
      const cursorRecord = await db.userBlock.findFirst({
        where: {
          id: cursor,
          blockerId: userId,
        },
        select: {
          id: true,
        },
      })

      if (!cursorRecord) {
        return privateJson(
          {
            success: false,
            message: 'Cursor tidak valid',
          },
          { status: 400 }
        )
      }
    }

    const [records, total] = await Promise.all([
      db.userBlock.findMany({
        where: {
          blockerId: userId,
        },
        orderBy: [
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        take: limit + 1,
        ...(cursor
          ? {
              cursor: { id: cursor },
              skip: 1,
            }
          : {}),
        select: {
          id: true,
          createdAt: true,
          blocked: {
            select: {
              id: true,
              username: true,
              displayName: true,
              avatar: true,
              role: true,
              level: true,
            },
          },
        },
      }),

      db.userBlock.count({
        where: {
          blockerId: userId,
        },
      }),
    ])

    const hasMore = records.length > limit
    const items = hasMore
      ? records.slice(0, limit)
      : records

    const nextCursor = hasMore
      ? items[items.length - 1]?.id ?? null
      : null

    return privateJson({
      success: true,
      data: items.map((record) => ({
        blockId: record.id,
        blockedAt: record.createdAt,
        user: record.blocked,
      })),
      pagination: {
        total,
        limit,
        hasMore,
        nextCursor,
      },
    })
  } catch (error) {
    console.error('GET BLOCKED USERS ERROR:', error)

    return privateJson(
      {
        success: false,
        message: 'Gagal mengambil daftar pengguna yang diblokir',
      },
      { status: 500 }
    )
  }
  })
}
    
