
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { SeriesStatus, SeriesType } from '@prisma/client'
import { z } from 'zod'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'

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

async function getAccess(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
    },
  })

  if (!user || user.isBanned) return null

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
  const routeParams = await params

  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const access = await getAccess(session.user.id)
    if (!access?.canManage) {
      return NextResponse.json(
        { success: false, message: 'Forbidden' },
        { status: 403 }
      )
    }

    const series = await prisma.series.findFirst({
      where: {
        id: routeParams.seriesId,
        ...(access.canManageAll ? {} : { ownerId: session.user.id }),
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
    })
  } catch (error) {
    console.error('CREATOR_SERIES_GET_ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal mengambil data series.' },
      { status: 500 }
    )
  }
}

export async function PUT(
  req: Request,
  { params }: RouteContext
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

    const access = await getAccess(session.user.id)
    if (!access?.canManage) {
      return NextResponse.json(
        { success: false, message: 'Forbidden' },
        { status: 403 }
      )
    }

    const existing = await prisma.series.findFirst({
      where: {
        id: routeParams.seriesId,
        ...(access.canManageAll ? {} : { ownerId: session.user.id }),
      },
      select: { id: true },
    })

    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Series tidak ditemukan atau akses ditolak.' },
        { status: 404 }
      )
    }

    const parsed = updateSchema.safeParse(await req.json())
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

    if (genres) {
      const uniqueGenreIds = Array.from(new Set(genres))
      const activeGenres = await prisma.genre.findMany({
        where: {
          id: { in: uniqueGenreIds },
          isActive: true,
        },
        select: { id: true },
      })

      if (activeGenres.length !== uniqueGenreIds.length) {
        return NextResponse.json(
          { success: false, message: 'Ada genre yang tidak tersedia.' },
          { status: 400 }
        )
      }

      await prisma.$transaction(async (tx) => {
        await tx.seriesGenre.deleteMany({
          where: { seriesId: existing.id },
        })

        if (uniqueGenreIds.length) {
          await tx.seriesGenre.createMany({
            data: uniqueGenreIds.map((genreId) => ({
              seriesId: existing.id,
              genreId,
            })),
          })
        }

        await tx.series.update({
          where: { id: existing.id },
          data: fields,
        })
      })
    } else {
      await prisma.series.update({
        where: { id: existing.id },
        data: fields,
      })
    }

    const updated = await prisma.series.findUnique({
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
    })
  } catch (error) {
    console.error('CREATOR_SERIES_UPDATE_ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal memperbarui series.' },
      { status: 500 }
    )
  }
}
    
