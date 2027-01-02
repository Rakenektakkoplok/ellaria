
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

function privateJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers)
  headers.set('Cache-Control', 'private, no-store, max-age=0')
  return NextResponse.json(body, { ...init, headers })
}

const updateSchema = z.object({
  storyId: z.string().min(1),
  visibility: z.enum(['PUBLIC', 'FOLLOWERS', 'PRIVATE']),
})

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return privateJson(
        { success: false, message: 'Silakan login terlebih dahulu.' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return privateJson(
        { success: false, message: 'Akun tidak dapat mengakses pengaturan privasi Story.' },
        { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    const stories = await db.story.findMany({
      where: {
        userId: session.user.id,
        isArchived: false,
        expiresAt: { gt: new Date() },
      },
      select: {
        id: true,
        mediaUrl: true,
        mediaType: true,
        caption: true,
        visibility: true,
        createdAt: true,
        expiresAt: true,
        _count: {
          select: { views: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 60,
    })

    return privateJson({
      success: true,
      stories,
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('GET STORY PRIVACY ERROR:', error)
    return privateJson(
      { success: false, message: 'Gagal mengambil pengaturan privasi Story.' },
      { status: 500 }
    )
  }
  })
}

export async function PATCH(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return privateJson(
        { success: false, message: 'Silakan login terlebih dahulu.' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return privateJson(
        { success: false, message: 'Akun tidak dapat mengubah privasi Story.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      )
    }

    let rawBody: unknown

    try {
      rawBody = await req.json()
    } catch {
      return privateJson(
        { success: false, message: 'Format permintaan tidak valid.' },
        { status: 400, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    const body = updateSchema.parse(rawBody)

    const result = await db.story.updateMany({
      where: {
        id: body.storyId,
        userId: session.user.id,
        isArchived: false,
        expiresAt: { gt: new Date() },
      },
      data: {
        visibility: body.visibility,
      },
    })

    if (result.count === 0) {
      return privateJson(
        { success: false, message: 'Story tidak ditemukan atau sudah kedaluwarsa.' },
        { status: 404 }
      )
    }

    return privateJson({
      success: true,
      message: 'Privasi Story berhasil diperbarui.',
      visibility: body.visibility,
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return privateJson(
        { success: false, message: 'Data privasi tidak valid.' },
        { status: 400 }
      )
    }

    console.error('UPDATE STORY PRIVACY ERROR:', error)
    return privateJson(
      { success: false, message: 'Gagal memperbarui privasi Story.' },
      { status: 500 }
    )
  }
  })
}
    
