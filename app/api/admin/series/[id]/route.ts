import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { z } from 'zod'
import { Role, SeriesType, SeriesStatus, ContentLabel } from '@prisma/client'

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

  if (!user || user.isBanned) return null

  return new Set<Role>([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ])
}

async function isAdmin() {
  const roles = await getAdminRoles()
  return Boolean(
    roles &&
    (roles.has(Role.ADMIN) || roles.has(Role.MODERATOR) || roles.has(Role.FOUNDER))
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

    const series = await prisma.series.update({
      where: { id: id },
      data: {
        title: validated.title,
        slug: validated.slug,
        alternativeTitle: validated.alternativeTitle,
        description: validated.description,
        author: validated.author,
        artist: validated.artist,
        type: validated.type,
        status: validated.status,
        label: validated.label,
        cover: validated.cover,
        is18Plus: validated.is18Plus,
        isPremium: validated.isPremium,
        published: validated.published,
      },
    })

    if (validated.genres) {
      await prisma.seriesGenre.deleteMany({
        where: { seriesId: id },
      })

      if (validated.genres.length) {
        await prisma.seriesGenre.createMany({
          data: validated.genres.map((genreId) => ({
            seriesId: id,
            genreId,
          })),
        })
      }
    }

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
    const actorRoles = await getAdminRoles()
    if (
      !actorRoles ||
      (!actorRoles.has(Role.ADMIN) &&
        !actorRoles.has(Role.MODERATOR) &&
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

    const earningsCount = await prisma.creatorEarning.count({
      where: { seriesId: id },
    })

    if (earningsCount > 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Karya ini memiliki riwayat pendapatan. Arsipkan dengan menonaktifkan publikasi agar catatan transaksi tetap aman.',
        },
        { status: 409 }
      )
    }

    await prisma.series.delete({
      where: { id: id },
    })

    return NextResponse.json({
      success: true,
      message: 'Series dihapus',
    })
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error' },
      { status: 500 }
    )
  }
}
