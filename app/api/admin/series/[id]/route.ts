import { NextResponse } from 'next/server'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { z } from 'zod'
import { Role, SeriesType, SeriesStatus, ContentLabel } from '@prisma/client'
import type { PrismaClient } from '@prisma/client'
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
  releaseAt: z.string().datetime().nullable().optional(),
  genres: z.array(z.string()).optional(),
})

async function getAdminRoles(db: PrismaClient) {
  const session = await getServerSession(createAuthOptions(db))
  if (!session?.user?.id) return null

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
    },
  })

  const active = await isActiveUser(session.user.id, db)
  if (!user || user.isBanned || !active) return null

  return new Set<Role>([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ])
}

async function isAdmin(db: PrismaClient) {
  const roles = await getAdminRoles(db)
  return Boolean(
    roles &&
    (roles.has(Role.ADMIN) || roles.has(Role.FOUNDER))
  )
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  return withRuntimePrisma(async (db) => {
  const { id } = await params
  try {
    if (!(await isAdmin(db))) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const series = await db.series.findUnique({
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
  })
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  return withRuntimePrisma(async (db) => {
  const { id } = await params
  try {
    if (!(await isAdmin(db))) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format perubahan series tidak valid.' },
        { status: 400 }
      )
    }
    const validated = updateSchema.parse(body)

    const actorSession = await getServerSession(createAuthOptions(db))
    if (!actorSession?.user?.id) {
      return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    }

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
      releaseAt: seriesFields.releaseAt === undefined ? undefined : seriesFields.releaseAt === null ? null : new Date(seriesFields.releaseAt),
    }

    const uniqueGenreIds = genres ? Array.from(new Set(genres)) : null
    if (uniqueGenreIds && uniqueGenreIds.length > 30) {
      return NextResponse.json(
        { success: false, message: 'Maksimal 30 genre untuk satu series.' },
        { status: 400 }
      )
    }

    if (uniqueGenreIds) {
      const activeGenres = uniqueGenreIds.length
        ? await db.genre.findMany({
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
    }

    const series = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: actorSession.user.id },
        select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
      })
      const actorRoles = new Set<Role>([
        ...(actor ? [actor.role] : []),
        ...(actor?.userRoles.map((item) => item.role) ?? []),
      ])
      const actorIsFounder = Boolean(actor && !actor.isBanned && actorRoles.has(Role.FOUNDER))
      const actorIsAdmin = Boolean(actor && !actor.isBanned && actorRoles.has(Role.ADMIN))
      if (!actorIsFounder && !actorIsAdmin) throw new Error('ADMIN_ACCESS_REVOKED')

      const existing = await tx.series.findUnique({
        where: { id },
        include: {
          owner: { select: { role: true, userRoles: { select: { role: true } } } },
          creator: { select: { user: { select: { role: true, userRoles: { select: { role: true } } } } } },
        },
      })
      if (!existing) throw new Error('SERIES_NOT_FOUND')
      const ownerRoles = new Set<Role>([
        ...(existing.owner ? [existing.owner.role] : []),
        ...(existing.owner?.userRoles.map((item) => item.role) ?? []),
        ...(existing.creator?.user ? [existing.creator.user.role] : []),
        ...(existing.creator?.user?.userRoles.map((item) => item.role) ?? []),
      ])
      if (ownerRoles.has(Role.FOUNDER) && !actorIsFounder) throw new Error('FOUNDER_SERIES_PROTECTED')

      const updated = await tx.series.update({ where: { id }, data: seriesData })
      if (uniqueGenreIds) {
        await tx.seriesGenre.deleteMany({ where: { seriesId: id } })
        if (uniqueGenreIds.length) {
          await tx.seriesGenre.createMany({
            data: uniqueGenreIds.map((genreId) => ({ seriesId: id, genreId })),
          })
        }
      }
      await tx.auditLog.create({
        data: {
          userId: actorSession.user.id,
          action: 'SERIES_UPDATED',
          targetId: id,
          targetType: 'SERIES',
          details: {
            previous: { title: existing.title, slug: existing.slug, published: existing.published, isPremium: existing.isPremium, releaseAt: existing.releaseAt?.toISOString() ?? null },
            current: { title: updated.title, slug: updated.slug, published: updated.published, isPremium: updated.isPremium, releaseAt: updated.releaseAt?.toISOString() ?? null },
            genresChanged: Boolean(uniqueGenreIds),
          },
        },
      })
      return updated
    }, { isolationLevel: 'Serializable' })

    return NextResponse.json({
      success: true,
      data: series,
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Izin Admin/Founder sudah tidak tersedia.' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'FOUNDER_SERIES_PROTECTED') {
      return NextResponse.json({ success: false, message: 'Karya milik Founder hanya dapat dikelola Founder.' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'SERIES_NOT_FOUND') {
      return NextResponse.json({ success: false, message: 'Series tidak ditemukan.' }, { status: 404 })
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return NextResponse.json({ success: false, message: 'Data karya berubah bersamaan. Muat ulang lalu coba lagi.' }, { status: 409 })
    }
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
  })
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  return withRuntimePrisma(async (db) => {
  const { id } = await params
  try {
    const actorSession = await getServerSession(createAuthOptions(db))
    if (!actorSession?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const deletion = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: actorSession.user.id },
        select: {
          role: true,
          isBanned: true,
          userRoles: { select: { role: true } },
        },
      })
      const actorRoles = new Set<Role>([
        ...(actor ? [actor.role] : []),
        ...(actor?.userRoles.map((item) => item.role) ?? []),
      ])
      const actorIsAdmin = Boolean(
        actor &&
        !actor.isBanned &&
        (actorRoles.has(Role.ADMIN) || actorRoles.has(Role.FOUNDER))
      )
      if (!actorIsAdmin) throw new Error('ADMIN_ACCESS_REVOKED')

      const series = await tx.series.findUnique({
        where: { id },
        include: {
          chapters: { include: { images: { select: { storageKey: true } } } },
          owner: { select: { role: true, userRoles: { select: { role: true } } } },
          creator: { select: { user: { select: { role: true, userRoles: { select: { role: true } } } } } },
        },
      })

      if (!series) throw new Error('SERIES_NOT_FOUND')

      const ownerRoles = new Set<Role>([
        ...(series.owner ? [series.owner.role, ...series.owner.userRoles.map((item) => item.role)] : []),
        ...(series.creator?.user ? [series.creator.user.role] : []),
        ...(series.creator?.user?.userRoles.map((item) => item.role) ?? []),
      ])
      const ownerIsFounder = ownerRoles.has(Role.FOUNDER)
      const actorIsFounder = actorRoles.has(Role.FOUNDER)

      if (ownerIsFounder && !actorIsFounder) {
        throw new Error('FOUNDER_SERIES_PROTECTED')
      }

      const [earningsCount, entitlementCount] = await Promise.all([
        tx.creatorEarning.count({ where: { seriesId: id } }),
        tx.chapterEntitlement.count({ where: { chapter: { seriesId: id } } }),
      ])

      if (earningsCount > 0 || entitlementCount > 0) {
        throw new Error('SERIES_HAS_FINANCIAL_HISTORY')
      }

      const storageKeys = series.chapters
        .flatMap((chapter) => chapter.images.map((image) => image.storageKey))
        .filter(Boolean)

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

      // A legacy or shared key must not be removed while another chapter
      // still references it. Check after cascading this series' records.
      const uniqueStorageKeys = Array.from(new Set(storageKeys))
      const unreferencedStorageKeys: string[] = []
      for (const storageKey of uniqueStorageKeys) {
        const remainingReference = await tx.chapterImage.findFirst({
          where: { storageKey },
          select: { id: true },
        })
        if (!remainingReference) unreferencedStorageKeys.push(storageKey)
      }

      return { storageKeys: unreferencedStorageKeys }
    }, { isolationLevel: 'Serializable' })

    let storageWarning: string | null = null
    if (deletion.storageKeys.length) {
      try {
        const storage = getStorageProvider()
        const results = await Promise.allSettled(
          deletion.storageKeys.map((key) => storage.delete(key))
        )
        const failed = results.filter((result) => result.status === 'rejected').length
        if (failed) {
          storageWarning = `${failed} file halaman belum berhasil dibersihkan dari storage.`
        }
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
    if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Izin Admin sudah tidak tersedia.' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'SERIES_NOT_FOUND') {
      return NextResponse.json({ success: false, message: 'Series tidak ditemukan.' }, { status: 404 })
    }
    if (error instanceof Error && error.message === 'FOUNDER_SERIES_PROTECTED') {
      return NextResponse.json({ success: false, message: 'Tidak dapat menghapus series milik Founder.' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'SERIES_HAS_FINANCIAL_HISTORY') {
      return NextResponse.json({
        success: false,
        code: 'SERIES_HAS_FINANCIAL_HISTORY',
        message: 'Karya ini memiliki riwayat pendapatan atau chapter Premium yang sudah dibuka. Arsipkan dengan menonaktifkan publikasi agar transaksi dan akses pembaca tetap aman.',
      }, { status: 409 })
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return NextResponse.json({ success: false, message: 'Data karya atau transaksi berubah. Muat ulang lalu coba lagi.' }, { status: 409 })
    }
    console.error('ADMIN SERIES DELETE ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Internal server error' },
      { status: 500 }
    )
  }
  })
}
