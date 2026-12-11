import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { z } from 'zod'
import { SeriesType, SeriesStatus, ContentLabel } from '@prisma/client'

const seriesSchema = z.object({
  title: z.string().min(1),
  slug: z.string().min(1),
  alternativeTitle: z.string().optional(),
  description: z.string().optional(),
  author: z.string().optional(),
  artist: z.string().optional(),
  type: z.enum([SeriesType.MANGA, SeriesType.MANHWA, SeriesType.MANHUA, SeriesType.NOVEL, SeriesType.ONE_SHOT]),
  status: z.enum([SeriesStatus.ONGOING, SeriesStatus.COMPLETED, SeriesStatus.HIATUS]),
  label: z.enum([ContentLabel.NORMAL, ContentLabel.ADULT, ContentLabel.GORE, ContentLabel.PREMIUM]),
  cover: z.string().optional(),
  is18Plus: z.boolean().default(false),
  isPremium: z.boolean().default(false),
  genres: z.array(z.string()).optional(),
})

async function getCurrentUserRoles(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
    },
  })

  if (!user || user.isBanned) return null

  return Array.from(new Set([user.role, ...user.userRoles.map((item) => item.role)]))
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const roles = await getCurrentUserRoles(session.user.id)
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

    const series = await prisma.series.findMany({
      where: { ownerId: session.user.id },
      include: {
        genres: { include: { genre: true } },
        _count: {
          select: { chapters: true, bookmarks: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json({ success: true, data: series })
  } catch {
    return NextResponse.json(
      { success: false, message: 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const roles = await getCurrentUserRoles(session.user.id)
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

    const body = await req.json()
    const validated = seriesSchema.parse(body)

    const series = await prisma.series.create({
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
        ownerId: session.user.id,
        published: false,
      },
    })

    if (validated.genres?.length) {
      await prisma.seriesGenre.createMany({
        data: validated.genres.map((genreId) => ({
          seriesId: series.id,
          genreId,
        })),
      })
    }

    return NextResponse.json({ success: true, data: series })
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
