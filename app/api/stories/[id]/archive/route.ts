
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

function privateJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers)
  headers.set('Cache-Control', 'private, no-store, max-age=0')
  return NextResponse.json(body, { ...init, headers })
}

type Context = {
  params: Promise<{
    id: string
  }>
}

export async function POST(
  _req: Request,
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

    const userId = session.user.id

    if (!(await isActiveUser(userId, db))) {
      return privateJson(
        { success: false, message: 'Akun tidak dapat menerbitkan ulang Story.' },
        { status: 403 }
      )
    }

    const storyId = routeParams.id

    if (!storyId || typeof storyId !== 'string') {
      return privateJson(
        {
          success: false,
          message: 'ID Story tidak valid',
        },
        { status: 400 }
      )
    }

    const newStory = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: userId },
        select: { isBanned: true },
      })
      if (!actor || actor.isBanned) throw new Error('STORY_ARCHIVE_ACCESS_REVOKED')

      const archivedStory = await tx.story.findFirst({
        where: {
          id: storyId,
          userId,
          isArchived: true,
        },
        select: {
          mediaUrl: true,
          mediaType: true,
          caption: true,
          visibility: true,
          allowSave: true,
        },
      })

      if (!archivedStory) return null

      const now = new Date()
      const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000)

      return tx.story.create({
        data: {
          userId,
          mediaUrl: archivedStory.mediaUrl,
          mediaType: archivedStory.mediaType,
          caption: archivedStory.caption,
          visibility: archivedStory.visibility,
          allowSave: archivedStory.allowSave,
          isArchived: false,
          createdAt: now,
          expiresAt,
        },
        select: {
          id: true,
          mediaUrl: true,
          mediaType: true,
          caption: true,
          visibility: true,
          allowSave: true,
          createdAt: true,
          expiresAt: true,
        },
      })
    }, { isolationLevel: 'Serializable' })

    if (!newStory) {
      return privateJson(
        { success: false, message: 'Story tidak ditemukan dalam arsip' },
        { status: 404 }
      )
    }

    return privateJson({
      success: true,
      message: 'Story berhasil diterbitkan ulang',
      story: newStory,
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'STORY_ARCHIVE_ACCESS_REVOKED') {
      return privateJson({ success: false, message: 'Akun tidak dapat menerbitkan ulang Story.' }, { status: 403 })
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return privateJson({ success: false, message: 'Arsip Story berubah bersamaan. Muat ulang lalu coba lagi.' }, { status: 409 })
    }
    console.error('REPUBLISH ARCHIVED STORY ERROR:', error)

    return privateJson(
      {
        success: false,
        message: 'Gagal menerbitkan ulang Story',
      },
      { status: 500 }
    )
  }
  })
}

export async function PATCH(
  _req: Request,
  { params }: Context
) {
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

    const userId = session.user.id
    if (!(await isActiveUser(userId, db))) {
      return privateJson(
        { success: false, message: 'Akun tidak dapat mengelola Story.' },
        { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    const result = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: userId },
        select: { isBanned: true },
      })
      if (!actor || actor.isBanned) throw new Error('STORY_ARCHIVE_ACCESS_REVOKED')

      return tx.story.updateMany({
        where: {
          id: routeParams.id,
          userId,
          isArchived: false,
          expiresAt: { gt: new Date() },
        },
        data: { isArchived: true },
      })
    }, { isolationLevel: 'Serializable' })

    if (result.count === 0) {
      return privateJson(
        { success: false, message: 'Story aktif tidak ditemukan atau bukan milikmu.' },
        { status: 404 }
      )
    }

    return privateJson({
      success: true,
      archived: true,
      message: 'Story berhasil diarsipkan.',
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    if (error instanceof Error && error.message === 'STORY_ARCHIVE_ACCESS_REVOKED') {
      return privateJson({ success: false, message: 'Akun tidak dapat mengelola Story.' }, { status: 403 })
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return privateJson({ success: false, message: 'Story berubah bersamaan. Muat ulang lalu coba lagi.' }, { status: 409 })
    }
    console.error('ARCHIVE ACTIVE STORY ERROR:', error)
    return privateJson(
      { success: false, message: 'Gagal mengarsipkan Story.' },
      { status: 500, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    )
  }
  })
}

export async function DELETE(
  _req: Request,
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

    const userId = session.user.id

    if (!(await isActiveUser(userId, db))) {
      return privateJson(
        { success: false, message: 'Akun tidak dapat mengelola arsip Story.' },
        { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    const storyId = routeParams.id

    if (!storyId || typeof storyId !== 'string') {
      return privateJson(
        {
          success: false,
          message: 'ID Story tidak valid',
        },
        { status: 400 }
      )
    }

    const result = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: userId },
        select: { isBanned: true },
      })
      if (!actor || actor.isBanned) throw new Error('STORY_ARCHIVE_ACCESS_REVOKED')

      return tx.story.deleteMany({
        where: {
          id: storyId,
          userId,
          isArchived: true,
        },
      })
    }, { isolationLevel: 'Serializable' })

    if (result.count === 0) {
      return privateJson(
        {
          success: false,
          message: 'Story tidak ditemukan dalam arsip',
        },
        { status: 404 }
      )
    }

    return privateJson({
      success: true,
      deleted: true,
      message: 'Story berhasil dihapus secara permanen',
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'STORY_ARCHIVE_ACCESS_REVOKED') {
      return privateJson({ success: false, message: 'Akun tidak dapat mengelola arsip Story.' }, { status: 403 })
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return privateJson({ success: false, message: 'Arsip Story berubah bersamaan. Muat ulang lalu coba lagi.' }, { status: 409 })
    }
    console.error('DELETE ARCHIVED STORY ERROR:', error)

    return privateJson(
      {
        success: false,
        message: 'Gagal menghapus Story dari arsip',
      },
      { status: 500 }
    )
  }
  })
}
    
