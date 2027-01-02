import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'

import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

type Context = {
  params: Promise<{
    chapterId: string
  }>
}

function privateJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers)
  headers.set('Cache-Control', 'private, no-store, max-age=0')
  return NextResponse.json(body, { ...init, headers })
}

const contentSchema = z.object({
  content: z.string().max(
    300000,
    'Isi chapter maksimal 300.000 karakter.'
  ),
})

async function getAccess(userId: string, db: import('@prisma/client').PrismaClient) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      isBanned: true,
      userRoles: {
        select: { role: true },
      },
    },
  })

  const active = await isActiveUser(userId, db)
  if (!user || user.isBanned || !active) return null

  const roles = Array.from(
    new Set([
      user.role,
      ...user.userRoles.map((item) => item.role),
    ])
  )

  return {
    allowed: roles.some((role) =>
      ['CREATOR', 'ADMIN', 'FOUNDER'].includes(role)
    ),
    admin: roles.some((role) =>
      ['ADMIN', 'FOUNDER'].includes(role)
    ),
  }
}

async function getChapter(
  chapterId: string,
  userId: string,
  admin: boolean,
  db: import('@prisma/client').PrismaClient
) {
  return db.chapter.findFirst({
    where: {
      id: chapterId,
      ...(admin
        ? {}
        : {
            series: {
              OR: [
                { ownerId: userId },
                { creator: { is: { userId } } },
              ],
            },
          }),
    },
    select: {
      id: true,
      content: true,
      wordCount: true,
      contentType: true,
      series: {
        select: {
          id: true,
          type: true,
        },
      },
    },
  })
}

export async function GET(
  _req: Request,
  { params }: Context
) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return privateJson(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const access = await getAccess(session.user.id, db)

    if (!access?.allowed) {
      return privateJson(
        { success: false, message: 'Akses ditolak.' },
        { status: 403 }
      )
    }

    const chapter = await getChapter(
      routeParams.chapterId,
      session.user.id,
      access.admin,
      db,
    )

    if (!chapter) {
      return privateJson(
        {
          success: false,
          message: 'Chapter tidak ditemukan atau akses ditolak.',
        },
        { status: 404 }
      )
    }

    const isNovel =
      String(chapter.contentType || chapter.series.type).toUpperCase() ===
      'NOVEL'

    if (!isNovel) {
      return privateJson(
        {
          success: false,
          message: 'Chapter ini bukan chapter Novel.',
        },
        { status: 409 }
      )
    }

    return privateJson({
      success: true,
      data: {
        id: chapter.id,
        content: chapter.content ?? '',
        wordCount: chapter.wordCount,
      },
    })
  } catch (error) {
    console.error('NOVEL_CONTENT_GET_ERROR:', error)

    return privateJson(
      {
        success: false,
        message: 'Gagal memuat isi Novel.',
      },
      { status: 500 }
    )
  }
  })
}

export async function PUT(
  req: Request,
  { params }: Context
) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return privateJson(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const access = await getAccess(session.user.id, db)

    if (!access?.allowed) {
      return privateJson(
        { success: false, message: 'Akses ditolak.' },
        { status: 403 }
      )
    }

    const chapter = await getChapter(
      routeParams.chapterId,
      session.user.id,
      access.admin,
      db,
    )

    if (!chapter) {
      return privateJson(
        {
          success: false,
          message: 'Chapter tidak ditemukan atau akses ditolak.',
        },
        { status: 404 }
      )
    }

    const isNovel =
      String(chapter.contentType || chapter.series.type).toUpperCase() ===
      'NOVEL'

    if (!isNovel) {
      return privateJson(
        {
          success: false,
          message: 'Chapter ini bukan chapter Novel.',
        },
        { status: 409 }
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return privateJson(
        { success: false, message: 'Format permintaan tidak valid.' },
        { status: 400 }
      )
    }

    const parsed = contentSchema.safeParse(body)

    if (!parsed.success) {
      return privateJson(
        {
          success: false,
          message:
            parsed.error.issues[0]?.message || 'Isi Novel tidak valid.',
        },
        { status: 400 }
      )
    }

    const content = parsed.data.content
    const trimmedContent = content.trim()

    const wordCount = trimmedContent
      ? trimmedContent.split(/\s+/u).length
      : 0

    const updated = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: session.user.id },
        select: {
          isBanned: true,
          role: true,
          userRoles: { select: { role: true } },
        },
      })
      const roles = actor
        ? [actor.role, ...actor.userRoles.map((item) => item.role)]
        : []
      const isAdmin = roles.some((role) => ['ADMIN', 'FOUNDER'].includes(role))
      const isFounder = roles.includes('FOUNDER')
      const canEdit = !!actor && !actor.isBanned &&
        roles.some((role) => ['CREATOR', 'ADMIN', 'FOUNDER'].includes(role))

      if (!canEdit) throw new Error('NOVEL_CONTENT_ACCESS_REVOKED')

      const currentChapter = await tx.chapter.findFirst({
        where: {
          id: routeParams.chapterId,
          ...(isAdmin
            ? {}
            : {
                series: {
                  OR: [
                    { ownerId: session.user.id },
                    { creator: { is: { userId: session.user.id } } },
                  ],
                },
              }),
        },
        select: {
          id: true,
          contentType: true,
          series: {
            select: {
              type: true,
              owner: { select: { role: true, userRoles: { select: { role: true } } } },
              creator: { select: { user: { select: { role: true, userRoles: { select: { role: true } } } } } },
            },
          },
        },
      })

      if (!currentChapter) throw new Error('NOVEL_CONTENT_ACCESS_REVOKED')
      const ownerRoles = [
        ...(currentChapter.series.owner ? [currentChapter.series.owner.role] : []),
        ...(currentChapter.series.owner?.userRoles.map((item) => item.role) ?? []),
        ...(currentChapter.series.creator?.user ? [currentChapter.series.creator.user.role] : []),
        ...(currentChapter.series.creator?.user?.userRoles.map((item) => item.role) ?? []),
      ]
      if (ownerRoles.includes('FOUNDER') && !isFounder) throw new Error('NOVEL_CONTENT_FOUNDER_PROTECTED')

      const stillNovel =
        String(currentChapter.contentType || currentChapter.series.type).toUpperCase() === 'NOVEL'
      if (!stillNovel) throw new Error('NOVEL_CONTENT_TYPE_CHANGED')

      return tx.chapter.update({
        where: { id: currentChapter.id },
        data: { content, wordCount },
        select: {
          id: true,
          content: true,
          wordCount: true,
          updatedAt: true,
        },
      })
    }, { isolationLevel: 'Serializable' })

    return privateJson({
      success: true,
      message: 'Isi Novel berhasil disimpan.',
      data: updated,
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'NOVEL_CONTENT_ACCESS_REVOKED') {
      return privateJson(
        { success: false, message: 'Akses Creator sudah tidak tersedia.' },
        { status: 403 }
      )
    }
    if (error instanceof Error && error.message === 'NOVEL_CONTENT_FOUNDER_PROTECTED') {
      return privateJson(
        { success: false, message: 'Karya milik Founder hanya dapat dikelola Founder.' },
        { status: 403 }
      )
    }
    if (error instanceof Error && error.message === 'NOVEL_CONTENT_TYPE_CHANGED') {
      return privateJson(
        { success: false, message: 'Jenis chapter berubah. Muat ulang editor.' },
        { status: 409 }
      )
    }
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2034'
    ) {
      return privateJson(
        { success: false, message: 'Isi chapter sedang diperbarui. Muat ulang lalu coba lagi.' },
        { status: 409 }
      )
    }
    console.error('NOVEL_CONTENT_UPDATE_ERROR:', error)

    return privateJson(
      {
        success: false,
        message: 'Gagal menyimpan isi Novel.',
      },
      { status: 500 }
    )
  }
  })
}
