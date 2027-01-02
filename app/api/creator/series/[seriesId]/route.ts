
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Role, SeriesStatus, SeriesType } from '@prisma/client'
import type { PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { getStorageProvider } from '@/lib/storage/provider'

type RouteContext = {
  params: Promise<{ seriesId: string }>
}

const updateSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  alternativeTitle: z.string().trim().max(200).nullable().optional(),
  description: z.string().trim().max(10000).nullable().optional(),
  author: z.string().trim().max(120).nullable().optional(),
  artist: z.string().trim().max(120).nullable().optional(),
  type: z.nativeEnum(SeriesType).optional(),
  status: z.nativeEnum(SeriesStatus).optional(),
  cover: z.string().url().nullable().optional(),
  genres: z.array(z.string().min(1)).max(30).optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: 'Tidak ada perubahan yang dikirim.',
})

async function getAccess(userId: string, db: PrismaClient) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
    },
  })

  const active = await isActiveUser(userId, db)
  if (!user || user.isBanned || !active) return null

  const roles = Array.from(
    new Set([user.role, ...user.userRoles.map((item) => item.role)])
  )

  return {
    canManage: roles.some((role) =>
      ['CREATOR', 'ADMIN', 'FOUNDER'].includes(role)
    ),
    canManageAll: roles.some((role) =>
      ['ADMIN', 'FOUNDER'].includes(role)
    ),
  }
}

export async function GET(
  _req: Request,
  { params }: RouteContext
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

    const access = await getAccess(session.user.id, db)
    if (!access?.canManage) {
      return NextResponse.json(
        { success: false, message: 'Forbidden' },
        { status: 403 }
      )
    }

    const series = await db.series.findFirst({
      where: {
        id: routeParams.seriesId,
        ...(access.canManageAll
          ? {}
          : {
              OR: [
                { ownerId: session.user.id },
                { creator: { is: { userId: session.user.id } } },
              ],
            }),
      },
      select: {
        id: true,
        title: true,
        alternativeTitle: true,
        description: true,
        author: true,
        artist: true,
        type: true,
        status: true,
        published: true,
        cover: true,
        label: true,
        is18Plus: true,
        genres: {
          select: {
            genre: {
              select: { id: true, name: true, slug: true },
            },
          },
        },
      },
    })

    if (!series) {
      return NextResponse.json(
        { success: false, message: 'Series tidak ditemukan atau akses ditolak.' },
        { status: 404 }
      )
    }

    return NextResponse.json({
      success: true,
      data: {
        ...series,
        genres: series.genres.map((item) => item.genre),
      },
    }, {
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    })
  } catch (error) {
    console.error('CREATOR_SERIES_GET_ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal mengambil data series.' },
      { status: 500 }
    )
  }
  })
}

export async function PUT(
  req: Request,
  { params }: RouteContext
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

    const access = await getAccess(session.user.id, db)
    if (!access?.canManage) {
      return NextResponse.json(
        { success: false, message: 'Forbidden' },
        { status: 403 }
      )
    }

    const existing = await db.series.findFirst({
      where: {
        id: routeParams.seriesId,
        ...(access.canManageAll
          ? {}
          : {
              OR: [
                { ownerId: session.user.id },
                { creator: { is: { userId: session.user.id } } },
              ],
            }),
      },
      select: { id: true },
    })

    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Series tidak ditemukan atau akses ditolak.' },
        { status: 404 }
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

    const parsed = updateSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: parsed.error.issues[0]?.message || 'Input tidak valid.',
        },
        { status: 400 }
      )
    }

    const { genres, ...fields } = parsed.data
    const uniqueGenreIds = genres ? Array.from(new Set(genres)) : null

    const updateResult = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: session.user.id },
        select: {
          isBanned: true,
          role: true,
          userRoles: { select: { role: true } },
        },
      })
      const actorRoles = actor
        ? [actor.role, ...actor.userRoles.map((item) => item.role)]
        : []
      const canManageAllNow =
        !!actor &&
        !actor.isBanned &&
        actorRoles.some((role) => ['ADMIN', 'FOUNDER'].includes(role))
      const canManageNow =
        !!actor &&
        !actor.isBanned &&
        (canManageAllNow || actorRoles.includes('CREATOR'))

      if (!canManageNow) {
        return { ok: false as const, reason: 'ACCESS' as const }
      }

      const currentSeries = await tx.series.findFirst({
        where: {
          id: existing.id,
          ...(canManageAllNow
            ? {}
            : {
                OR: [
                  { ownerId: session.user.id },
                  { creator: { is: { userId: session.user.id } } },
                ],
              }),
        },
        include: {
          owner: { select: { role: true, userRoles: { select: { role: true } } } },
          creator: { select: { user: { select: { role: true, userRoles: { select: { role: true } } } } } },
        },
      })

      if (!currentSeries) {
        return { ok: false as const, reason: 'NOT_FOUND' as const }
      }
      const ownerRoles = [
        ...(currentSeries.owner ? [currentSeries.owner.role] : []),
        ...(currentSeries.owner?.userRoles.map((item) => item.role) ?? []),
        ...(currentSeries.creator?.user ? [currentSeries.creator.user.role] : []),
        ...(currentSeries.creator?.user?.userRoles.map((item) => item.role) ?? []),
      ]
      if (ownerRoles.includes('FOUNDER') && !actorRoles.includes('FOUNDER')) {
        return { ok: false as const, reason: 'FOUNDER_PROTECTED' as const }
      }

      const ratingGenreIds = uniqueGenreIds ?? (await tx.seriesGenre.findMany({ where: { seriesId: currentSeries.id }, select: { genreId: true } })).map((item) => item.genreId)
      const ratingGenres = ratingGenreIds.length ? await tx.genre.findMany({ where: { id: { in: ratingGenreIds }, isActive: true }, select: { name: true, slug: true } }) : []
      const hasSmut18PlusGenre = ratingGenres.some((genre) => {
        const value = `${genre.name} ${genre.slug}`.toLocaleLowerCase('id-ID').replace(/[^a-z0-9]+/g, '')
        return value.includes('smut') && (value.includes('18') || value.includes('adult'))
      })

      if (uniqueGenreIds) {
        const activeGenres = await tx.genre.findMany({
          where: {
            id: { in: uniqueGenreIds },
            isActive: true,
          },
          select: { id: true },
        })

        if (activeGenres.length !== uniqueGenreIds.length) {
          return { ok: false as const, reason: 'GENRES' as const }
        }

        await tx.seriesGenre.deleteMany({
          where: { seriesId: currentSeries.id },
        })

        if (uniqueGenreIds.length) {
          await tx.seriesGenre.createMany({
            data: uniqueGenreIds.map((genreId) => ({
              seriesId: currentSeries.id,
              genreId,
            })),
          })
        }
      }

      await tx.series.update({
        where: { id: currentSeries.id },
        data: {
          ...fields,
          ...(hasSmut18PlusGenre ? { is18Plus: true, label: 'ADULT' as const } : {}),
        },
      })

      return { ok: true as const }
    }, { isolationLevel: 'Serializable' })

    if (!updateResult.ok) {
      if (updateResult.reason === 'ACCESS') {
        return NextResponse.json(
          { success: false, message: 'Akses Creator sudah tidak tersedia.' },
          { status: 403 }
        )
      }
      if (updateResult.reason === 'FOUNDER_PROTECTED') {
        return NextResponse.json(
          { success: false, message: 'Karya milik Founder hanya dapat dikelola Founder.' },
          { status: 403 }
        )
      }
      if (updateResult.reason === 'GENRES') {
        return NextResponse.json(
          { success: false, message: 'Ada genre yang tidak tersedia.' },
          { status: 400 }
        )
      }
      return NextResponse.json(
        { success: false, message: 'Series tidak ditemukan atau akses ditolak.' },
        { status: 404 }
      )
    }

    const updated = await db.series.findUnique({
      where: { id: existing.id },
      select: {
        id: true,
        title: true,
        alternativeTitle: true,
        description: true,
        author: true,
        artist: true,
        type: true,
        status: true,
        published: true,
        cover: true,
        label: true,
        is18Plus: true,
        genres: {
          select: {
            genre: {
              select: { id: true, name: true, slug: true },
            },
          },
        },
      },
    })

    return NextResponse.json({
      success: true,
      message: 'Pengaturan series berhasil diperbarui.',
      data: updated
        ? {
            ...updated,
            genres: updated.genres.map((item) => item.genre),
          }
        : null,
    }, {
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    })
  } catch (error) {
    console.error('CREATOR_SERIES_UPDATE_ERROR:', error)

    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2034'
    ) {
      return NextResponse.json(
        { success: false, message: 'Series sedang diperbarui. Muat ulang lalu coba lagi.' },
        { status: 409 }
      )
    }

    return NextResponse.json(
      { success: false, message: 'Gagal memperbarui series.' },
      { status: 500 }
    )
  }
  })
}
    


export async function DELETE(
  _req: Request,
  { params }: RouteContext
) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, message: 'Silakan login terlebih dahulu.' }, { status: 401 })
    }

    const access = await getAccess(session.user.id, db)
    if (!access?.canManage) {
      return NextResponse.json({ success: false, message: 'Akses Creator diperlukan.' }, { status: 403 })
    }

    const series = await db.series.findFirst({
      where: {
        id: routeParams.seriesId,
        ...(access.canManageAll
          ? {}
          : {
              OR: [
                { ownerId: session.user.id },
                { creator: { is: { userId: session.user.id } } },
              ],
            }),
      },
      include: {
        chapters: { include: { images: { select: { storageKey: true } } } },
        owner: { select: { role: true, userRoles: { select: { role: true } } } },
        creator: { select: { user: { select: { role: true, userRoles: { select: { role: true } } } } } },
      },
    })
    if (!series) {
      return NextResponse.json({ success: false, message: 'Series tidak ditemukan atau akses ditolak.' }, { status: 404 })
    }

    const ownerRoles = new Set<Role>([
      ...(series.owner ? [series.owner.role, ...series.owner.userRoles.map((item) => item.role)] : []),
      ...(series.creator?.user ? [series.creator.user.role] : []),
      ...(series.creator?.user?.userRoles.map((item) => item.role) ?? []),
    ])
    const actor = await db.user.findUnique({
      where: { id: session.user.id },
      select: { role: true, userRoles: { select: { role: true } } },
    })
    const actorRoles = new Set<Role>(actor ? [actor.role, ...actor.userRoles.map((item) => item.role)] : [])
    if (ownerRoles.has(Role.FOUNDER) && !actorRoles.has(Role.FOUNDER)) {
      return NextResponse.json({ success: false, message: 'Karya milik Founder hanya dapat dihapus oleh Founder.' }, { status: 403 })
    }

    const [earningsCount, entitlementCount] = await Promise.all([
      db.creatorEarning.count({ where: { seriesId: series.id } }),
      db.chapterEntitlement.count({ where: { chapter: { seriesId: series.id } } }),
    ])
    if (earningsCount > 0 || entitlementCount > 0) {
      return NextResponse.json({
        success: false,
        code: 'SERIES_HAS_FINANCIAL_HISTORY',
        message: 'Series memiliki riwayat pendapatan atau chapter Premium yang sudah dibuka. Jadikan Draft agar riwayat transaksi dan akses pembaca tetap aman.',
      }, { status: 409 })
    }

    const storageKeys = series.chapters.flatMap((chapter) => chapter.images.map((image) => image.storageKey)).filter(Boolean)
    await db.$transaction(async (tx) => {
      const currentActor = await tx.user.findUnique({
        where: { id: session.user.id },
        select: {
          isBanned: true,
          role: true,
          userRoles: { select: { role: true } },
        },
      })
      const currentRoles = new Set<Role>(
        currentActor
          ? [currentActor.role, ...currentActor.userRoles.map((item) => item.role)]
          : []
      )
      const canManageAllNow =
        !currentActor?.isBanned &&
        (currentRoles.has(Role.ADMIN) || currentRoles.has(Role.FOUNDER))
      const canManageNow =
        !currentActor?.isBanned &&
        (canManageAllNow || currentRoles.has(Role.CREATOR))

      if (!canManageNow) {
        throw new Error('SERIES_ACCESS_REVOKED')
      }

      const currentSeries = await tx.series.findFirst({
        where: {
          id: series.id,
          ...(canManageAllNow
            ? {}
            : {
                OR: [
                  { ownerId: session.user.id },
                  { creator: { is: { userId: session.user.id } } },
                ],
              }),
        },
        select: {
          id: true,
          owner: { select: { role: true, userRoles: { select: { role: true } } } },
          creator: { select: { user: { select: { role: true, userRoles: { select: { role: true } } } } } },
        },
      })

      if (!currentSeries) {
        throw new Error('SERIES_ACCESS_REVOKED')
      }

      const currentOwnerRoles = new Set<Role>([
        ...(currentSeries.owner
          ? [currentSeries.owner.role, ...currentSeries.owner.userRoles.map((item) => item.role)]
          : []),
        ...(currentSeries.creator?.user ? [currentSeries.creator.user.role] : []),
        ...(currentSeries.creator?.user?.userRoles.map((item) => item.role) ?? []),
      ])
      if (currentOwnerRoles.has(Role.FOUNDER) && !currentRoles.has(Role.FOUNDER)) {
        throw new Error('SERIES_OWNER_PROTECTED')
      }

      const [currentEarningsCount, currentEntitlementCount] = await Promise.all([
        tx.creatorEarning.count({ where: { seriesId: series.id } }),
        tx.chapterEntitlement.count({ where: { chapter: { seriesId: series.id } } }),
      ])

      if (currentEarningsCount > 0 || currentEntitlementCount > 0) {
        throw new Error('SERIES_HAS_FINANCIAL_HISTORY')
      }

      await tx.auditLog.create({
        data: {
          userId: session.user.id,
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
      await tx.series.delete({ where: { id: series.id } })
    }, { isolationLevel: 'Serializable' })

    let warning: string | null = null
    if (storageKeys.length) {
      try {
        const storage = getStorageProvider()
        const results = await Promise.allSettled(storageKeys.map((key) => storage.delete(key)))
        const failed = results.filter((result) => result.status === 'rejected').length
        if (failed) warning = `${failed} file halaman belum berhasil dibersihkan dari storage.`
      } catch (error) {
        console.error('CREATOR SERIES STORAGE CLEANUP ERROR:', error)
        warning = 'Series terhapus, tetapi sebagian file halaman mungkin masih tersimpan di storage.'
      }
    }

    return NextResponse.json({ success: true, message: 'Series dan seluruh chapter berhasil dihapus.', warning })
  } catch (error) {
    console.error('CREATOR_SERIES_DELETE_ERROR:', error)

    const errorCode =
      typeof error === 'object' && error !== null && 'message' in error
        ? String(error.message)
        : ''

    if (errorCode === 'SERIES_HAS_FINANCIAL_HISTORY') {
      return NextResponse.json({
        success: false,
        code: 'SERIES_HAS_FINANCIAL_HISTORY',
        message: 'Series memiliki riwayat pendapatan atau chapter Premium yang sudah dibuka. Jadikan Draft agar riwayat transaksi dan akses pembaca tetap aman.',
      }, { status: 409 })
    }

    if (errorCode === 'SERIES_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Akses Creator sudah tidak tersedia.' }, { status: 403 })
    }

    if (errorCode === 'SERIES_OWNER_PROTECTED') {
      return NextResponse.json({ success: false, message: 'Karya milik Founder hanya dapat dihapus oleh Founder.' }, { status: 403 })
    }

    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2034'
    ) {
      return NextResponse.json({ success: false, message: 'Series sedang diperbarui. Muat ulang lalu coba lagi.' }, { status: 409 })
    }

    return NextResponse.json({ success: false, message: 'Gagal menghapus series.' }, { status: 500 })
  }
  })
}
