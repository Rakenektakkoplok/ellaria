
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Role } from '@prisma/client'
import { z } from 'zod'

import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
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

async function getAccess(userId: string, chapterId: string) {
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

  const chapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: {
      id: true,
      series: {
        select: {
          ownerId: true,
          creator: {
            select: {
              userId: true,
            },
          },
        },
      },
    },
  })

  if (!chapter) {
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

async function deleteStorageIfUnused(storageKey: string) {
  const remainingReference = await prisma.chapterImage.findFirst({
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
  const routeParams = await params

  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const access = await getAccess(
      session.user.id,
      routeParams.chapterId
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

    const images = await prisma.chapterImage.findMany({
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
}

export async function POST(
  req: Request,
  { params }: RouteParams
) {
  const routeParams = await params

  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const access = await getAccess(
      session.user.id,
      routeParams.chapterId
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

    const existing = await prisma.chapterImage.findUnique({
      where: {
        chapterId_pageNumber: {
          chapterId: routeParams.chapterId,
          pageNumber: data.pageNumber,
        },
      },
      select: {
        id: true,
        storageKey: true,
      },
    })

    const scopedPrefix =
      `chapters/${session.user.id}/${routeParams.chapterId}/`
    const legacyPrefix = `chapters/${session.user.id}-`
    const scopedRemainder = data.storageKey.startsWith(scopedPrefix)
      ? data.storageKey.slice(scopedPrefix.length)
      : ''
    // Uploads are stored as one generated filename directly inside the
    // chapter folder. Reject nested paths and traversal-like keys even when
    // the user-controlled prefix matches the current chapter.
    const isNewScopedKey =
      Boolean(scopedRemainder) &&
      !scopedRemainder.includes('/') &&
      !scopedRemainder.includes('\\') &&
      !scopedRemainder.includes('..') &&
      !Array.from(scopedRemainder).some((character) => character.charCodeAt(0) < 32)
    const isExistingLegacyKey =
      data.storageKey.startsWith(legacyPrefix) &&
      existing?.storageKey === data.storageKey

    if (!isNewScopedKey && !isExistingLegacyKey) {
      return NextResponse.json(
        { success: false, message: 'Storage key tidak valid untuk chapter ini.' },
        { status: 400 }
      )
    }

    const duplicate = await prisma.chapterImage.findFirst({
      where: {
        storageKey: data.storageKey,
        ...(existing
          ? { id: { not: existing.id } }
          : {}),
      },
      select: {
        id: true,
      },
    })

    if (duplicate) {
      return NextResponse.json(
        {
          success: false,
          message: 'File ini sudah digunakan oleh halaman lain.',
        },
        { status: 409 }
      )
    }

    const storage = getStorageProvider()
    const url = await storage.getUrl(data.storageKey)

    const image = await prisma.chapterImage.upsert({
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

    if (
      existing &&
      existing.storageKey !== data.storageKey
    ) {
      await deleteStorageIfUnused(existing.storageKey)
    }

    return NextResponse.json({
      success: true,
      data: image,
    })
  } catch (error) {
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
}

export async function PATCH(
  req: Request,
  { params }: RouteParams
) {
  const routeParams = await params

  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 })
    }

    const access = await getAccess(session.user.id, routeParams.chapterId)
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

    const currentImages = await prisma.chapterImage.findMany({
      where: { chapterId: routeParams.chapterId },
      select: { id: true },
    })

    if (
      currentImages.length !== parsed.data.imageIds.length ||
      currentImages.some((image) => !parsed.data.imageIds.includes(image.id))
    ) {
      return NextResponse.json({ success: false, message: 'Daftar halaman berubah. Muat ulang editor lalu coba lagi.' }, { status: 409 })
    }

    await prisma.$transaction(async (tx) => {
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
    })

    const images = await prisma.chapterImage.findMany({
      where: { chapterId: routeParams.chapterId },
      orderBy: { pageNumber: 'asc' },
      select: { id: true, pageNumber: true, storageKey: true, url: true, width: true, height: true },
    })

    return NextResponse.json({ success: true, data: images, message: 'Urutan halaman berhasil disimpan.' })
  } catch (error) {
    console.error('CHAPTER_IMAGES_REORDER_ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal menyimpan urutan halaman.' }, { status: 500 })
  }
}

export async function DELETE(
  req: Request,
  { params }: RouteParams
) {
  const routeParams = await params

  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const access = await getAccess(
      session.user.id,
      routeParams.chapterId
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
      const referenced = await prisma.chapterImage.findFirst({
        where: { storageKey: validated.data.storageKey },
        select: { id: true },
      })
      if (referenced) {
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

    const image = await prisma.chapterImage.findFirst({
      where: {
        id: validated.data.imageId!,
        chapterId: routeParams.chapterId,
      },
    })

    if (!image) {
      return NextResponse.json(
        { success: false, message: 'Halaman tidak ditemukan.' },
        { status: 404 }
      )
    }

    await prisma.chapterImage.delete({
      where: { id: image.id },
    })

    await deleteStorageIfUnused(image.storageKey)

    return NextResponse.json({
      success: true,
      message: 'Halaman berhasil dihapus.',
    })
  } catch (error) {
    console.error('CHAPTER_IMAGES_DELETE_ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal menghapus halaman.',
      },
      { status: 500 }
    )
  }
}
    
