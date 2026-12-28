import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { isActiveUser } from '@/lib/users/is-active-user'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { z } from 'zod'
import { Role, SeriesType, SeriesStatus, ContentLabel } from '@prisma/client'
import { getStorageProvider } from '@/lib/storage/provider'

const updateSchema = z.object({
  title: z.string().min(1).optional(),
  slug: z.string().min(1).optional(),
  alternativeTitle: z.string().optional(),
  description: z.string().optional(),
  author: z.string().optional(),
  artist: z.string().optional(),
  type: z.enum([SeriesType.MANGA, SeriesType.MANHWA, SeriesType.MANHUA, SeriesType.NOVEL, SeriesType.ONE_SHOT]).optional(),
  status: z.enum([SeriesStatus.ONGOING, SeriesStatus.COMPLETED, SeriesStatus.HIATUS]).optional(),
  label: z.enum([ContentLabel.NORMAL, ContentLabel.ADULT, ContentLabel.GORE, ContentLabel.PREMIUM]).optional(),
  cover: z.string().optional(),
  is18Plus: z.boolean().optional(),
  isPremium: z.boolean().optional(),
  published: z.boolean().optional(),
  genres: z.array(z.string()).optional(),
})

async function getAdminRoles() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return null

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
    },
  })

  const active = await isActiveUser(session.user.id)
  if (!user || user.isBanned || !active) return null

  return new Set<Role>([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ])
}

async function isAdmin() {
  const roles = await getAdminRoles()
  return Boolean(
    roles &&
    (roles.has(Role.ADMIN) || roles.has(Role.FOUNDER))
  )
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  try {
    if (!(await isAdmin())) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const series = await prisma.series.findUnique({
      where: { id: id },
      include: {
        genres: { include: { genre: true } },
        chapters: {
          orderBy: { chapterNumber: 'desc' },
          include: {
            _count: {
              select: { images: true },
            },
          },
        },
        _count: {
          select: { chapters: true, bookmarks: true },
        },
      },
    })

    if (!series) {
      return NextResponse.json(
        { success: false, message: 'Series tidak ditemukan' },
        { status: 404 }
      )
    }

    return NextResponse.json({
      success: true,
      data: series,
    })
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  try {
    if (!(await isAdmin())) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const body = await req.json()
    const validated = updateSchema.parse(body)

    const { genres, ...seriesFields } = validated
    const seriesData = {
      title: seriesFields.title,
      slug: seriesFields.slug,
      alternativeTitle: seriesFields.alternativeTitle,
      description: seriesFields.description,
      author: seriesFields.author,
      artist: seriesFields.artist,
      type: seriesFields.type,
      status: seriesFields.status,
      label: seriesFields.label,
      cover: seriesFields.cover,
      is18Plus: seriesFields.is18Plus,
      isPremium: seriesFields.isPremium,
      published: seriesFields.published,
    }

    if (genres) {
      const uniqueGenreIds = Array.from(new Set(genres))
      if (uniqueGenreIds.length > 30) {
        return NextResponse.json(
          { success: false, message: 'Maksimal 30 genre untuk satu series.' },
          { status: 400 }
        )
      }

      const activeGenres = uniqueGenreIds.length
        ? await prisma.genre.findMany({
            where: { id: { in: uniqueGenreIds }, isActive: true },
            select: { id: true },
          })
        : []

      if (activeGenres.length !== uniqueGenreIds.length) {
        return NextResponse.json(
          { success: false, message: 'Ada genre yang tidak tersedia.' },
          { status: 400 }
        )
      }

      await prisma.$transaction(async (tx) => {
        await tx.series.update({
          where: { id },
          data: seriesData,
        })
        await tx.seriesGenre.deleteMany({ where: { seriesId: id } })
        if (uniqueGenreIds.length) {
          await tx.seriesGenre.createMany({
            data: uniqueGenreIds.map((genreId) => ({ seriesId: id, genreId })),
          })
        }
      })
    } else {
      await prisma.series.update({
        where: { id },
        data: seriesData,
      })
    }

    const series = await prisma.series.findUniqueOrThrow({
      where: { id },
    })

    return NextResponse.json({
      success: true,
      data: series,
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, message: 'Input tidak valid' },
        { status: 400 }
      )
    }
    return NextResponse.json(
      { success: false, message: 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  try {
    const actorSession = await getServerSession(authOptions)
    const actorRoles = await getAdminRoles()
    if (
      !actorSession?.user?.id ||
      !actorRoles ||
      (!actorRoles.has(Role.ADMIN) &&
        !actorRoles.has(Role.FOUNDER))
    ) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const series = await prisma.series.findUnique({
      where: { id: id },
      include: {
        chapters: { include: { images: { select: { storageKey: true } } } },
        owner: {
          select: {
            role: true,
            userRoles: { select: { role: true } },
          },
        },
      },
    })

    if (!series) {
      return NextResponse.json(
        { success: false, message: 'Series tidak ditemukan' },
        { status: 404 }
      )
    }

    const ownerRoles = new Set<Role>(
      series.owner
        ? [
            series.owner.role,
            ...series.owner.userRoles.map((item) => item.role),
          ]
        : []
    )
    const ownerIsFounder = ownerRoles.has(Role.FOUNDER)
    const actorIsFounder = actorRoles.has(Role.FOUNDER)

    if (ownerIsFounder && !actorIsFounder) {
      return NextResponse.json(
        { success: false, message: 'Tidak dapat menghapus series milik Founder' },
        { status: 403 }
      )
    }

    const [earningsCount, entitlementCount] = await Promise.all([
      prisma.creatorEarning.count({ where: { seriesId: id } }),
      prisma.chapterEntitlement.count({ where: { chapter: { seriesId: id } } }),
    ])

    if (earningsCount > 0 || entitlementCount > 0) {
      return NextResponse.json(
        {
          success: false,
          code: 'SERIES_HAS_FINANCIAL_HISTORY',
          message: 'Karya ini memiliki riwayat pendapatan atau chapter Premium yang sudah dibuka. Arsipkan dengan menonaktifkan publikasi agar transaksi dan akses pembaca tetap aman.',
        },
        { status: 409 }
      )
    }

    const storageKeys = series.chapters.flatMap(chapter => chapter.images.map(image => image.storageKey)).filter(Boolean)

    await prisma.$transaction(async (tx) => {
      await tx.auditLog.create({
        data: {
          userId: actorSession.user.id,
          action: 'SERIES_DELETED',
          targetId: series.id,
          targetType: 'SERIES',
          details: {
            title: series.title,
            slug: series.slug,
            ownerId: series.ownerId,
            chapterCount: series.chapters.length,
            pageCount: storageKeys.length,
          },
        },
      })
      await tx.series.delete({ where: { id } })
    })

    let storageWarning: string | null = null
    if (storageKeys.length) {
      try {
        const storage = getStorageProvider()
        const results = await Promise.allSettled(storageKeys.map(key => storage.delete(key)))
        const failed = results.filter(result => result.status === 'rejected').length
        if (failed) storageWarning = `${failed} file halaman belum berhasil dibersihkan dari storage.`
      } catch (cleanupError) {
        console.error('SERIES STORAGE CLEANUP ERROR:', cleanupError)
        storageWarning = 'Data karya sudah dihapus, tetapi sebagian file halaman mungkin masih tersimpan di storage.'
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Karya dan data chapter berhasil dihapus.',
      warning: storageWarning,
    })
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error' },
      { status: 500 }
    )
  }
}
