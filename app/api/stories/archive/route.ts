import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'
const privateHeaders = { 'Cache-Control': 'private, no-store, max-age=0' }

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  let stage = 'SESSION'
  try {
    const session = await getServerSession(createAuthOptions(db))
    const userId = session?.user?.id
    if (!userId) return NextResponse.json({ success: false, message: 'Silakan login terlebih dahulu' }, { status: 401, headers: privateHeaders })
    if (!(await isActiveUser(userId, db))) return NextResponse.json({ success: false, message: 'Akun tidak dapat mengakses arsip Story.' }, { status: 403, headers: privateHeaders })

    const params = new URL(req.url).searchParams
    const limit = Math.min(Math.max(Number(params.get('limit')) || 30, 1), 50)
    const cursor = params.get('cursor')
    stage = 'USER_SETTINGS'
    const user = await db.user.findUnique({ where: { id: userId }, select: { storyArchiveEnabled: true } })
    if (!user) return NextResponse.json({ success: false, message: 'Akun tidak ditemukan' }, { status: 404, headers: privateHeaders })
    // The setting controls automatic archiving only. Existing and manually
    // archived stories remain visible and manageable when it is disabled.
    if (user.storyArchiveEnabled) {
      stage = 'ARCHIVE_EXPIRED_STORIES'
      await db.story.updateMany({
        where: { userId, isArchived: false, expiresAt: { lte: new Date() } },
        data: { isArchived: true },
      })
    }
    if (cursor) {
      stage = 'VALIDATE_CURSOR'
      const cursorStory = await db.story.findFirst({ where: { id: cursor, userId, isArchived: true }, select: { id: true } })
      if (!cursorStory) return NextResponse.json({ success: false, message: 'Penanda halaman arsip tidak valid.' }, { status: 400, headers: privateHeaders })
    }

    stage = 'FETCH_ARCHIVED_STORIES'
    const where = { userId, isArchived: true }
    const [rows, total] = await Promise.all([
      db.story.findMany({
        where, take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: { _count: { select: { views: true, saves: true } } },
      }),
      db.story.count({ where }),
    ])
    const hasMore = rows.length > limit
    const stories = hasMore ? rows.slice(0, limit) : rows
    const nextCursor = hasMore ? stories[stories.length - 1]?.id ?? null : null
    return NextResponse.json({ success: true, enabled: user.storyArchiveEnabled, stories, hasMore, nextCursor, total }, { headers: privateHeaders })
  } catch (error) {
    const diagnosticError = error instanceof Error ? (error.name + ': ' + error.message).slice(0, 500) : String(error).slice(0, 500)
    console.error('[GET STORY ARCHIVE ERROR]', { stage, diagnosticError })
    return NextResponse.json({ success: false, message: 'Gagal mengambil arsip Story' }, { status: 500, headers: privateHeaders })
  }
  })
}
