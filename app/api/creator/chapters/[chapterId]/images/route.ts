
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Prisma, Role } from '@prisma/client'
import { z } from 'zod'

import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { getStorageProvider } from '@/lib/storage/provider'

type RouteParams = {
  params: Promise<{
    chapterId: string
  }>
}

const imageSchema = z.object({
  pageNumber: z.number().int().min(1),
  storageKey: z.string().min(1).max(500),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
})

async function getAccessInTransaction(
  tx: Prisma.TransactionClient,
  userId: string,
  chapterId: string
) {
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
    },
  })

  if (!user || user.isBanned) return false

  const roles = new Set<Role>([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ])
  if (!roles.has(Role.CREATOR) && !roles.has(Role.ADMIN) && !roles.has(Role.FOUNDER)) {
    return false
  }

  const chapter = await tx.chapter.findUnique({
    where: { id: chapterId },
    select: {
      series: {
        select: {
          ownerId: true,
          owner: { select: { role: true, userRoles: { select: { role: true } } } },
          creator: {
            select: {
              userId: true,
              user: { select: { role: true, userRoles: { select: { role: true } } } },
            },
          },
        },
      },
    },
  })
  if (!chapter) return false

  const ownerRoles = new Set<Role>([
    ...(chapter.series.owner ? [chapter.series.owner.role] : []),
    ...(chapter.series.owner?.userRoles.map((item) => item.role) ?? []),
    ...(chapter.series.creator?.user ? [chapter.series.creator.user.role] : []),
    ...(chapter.series.creator?.user?.userRoles.map((item) => item.role) ?? []),
  ])
  if (ownerRoles.has(Role.FOUNDER) && !roles.has(Role.FOUNDER)) return false

  return (
    roles.has(Role.ADMIN) ||
    roles.has(Role.FOUNDER) ||
    chapter.series.ownerId === userId ||
    chapter.series.creator?.userId === userId
  )
}

async function getAccess(userId: string, chapterId: string, db: import('@prisma/client').PrismaClient) {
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
  if (!user || user.isBanned || !active) {
    return { allowed: false, chapter: null }
  }

  const roles = new Set<Role>([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ])

  const canCreate =
    roles.has(Role.CREATOR) ||
    roles.has(Role.ADMIN) ||
    roles.has(Role.FOUNDER)

  if (!canCreate) {
    return { allowed: false, chapter: null }
  }

  const chapter = await db.chapter.findUnique({
    where: { id: chapterId },
    select: {
      id: true,
      series: {
        select: {
          ownerId: true,
          owner: { select: { role: true, userRoles: { select: { role: true } } } },
          creator: {
            select: {
              userId: true,
              user: { select: { role: true, userRoles: { select: { role: true } } } },
            },
          },
        },
      },
    },
  })

  if (!chapter) {
    return { allowed: false, chapter: null }
  }

  const ownerRoles = new Set<Role>([
    ...(chapter.series.owner ? [chapter.series.owner.role] : []),
    ...(chapter.series.owner?.userRoles.map((item) => item.role) ?? []),
    ...(chapter.series.creator?.user ? [chapter.series.creator.user.role] : []),
    ...(chapter.series.creator?.user?.userRoles.map((item) => item.role) ?? []),
  ])
  if (ownerRoles.has(Role.FOUNDER) && !roles.has(Role.FOUNDER)) {
    return { allowed: false, chapter: null }
  }

  const canManageAll =
    roles.has(Role.ADMIN) ||
    roles.has(Role.FOUNDER)

  const isOwner =
    chapter.series.ownerId === userId ||
    chapter.series.creator?.userId === userId

  if (!canManageAll && !isOwner) {
    return { allowed: false, chapter: null }
  }

  return { allowed: true, chapter }
}

async function deleteStorageIfUnused(storageKey: string, db: import('@prisma/client').PrismaClient) {
  const remainingReference = await db.chapterImage.findFirst({
    where: { storageKey },
    select: { id: true },
  })

  if (remainingReference) {
    return
  }

  try {
    await getStorageProvider().delete(storageKey)
  } catch (storageError) {
    console.error(
      'CHAPTER_IMAGE_STORAGE_DELETE_ERROR:',
      storageError
    )
  }
}

export async function GET(
  _req: Request,
  { params }: RouteParams
) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const access = await getAccess(
      session.user.id,
      routeParams.chapterId,
      db
    )

    if (!access.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: 'Akses ditolak atau chapter tidak ditemukan.',
        },
        { status: 403 }
      )
    }

    const images = await db.chapterImage.findMany({
      where: { chapterId: routeParams.chapterId },
      orderBy: { pageNumber: 'asc' },
      select: {
        id: true,
        pageNumber: true,
        storageKey: true,
        url: true,
        width: true,
        height: true,
      },
    })

    return NextResponse.json({
      success: true,
      data: images,
    }, {
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    })
  } catch (error) {
    console.error('CHAPTER_IMAGES_GET_ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil halaman chapter.',
      },
      { status: 500 }
    )
  }
  })
}
export async function POST(
  req: Request,
  { params }: RouteParams
) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const access = await getAccess(
      session.user.id,
      routeParams.chapterId,
      db
    )

    if (!access.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: 'Akses ditolak atau chapter tidak ditemukan.',
        },
        { status: 403 }
      )
    }

    let body: unknown

    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format permintaan tidak valid.' },
        { status: 400 }
      )
    }

    const validated = imageSchema.safeParse(body)

    if (!validated.success) {
      return NextResponse.json(
        { success: false, message: 'Data halaman tidak valid.' },
        { status: 400 }
      )
    }

    const data = validated.data

    const scopedPrefix =
      `chapters/${session.user.id}/${routeParams.chapterId}/`
    const legacyPrefix = `chapters/${session.user.id}-`
    const scopedRemainder = data.storageKey.startsWith(scopedPrefix)
      ? data.storageKey.slice(scopedPrefix.length)
      : ''
    const isNewScopedKey =
      Boolean(scopedRemainder) &&
      !scopedRemainder.includes('/') &&
      !scopedRemainder.includes('\\') &&
      !scopedRemainder.includes('..') &&
      !Array.from(scopedRemainder).some((character) => character.charCodeAt(0) < 32)

    if (!isNewScopedKey && !data.storageKey.startsWith(legacyPrefix)) {
      return NextResponse.json(
        { success: false, message: 'Storage key tidak valid untuk chapter ini.' },
        { status: 400 }
      )
    }

    const storage = getStorageProvider()
    const url = await storage.getUrl(data.storageKey)

    const saved = await db.$transaction(async (tx) => {
      const allowed = await getAccessInTransaction(
        tx,
        session.user.id,
        routeParams.chapterId
      )
      if (!allowed) throw new Error('CHAPTER_IMAGE_ACCESS_REVOKED')

      const existing = await tx.chapterImage.findUnique({
        where: {
          chapterId_pageNumber: {
            chapterId: routeParams.chapterId,
            pageNumber: data.pageNumber,
          },
        },
        select: { id: true, storageKey: true },
      })

      const isExistingLegacyKey =
        data.storageKey.startsWith(legacyPrefix) &&
        existing?.storageKey === data.storageKey
      if (!isNewScopedKey && !isExistingLegacyKey) {
        throw new Error('CHAPTER_IMAGE_STORAGE_KEY_INVALID')
      }

      const duplicate = await tx.chapterImage.findFirst({
        where: {
          storageKey: data.storageKey,
          ...(existing ? { id: { not: existing.id } } : {}),
        },
        select: { id: true },
      })
      if (duplicate) throw new Error('CHAPTER_IMAGE_ALREADY_USED')

      const image = await tx.chapterImage.upsert({
        where: {
          chapterId_pageNumber: {
            chapterId: routeParams.chapterId,
            pageNumber: data.pageNumber,
          },
        },
        create: {
          chapterId: routeParams.chapterId,
          pageNumber: data.pageNumber,
          storageKey: data.storageKey,
          url,
          width: data.width,
          height: data.height,
        },
        update: {
          storageKey: data.storageKey,
          url,
          width: data.width,
          height: data.height,
        },
      })

      return { image, previousStorageKey: existing?.storageKey ?? null }
    }, { isolationLevel: 'Serializable' })

    if (
      saved.previousStorageKey &&
      saved.previousStorageKey !== data.storageKey
    ) {
      await deleteStorageIfUnused(saved.previousStorageKey, db)
    }

    return NextResponse.json({
      success: true,
      data: saved.image,
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'CHAPTER_IMAGE_ACCESS_REVOKED') {
      return NextResponse.json(
        { success: false, message: 'Akses Creator sudah tidak tersedia.' },
        { status: 403 }
      )
    }
    if (error instanceof Error && error.message === 'CHAPTER_IMAGE_STORAGE_KEY_INVALID') {
      return NextResponse.json(
        { success: false, message: 'Storage key tidak valid untuk chapter ini.' },
        { status: 400 }
      )
    }
    if (error instanceof Error && error.message === 'CHAPTER_IMAGE_ALREADY_USED') {
      return NextResponse.json(
        { success: false, message: 'File ini sudah digunakan oleh halaman lain.' },
        { status: 409 }
      )
    }
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2034'
    ) {
      return NextResponse.json(
        { success: false, message: 'Halaman chapter sedang berubah. Muat ulang lalu coba lagi.' },
        { status: 409 }
      )
    }
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2002'
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'File ini sudah terhubung ke halaman lain.',
        },
        { status: 409 }
      )
    }

    console.error('CHAPTER_IMAGES_POST_ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal menyimpan halaman chapter.',
      },
      { status: 500 }
    )
  }
  })
}
export async function PATCH(
  req: Request,
  { params }: RouteParams
) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 })
    }

    const access = await getAccess(session.user.id, routeParams.chapterId, db)
    if (!access.allowed) {
      return NextResponse.json({ success: false, message: 'Akses ditolak atau chapter tidak ditemukan.' }, { status: 403 })
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }

    const parsed = z.object({
      imageIds: z.array(z.string().min(1)).min(1).max(500),
    }).safeParse(body)

    if (!parsed.success || new Set(parsed.data.imageIds).size !== parsed.data.imageIds.length) {
      return NextResponse.json({ success: false, message: 'Urutan halaman tidak valid.' }, { status: 400 })
    }

    const images = await db.$transaction(async (tx) => {
      const allowed = await getAccessInTransaction(
        tx,
        session.user.id,
        routeParams.chapterId
      )
      if (!allowed) throw new Error('CHAPTER_IMAGE_ACCESS_REVOKED')

      const currentImages = await tx.chapterImage.findMany({
        where: { chapterId: routeParams.chapterId },
        select: { id: true },
      })

      if (
        currentImages.length !== parsed.data.imageIds.length ||
        currentImages.some((image) => !parsed.data.imageIds.includes(image.id))
      ) {
        throw new Error('CHAPTER_IMAGE_LIST_CHANGED')
      }

      // Move every row to a temporary unique range first to avoid the
      // chapterId_pageNumber unique constraint while swapping page numbers.
      for (let index = 0; index < parsed.data.imageIds.length; index++) {
        await tx.chapterImage.update({
          where: { id: parsed.data.imageIds[index] },
          data: { pageNumber: 1000000 + index },
        })
      }

      for (let index = 0; index < parsed.data.imageIds.length; index++) {
        await tx.chapterImage.update({
          where: { id: parsed.data.imageIds[index] },
          data: { pageNumber: index + 1 },
        })
      }

      return tx.chapterImage.findMany({
        where: { chapterId: routeParams.chapterId },
        orderBy: { pageNumber: 'asc' },
        select: {
          id: true,
          pageNumber: true,
          storageKey: true,
          url: true,
          width: true,
          height: true,
        },
      })
    }, { isolationLevel: 'Serializable' })

    return NextResponse.json({
      success: true,
      data: images,
      message: 'Urutan halaman berhasil disimpan.',
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'CHAPTER_IMAGE_ACCESS_REVOKED') {
      return NextResponse.json(
        { success: false, message: 'Akses Creator sudah tidak tersedia.' },
        { status: 403 }
      )
    }
    if (error instanceof Error && error.message === 'CHAPTER_IMAGE_LIST_CHANGED') {
      return NextResponse.json(
        { success: false, message: 'Daftar halaman berubah. Muat ulang editor lalu coba lagi.' },
        { status: 409 }
      )
    }
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2034'
    ) {
      return NextResponse.json(
        { success: false, message: 'Urutan halaman sedang diperbarui. Coba lagi.' },
        { status: 409 }
      )
    }
    console.error('CHAPTER_IMAGES_REORDER_ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal menyimpan urutan halaman.' },
      { status: 500 }
    )
  }
  })
}
export async function DELETE(
  req: Request,
  { params }: RouteParams
) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const access = await getAccess(
      session.user.id,
      routeParams.chapterId,
      db
    )

    if (!access.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: 'Akses ditolak atau chapter tidak ditemukan.',
        },
        { status: 403 }
      )
    }

    let body: unknown

    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format permintaan tidak valid.' },
        { status: 400 }
      )
    }

    const validated = z.object({
      imageId: z.string().min(1).optional(),
      storageKey: z.string().min(1).max(500).optional(),
    }).refine((value) => Boolean(value.imageId) !== Boolean(value.storageKey)).safeParse(body)

    if (!validated.success) {
      return NextResponse.json(
        { success: false, message: 'ID halaman tidak valid.' },
        { status: 400 }
      )
    }

    if (validated.data.storageKey) {
      const scopedPrefix = `chapters/${session.user.id}/${routeParams.chapterId}/`
      const scopedRemainder = validated.data.storageKey.startsWith(scopedPrefix)
        ? validated.data.storageKey.slice(scopedPrefix.length)
        : ''
      const isSafeScopedKey =
        Boolean(scopedRemainder) &&
        !scopedRemainder.includes('/') &&
        !scopedRemainder.includes('\\') &&
        !scopedRemainder.includes('..') &&
        !Array.from(scopedRemainder).some((character) => character.charCodeAt(0) < 32)
      if (!isSafeScopedKey) {
        return NextResponse.json(
          { success: false, message: 'Storage key tidak valid untuk chapter ini.' },
          { status: 400 }
        )
      }

      // Only allow cleanup of an unreferenced file created for this
      // user's chapter. Never delete a file still referenced by a page.
      const canDeleteTemporaryFile = await db.$transaction(async (tx) => {
        const allowed = await getAccessInTransaction(
          tx,
          session.user.id,
          routeParams.chapterId
        )
        if (!allowed) throw new Error('CHAPTER_IMAGE_ACCESS_REVOKED')

        const referenced = await tx.chapterImage.findFirst({
          where: { storageKey: validated.data.storageKey },
          select: { id: true },
        })
        return !referenced
      }, { isolationLevel: 'Serializable' })

      if (!canDeleteTemporaryFile) {
        return NextResponse.json(
          { success: false, message: 'File sudah terhubung ke halaman.' },
          { status: 409 }
        )
      }

      await getStorageProvider().delete(validated.data.storageKey)
      return NextResponse.json({
        success: true,
        message: 'File sementara berhasil dibersihkan.',
      })
    }

    const deleted = await db.$transaction(async (tx) => {
      const allowed = await getAccessInTransaction(
        tx,
        session.user.id,
        routeParams.chapterId
      )
      if (!allowed) throw new Error('CHAPTER_IMAGE_ACCESS_REVOKED')

      const image = await tx.chapterImage.findFirst({
        where: {
          id: validated.data.imageId!,
          chapterId: routeParams.chapterId,
        },
        select: { id: true, storageKey: true },
      })

      if (!image) return null

      await tx.chapterImage.delete({ where: { id: image.id } })

      // Compact page numbers after deletion so the chapter never displays gaps.
      const remaining = await tx.chapterImage.findMany({
        where: { chapterId: routeParams.chapterId },
        orderBy: [{ pageNumber: 'asc' }, { id: 'asc' }],
        select: { id: true },
      })
      for (let index = 0; index < remaining.length; index++) {
        await tx.chapterImage.update({
          where: { id: remaining[index].id },
          data: { pageNumber: 1000000 + index },
        })
      }
      for (let index = 0; index < remaining.length; index++) {
        await tx.chapterImage.update({
          where: { id: remaining[index].id },
          data: { pageNumber: index + 1 },
        })
      }

      return image
    }, { isolationLevel: 'Serializable' })

    if (!deleted) {
      return NextResponse.json(
        { success: false, message: 'Halaman tidak ditemukan.' },
        { status: 404 }
      )
    }

    await deleteStorageIfUnused(deleted.storageKey, db)

    return NextResponse.json({
      success: true,
      message: 'Halaman berhasil dihapus.',
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'CHAPTER_IMAGE_ACCESS_REVOKED') {
      return NextResponse.json(
        { success: false, message: 'Akses Creator sudah tidak tersedia.' },
        { status: 403 }
      )
    }
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2034'
    ) {
      return NextResponse.json(
        { success: false, message: 'Data halaman sedang berubah. Muat ulang lalu coba lagi.' },
        { status: 409 }
      )
    }
    console.error('CHAPTER_IMAGES_DELETE_ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal menghapus halaman.',
      },
      { status: 500 }
    )
  }
  })
}
