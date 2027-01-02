
import { NextResponse } from 'next/server'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { z } from 'zod'
import { SeriesType, SeriesStatus, ContentLabel } from '@prisma/client'

const seriesSchema = z.object({
  title: z.string().trim().min(1).max(120),
  slug: z.string().trim().min(1).max(140).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  alternativeTitle: z.string().trim().max(180).optional(),
  description: z.string().trim().max(5000).optional(),
  author: z.string().trim().max(120).optional(),
  artist: z.string().trim().max(120).optional(),
  type: z.enum([
    SeriesType.MANGA,
    SeriesType.MANHWA,
    SeriesType.MANHUA,
    SeriesType.NOVEL,
    SeriesType.ONE_SHOT,
  ]),
  status: z.enum([
    SeriesStatus.ONGOING,
    SeriesStatus.COMPLETED,
    SeriesStatus.HIATUS,
  ]),
  label: z.enum([
    ContentLabel.NORMAL,
    ContentLabel.ADULT,
    ContentLabel.GORE,
    ContentLabel.PREMIUM,
  ]),
  cover: z.string().optional(),
  is18Plus: z.boolean().default(false),
  isPremium: z.boolean().default(false),
  genres: z.array(z.string().trim().min(1).max(128)).max(30).optional(),
})

async function getCurrentUserRoles(userId: string, db: import('@prisma/client').PrismaClient) {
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

  return Array.from(
    new Set([user.role, ...user.userRoles.map((item) => item.role)])
  )
}

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const roles = await getCurrentUserRoles(session.user.id, db)

    if (!roles) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak ditemukan atau diblokir' },
        { status: 403 }
      )
    }

    if (!roles.some((role) => ['CREATOR', 'ADMIN', 'FOUNDER'].includes(role))) {
      return NextResponse.json(
        { success: false, message: 'Forbidden' },
        { status: 403 }
      )
    }

    const canManageAll = roles.some((role) => ['ADMIN', 'FOUNDER'].includes(role))

    const series = await db.series.findMany({
      where: canManageAll
        ? {}
        : {
            OR: [
              { ownerId: session.user.id },
              { creator: { is: { userId: session.user.id } } },
            ],
          },
      include: {
        genres: { include: { genre: true } },
        _count: {
          select: { chapters: true, bookmarks: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json({ success: true, data: series }, {
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    })
  } catch {
    return NextResponse.json(
      { success: false, message: 'Internal server error' },
      { status: 500 }
    )
  }
  })
}

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const roles = await getCurrentUserRoles(session.user.id, db)

    if (!roles) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak ditemukan atau diblokir' },
        { status: 403 }
      )
    }

    if (!roles.some((role) => ['CREATOR', 'ADMIN', 'FOUNDER'].includes(role))) {
      return NextResponse.json(
        { success: false, message: 'Forbidden' },
        { status: 403 }
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format data series tidak valid.' },
        { status: 400 }
      )
    }
    const validated = seriesSchema.parse(body)
    const genreIds = Array.from(new Set(validated.genres ?? []))
    const selectedGenreRecords = genreIds.length ? await db.genre.findMany({ where: { id: { in: genreIds }, isActive: true }, select: { name: true, slug: true } }) : []
    const hasSmut18PlusGenre = selectedGenreRecords.some((genre) => {
      const value = `${genre.name} ${genre.slug}`.toLocaleLowerCase('id-ID').replace(/[^a-z0-9]+/g, '')
      return value.includes('smut') && (value.includes('18') || value.includes('adult'))
    })
    if (genreIds.length > 30) {
      return NextResponse.json(
        { success: false, message: 'Maksimal 30 genre untuk satu series.' },
        { status: 400 }
      )
    }
    if (genreIds.length) {
      const activeGenres = await db.genre.findMany({
        where: { id: { in: genreIds }, isActive: true },
        select: { id: true },
      })
      if (activeGenres.length !== genreIds.length) {
        return NextResponse.json(
          { success: false, message: 'Ada genre yang tidak tersedia.' },
          { status: 400 }
        )
      }
    }

    const series = await db.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: session.user.id },
        select: {
          id: true,
          username: true,
          displayName: true,
          isBanned: true,
          role: true,
          userRoles: { select: { role: true } },
        },
      })

      const currentRoles = user
        ? [user.role, ...user.userRoles.map((item) => item.role)]
        : []
      const canCreateNow =
        !!user &&
        !user.isBanned &&
        currentRoles.some((role) =>
          ['CREATOR', 'ADMIN', 'FOUNDER'].includes(role)
        )

      if (!user || user.isBanned) {
        throw new Error('USER_NOT_FOUND')
      }
      if (!canCreateNow) {
        throw new Error('CREATOR_ACCESS_REVOKED')
      }

      if (genreIds.length) {
        const activeGenres = await tx.genre.findMany({
          where: { id: { in: genreIds }, isActive: true },
          select: { id: true },
        })
        if (activeGenres.length !== genreIds.length) {
          throw new Error('GENRE_UNAVAILABLE')
        }
      }

      const creatorProfile = await tx.creatorProfile.upsert({
        where: { userId: user.id },
        update: {},
        create: {
          userId: user.id,
          displayName: user.displayName || user.username,
        },
      })

      const createdSeries = await tx.series.create({
        data: {
          title: validated.title,
          slug: validated.slug,
          alternativeTitle: validated.alternativeTitle,
          description: validated.description,
          author: validated.author,
          artist: validated.artist,
          type: validated.type,
          status: validated.status,
          label: hasSmut18PlusGenre ? ContentLabel.ADULT : validated.label,
          cover: validated.cover,
          is18Plus: validated.is18Plus || hasSmut18PlusGenre,
          isPremium: validated.isPremium,
          ownerId: user.id,
          creatorId: creatorProfile.id,
          published: false,
        },
      })

      if (genreIds.length) {
        await tx.seriesGenre.createMany({
          data: genreIds.map((genreId) => ({
            seriesId: createdSeries.id,
            genreId,
          })),
        })
      }

      return createdSeries
    }, { isolationLevel: 'Serializable' })

    return NextResponse.json(
      { success: true, data: series },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    )
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, message: 'Input tidak valid' },
        { status: 400 }
      )
    }

    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2002'
    ) {
      return NextResponse.json(
        { success: false, message: 'Slug series sudah digunakan' },
        { status: 409 }
      )
    }

    if (error instanceof Error && error.message === 'USER_NOT_FOUND') {
      return NextResponse.json(
        { success: false, message: 'Akun tidak ditemukan atau diblokir' },
        { status: 404 }
      )
    }

    if (error instanceof Error && error.message === 'CREATOR_ACCESS_REVOKED') {
      return NextResponse.json(
        { success: false, message: 'Akses Creator sudah tidak tersedia.' },
        { status: 403 }
      )
    }

    if (error instanceof Error && error.message === 'GENRE_UNAVAILABLE') {
      return NextResponse.json(
        { success: false, message: 'Ada genre yang tidak tersedia.' },
        { status: 400 }
      )
    }

    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2034'
    ) {
      return NextResponse.json(
        { success: false, message: 'Data Creator sedang diperbarui. Muat ulang lalu coba lagi.' },
        { status: 409 }
      )
    }

    console.error('CREATOR_SERIES_CREATE_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal membuat series' },
      { status: 500 }
    )
  }
  })
}
    
