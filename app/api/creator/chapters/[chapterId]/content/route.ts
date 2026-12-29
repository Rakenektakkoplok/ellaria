import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'

import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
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

async function getAccess(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      isBanned: true,
      userRoles: {
        select: { role: true },
      },
    },
  })

  const active = await isActiveUser(userId)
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
  admin: boolean
) {
  return prisma.chapter.findFirst({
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
  const routeParams = await params

  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return privateJson(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const access = await getAccess(session.user.id)

    if (!access?.allowed) {
      return privateJson(
        { success: false, message: 'Akses ditolak.' },
        { status: 403 }
      )
    }

    const chapter = await getChapter(
      routeParams.chapterId,
      session.user.id,
      access.admin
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
}

export async function PUT(
  req: Request,
  { params }: Context
) {
  const routeParams = await params

  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return privateJson(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const access = await getAccess(session.user.id)

    if (!access?.allowed) {
      return privateJson(
        { success: false, message: 'Akses ditolak.' },
        { status: 403 }
      )
    }

    const chapter = await getChapter(
      routeParams.chapterId,
      session.user.id,
      access.admin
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

    const updated = await prisma.chapter.update({
      where: { id: chapter.id },
      data: {
        content,
        wordCount,
      },
      select: {
        id: true,
        content: true,
        wordCount: true,
        updatedAt: true,
      },
    })

    return privateJson({
      success: true,
      message: 'Isi Novel berhasil disimpan.',
      data: updated,
    })
  } catch (error) {
    console.error('NOVEL_CONTENT_UPDATE_ERROR:', error)

    return privateJson(
      {
        success: false,
        message: 'Gagal menyimpan isi Novel.',
      },
      { status: 500 }
    )
  }
}
