
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

type Context = {
  params: Promise<{ id: string }>
}

export async function GET(_request: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))
    const userId = session?.user?.id

    if (!userId) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu.' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(userId, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat melihat daftar penonton.' },
        { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    const { searchParams } = new URL(_request.url)
    const rawLimit = searchParams.get('limit')
    const limit = rawLimit === null ? 30 : Number(rawLimit)
    const cursor = searchParams.get('cursor')?.trim()

    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      return NextResponse.json(
        { success: false, message: 'Limit harus antara 1 dan 50.' },
        { status: 400, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    const story = await db.story.findUnique({
      where: { id: routeParams.id },
      select: {
        id: true,
        userId: true,
        isArchived: true,
        expiresAt: true,
      },
    })

    if (!story || story.userId !== userId) {
      return NextResponse.json(
        { success: false, message: 'Daftar penonton tidak tersedia.' },
        { status: 404 }
      )
    }

    if (cursor) {
      const cursorView = await db.storyView.findFirst({
        where: { id: cursor, storyId: story.id },
        select: { id: true },
      })

      if (!cursorView) {
        return NextResponse.json(
          { success: false, message: 'Cursor penonton tidak valid.' },
          { status: 400, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
        )
      }
    }

    const where = { storyId: story.id, user: { isBanned: false } }
    const [views, total] = await Promise.all([
      db.storyView.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: {
          id: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              username: true,
              displayName: true,
              avatar: true,
              frames: { where: { isActive: true }, select: { frame: { select: { image: true, name: true } } }, take: 1 },
            },
          },
        },
      }),
      db.storyView.count({
        where,
      }),
    ])

    const hasMore = views.length > limit
    const items = views.slice(0, limit)

    return NextResponse.json({
      success: true,
      total,
      viewers: items,
      hasMore,
      nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null,
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('STORY VIEWERS ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal memuat daftar penonton.' },
      { status: 500 }
    )
  }
  })
}
    
