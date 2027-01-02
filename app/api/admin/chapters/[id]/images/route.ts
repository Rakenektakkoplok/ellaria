import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Prisma, Role } from '@prisma/client'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { getStorageProvider } from '@/lib/storage/provider'

type ImageRouteContext = { params: Promise<{ id: string }> }

const createImageSchema = z.object({
  storageKey: z.string().min(1).max(500),
  pageNumber: z.number().int().positive(),
  width: z.number().int().positive().optional().nullable(),
  height: z.number().int().positive().optional().nullable(),
})

const reorderImagesSchema = z.object({
  pages: z.array(z.object({
    id: z.string().min(1),
    pageNumber: z.number().int().positive(),
  })).min(1).max(500),
}).refine((value) => new Set(value.pages.map((page) => page.id)).size === value.pages.length, {
  message: 'ID halaman tidak boleh duplikat.',
}).refine((value) => new Set(value.pages.map((page) => page.pageNumber)).size === value.pages.length, {
  message: 'Nomor halaman tidak boleh duplikat.',
})

async function getAdminId(db: import('@prisma/client').PrismaClient) {
  const session = await getServerSession(createAuthOptions(db))
  if (!session?.user?.id) return null
  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, isBanned: true, userRoles: { select: { role: true } } },
  })
  const active = user ? await isActiveUser(session.user.id, db) : false
  if (!user || user.isBanned || !active) return null
  const roles = new Set<Role>([user.role, ...user.userRoles.map((item) => item.role)])
  return roles.has(Role.ADMIN) || roles.has(Role.FOUNDER) ? user.id : null
}

async function assertAdminInTransaction(tx: Prisma.TransactionClient, userId: string, chapterId: string) {
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
  })
  const roles = new Set<Role>([
    ...(user ? [user.role] : []),
    ...(user?.userRoles.map((item) => item.role) ?? []),
  ])
  if (!user || user.isBanned || (!roles.has(Role.ADMIN) && !roles.has(Role.FOUNDER))) {
    throw new Error('ADMIN_ACCESS_REVOKED')
  }

  const chapter = await tx.chapter.findUnique({
    where: { id: chapterId },
    select: { id: true, series: { select: {
      owner: { select: { role: true, userRoles: { select: { role: true } } } },
      creator: { select: { user: { select: { role: true, userRoles: { select: { role: true } } } } } },
    } } },
  })
  if (!chapter) throw new Error('CHAPTER_NOT_FOUND')
  const ownerRoles = new Set<Role>([
    ...(chapter.series.owner ? [chapter.series.owner.role] : []),
    ...(chapter.series.owner?.userRoles.map((item) => item.role) ?? []),
    ...(chapter.series.creator?.user ? [chapter.series.creator.user.role] : []),
    ...(chapter.series.creator?.user?.userRoles.map((item) => item.role) ?? []),
  ])
  if (ownerRoles.has(Role.FOUNDER) && !roles.has(Role.FOUNDER)) {
    throw new Error('FOUNDER_CONTENT_PROTECTED')
  }
}

function isOwnedChapterStorageKey(storageKey: string, userId: string, chapterId: string) {
  const scopedPrefix = `chapters/${userId}/${chapterId}/`
  if (storageKey.startsWith(scopedPrefix)) {
    const remainder = storageKey.slice(scopedPrefix.length)
    return Boolean(remainder) &&
      !remainder.includes('/') &&
      !remainder.includes('\\') &&
      !remainder.includes('..') &&
      !Array.from(remainder).some((character) => character.charCodeAt(0) < 32)
  }

  // Compatibility for files uploaded before chapter-scoped storage keys.
  const legacyPrefix = `chapters/${userId}-`
  const legacyRemainder = storageKey.startsWith(legacyPrefix)
    ? storageKey.slice(legacyPrefix.length)
    : ''
  return Boolean(legacyRemainder) &&
    !legacyRemainder.includes('/') &&
    !legacyRemainder.includes('\\') &&
    !legacyRemainder.includes('..') &&
    !Array.from(legacyRemainder).some((character) => character.charCodeAt(0) < 32)
}

async function deleteStorageIfUnused(storageKey: string, db: import('@prisma/client').PrismaClient) {
  const remaining = await db.chapterImage.findFirst({
    where: { storageKey },
    select: { id: true },
  })
  if (remaining) return
  try {
    await getStorageProvider().delete(storageKey)
  } catch (error) {
    console.error('ADMIN_CHAPTER_IMAGE_STORAGE_DELETE_ERROR:', error)
  }
}

function handleError(error: unknown, fallback: string) {
  if (error instanceof z.ZodError) {
    return NextResponse.json({ success: false, message: 'Data gambar tidak valid.', errors: error.flatten() }, { status: 400 })
  }
  if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') {
    return NextResponse.json({ success: false, message: 'Akses Admin/Founder sudah tidak tersedia.' }, { status: 403 })
  }
  if (error instanceof Error && error.message === 'CHAPTER_NOT_FOUND') {
    return NextResponse.json({ success: false, message: 'Chapter tidak ditemukan.' }, { status: 404 })
  }
  if (error instanceof Error && error.message === 'FOUNDER_CONTENT_PROTECTED') {
    return NextResponse.json({ success: false, message: 'Karya milik Founder hanya dapat dikelola Founder.' }, { status: 403 })
  }
  if (error instanceof Error && error.message === 'CHAPTER_IS_NOVEL') {
    return NextResponse.json({ success: false, message: 'Chapter novel menggunakan konten teks, bukan halaman gambar.' }, { status: 400 })
  }
  if (error instanceof Error && error.message === 'CHAPTER_IMAGE_STORAGE_KEY_INVALID') {
    return NextResponse.json({ success: false, message: 'Storage key tidak valid atau bukan milik uploader.' }, { status: 403 })
  }
  if (error instanceof Error && error.message === 'CHAPTER_IMAGE_ALREADY_USED') {
    return NextResponse.json({ success: false, message: 'File ini sudah digunakan oleh halaman lain.' }, { status: 409 })
  }
  if (error instanceof Error && error.message === 'CHAPTER_IMAGE_LIST_CHANGED') {
    return NextResponse.json({ success: false, message: 'Daftar halaman berubah. Muat ulang lalu coba lagi.' }, { status: 409 })
  }
  if (error instanceof Error && error.message === 'CHAPTER_IMAGE_NOT_FOUND') {
    return NextResponse.json({ success: false, message: 'Gambar chapter tidak ditemukan.' }, { status: 404 })
  }
  if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
    return NextResponse.json({ success: false, message: 'Nomor halaman atau file sudah digunakan. Muat ulang lalu coba lagi.' }, { status: 409 })
  }
  if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
    return NextResponse.json({ success: false, message: 'Data halaman berubah bersamaan. Muat ulang lalu coba lagi.' }, { status: 409 })
  }
  console.error('ADMIN_CHAPTER_IMAGES_ERROR:', error)
  return NextResponse.json({ success: false, message: fallback }, { status: 500 })
}

export async function GET(_req: Request, context: ImageRouteContext) {
  return withRuntimePrisma(async (db) => {
  try {
    const userId = await getAdminId(db)
    if (!userId) return NextResponse.json({ success: false, message: 'Tidak memiliki akses.' }, { status: 403 })
    const { id } = await context.params
    const chapter = await db.chapter.findUnique({ where: { id }, select: { id: true } })
    if (!chapter) return NextResponse.json({ success: false, message: 'Chapter tidak ditemukan.' }, { status: 404 })
    const images = await db.chapterImage.findMany({
      where: { chapterId: id },
      orderBy: { pageNumber: 'asc' },
      select: { id: true, pageNumber: true, storageKey: true, url: true, width: true, height: true },
    })
    return NextResponse.json({ success: true, data: images }, {
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    })
  } catch (error) {
    return handleError(error, 'Gagal mengambil gambar chapter.')
  }
  })
}
export async function POST(req: Request, context: ImageRouteContext) {
  return withRuntimePrisma(async (db) => {
  try {
    const userId = await getAdminId(db)
    if (!userId) return NextResponse.json({ success: false, message: 'Tidak memiliki akses.' }, { status: 403 })
    const { id } = await context.params
    const validated = createImageSchema.parse(await req.json())
    if (!isOwnedChapterStorageKey(validated.storageKey, userId, id)) {
      throw new Error('CHAPTER_IMAGE_STORAGE_KEY_INVALID')
    }

    const storage = getStorageProvider()
    const url = await storage.getUrl(validated.storageKey)
    const saved = await db.$transaction(async (tx) => {
      await assertAdminInTransaction(tx, userId, id)
      const chapter = await tx.chapter.findUnique({
        where: { id },
        select: { id: true, contentType: true },
      })
      if (!chapter) throw new Error('CHAPTER_NOT_FOUND')
      if (chapter.contentType.toUpperCase() === 'NOVEL') throw new Error('CHAPTER_IS_NOVEL')

      const existing = await tx.chapterImage.findUnique({
        where: { chapterId_pageNumber: { chapterId: id, pageNumber: validated.pageNumber } },
        select: { id: true, storageKey: true },
      })
      const duplicate = await tx.chapterImage.findFirst({
        where: { storageKey: validated.storageKey, ...(existing ? { id: { not: existing.id } } : {}) },
        select: { id: true },
      })
      if (duplicate) throw new Error('CHAPTER_IMAGE_ALREADY_USED')

      const image = await tx.chapterImage.upsert({
        where: { chapterId_pageNumber: { chapterId: id, pageNumber: validated.pageNumber } },
        create: {
          chapterId: id, pageNumber: validated.pageNumber, storageKey: validated.storageKey,
          url, width: validated.width ?? null, height: validated.height ?? null,
        },
        update: {
          storageKey: validated.storageKey, url,
          width: validated.width ?? null, height: validated.height ?? null,
        },
      })
      return { image, previousStorageKey: existing?.storageKey ?? null }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })

    if (saved.previousStorageKey && saved.previousStorageKey !== validated.storageKey) {
      await deleteStorageIfUnused(saved.previousStorageKey, db)
    }
    return NextResponse.json({ success: true, data: saved.image })
  } catch (error) {
    return handleError(error, 'Gagal menyimpan gambar chapter.')
  }
  })
}
export async function PATCH(req: Request, context: ImageRouteContext) {
  return withRuntimePrisma(async (db) => {
  try {
    const userId = await getAdminId(db)
    if (!userId) return NextResponse.json({ success: false, message: 'Tidak memiliki akses.' }, { status: 403 })
    const { id } = await context.params
    const body = reorderImagesSchema.parse(await req.json())

    const images = await db.$transaction(async (tx) => {
      await assertAdminInTransaction(tx, userId, id)
      const chapter = await tx.chapter.findUnique({ where: { id }, select: { id: true } })
      if (!chapter) throw new Error('CHAPTER_NOT_FOUND')
      const current = await tx.chapterImage.findMany({
        where: { chapterId: id },
        select: { id: true },
      })
      const currentIds = new Set(current.map((image) => image.id))
      if (body.pages.length !== current.length || body.pages.some((page) => !currentIds.has(page.id))) {
        throw new Error('CHAPTER_IMAGE_LIST_CHANGED')
      }

      for (let index = 0; index < body.pages.length; index++) {
        await tx.chapterImage.update({
          where: { id: body.pages[index].id },
          data: { pageNumber: -(index + 1) },
        })
      }
      for (const page of body.pages) {
        await tx.chapterImage.update({
          where: { id: page.id },
          data: { pageNumber: page.pageNumber },
        })
      }
      return tx.chapterImage.findMany({
        where: { chapterId: id },
        orderBy: { pageNumber: 'asc' },
        select: { id: true, pageNumber: true, storageKey: true, url: true, width: true, height: true },
      })
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })

    return NextResponse.json({ success: true, data: images, message: 'Urutan halaman berhasil disimpan.' })
  } catch (error) {
    return handleError(error, 'Gagal mengubah urutan halaman chapter.')
  }
  })
}
export async function DELETE(req: Request, context: ImageRouteContext) {
  return withRuntimePrisma(async (db) => {
  try {
    const userId = await getAdminId(db)
    if (!userId) return NextResponse.json({ success: false, message: 'Tidak memiliki akses.' }, { status: 403 })
    const { id } = await context.params
    const body = z.object({
      pageNumber: z.number().int().positive().optional(),
      imageId: z.string().min(1).optional(),
      storageKey: z.string().min(1).max(500).optional(),
    }).refine((value) => Number(Boolean(value.pageNumber)) + Number(Boolean(value.imageId)) + Number(Boolean(value.storageKey)) === 1).parse(await req.json())

    if (body.storageKey) {
      if (!isOwnedChapterStorageKey(body.storageKey, userId, id)) throw new Error('CHAPTER_IMAGE_STORAGE_KEY_INVALID')
      const canDelete = await db.$transaction(async (tx) => {
        await assertAdminInTransaction(tx, userId, id)
        const chapter = await tx.chapter.findUnique({ where: { id }, select: { id: true } })
        if (!chapter) throw new Error('CHAPTER_NOT_FOUND')
        const referenced = await tx.chapterImage.findFirst({ where: { storageKey: body.storageKey }, select: { id: true } })
        return !referenced
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
      if (!canDelete) return NextResponse.json({ success: false, message: 'File sudah terhubung ke halaman.' }, { status: 409 })
      await getStorageProvider().delete(body.storageKey)
      return NextResponse.json({ success: true, message: 'File sementara berhasil dibersihkan.' })
    }

    const deleted = await db.$transaction(async (tx) => {
      await assertAdminInTransaction(tx, userId, id)
      const image = await tx.chapterImage.findFirst({
        where: {
          chapterId: id,
          ...(body.imageId ? { id: body.imageId } : { pageNumber: body.pageNumber }),
        },
        select: { id: true, storageKey: true },
      })
      if (!image) throw new Error('CHAPTER_IMAGE_NOT_FOUND')
      await tx.chapterImage.delete({ where: { id: image.id } })
      return image
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })

    await deleteStorageIfUnused(deleted.storageKey, db)
    return NextResponse.json({ success: true, message: 'Gambar chapter dihapus.' })
  } catch (error) {
    return handleError(error, 'Gagal menghapus gambar chapter.')
  }
  })
}
