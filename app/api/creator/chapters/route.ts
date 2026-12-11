import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { z } from 'zod'

const chapterSchema = z.object({
  seriesId: z.string(),
  chapterNumber: z.number(),
  title: z.string().optional(),
  contentType: z.enum(['IMAGE', 'NOVEL']).default('IMAGE'),
  wordCount: z.number().optional(),
  coinPrice: z.number().min(0).default(1),
  isPremium: z.boolean().default(false),
  isLocked: z.boolean().default(false),
  waitEnabled: z.boolean().default(false),
  waitSeconds: z.number().min(0).default(6),
})

async function getCurrentUserRoles(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      isBanned: true,
      role: true,
      userRoles: {
        select: { role: true },
      },
    },
  })

  if (!user || user.isBanned) return null

  return Array.from(new Set([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ]))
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
        { success: false, message: 'Akun tidak tersedia atau diblokir' },
        { status: 403 }
      )
    }

    const canCreateChapter = roles.some((role) =>
      ['CREATOR', 'ADMIN', 'FOUNDER'].includes(role)
    )

    if (!canCreateChapter) {
      return NextResponse.json(
        { success: false, message: 'Forbidden' },
        { status: 403 }
      )
    }

    const body = await req.json()
    const validated = chapterSchema.parse(body)

    const series = await prisma.series.findUnique({
      where: { id: validated.seriesId },
    })

    if (!series) {
      return NextResponse.json(
        { success: false, message: 'Series tidak ditemukan' },
        { status: 404 }
      )
    }

    const canManageAnySeries = roles.some((role) =>
      ['ADMIN', 'FOUNDER'].includes(role)
    )

    if (series.ownerId !== session.user.id && !canManageAnySeries) {
      return NextResponse.json(
        { success: false, message: 'Forbidden - bukan pemilik series' },
        { status: 403 }
      )
    }

    const chapter = await prisma.chapter.create({
      data: {
        seriesId: validated.seriesId,
        chapterNumber: validated.chapterNumber,
        title: validated.title,
        contentType: validated.contentType,
        wordCount: validated.wordCount,
        coinPrice: validated.coinPrice,
        isPremium: validated.isPremium,
        isLocked: validated.isLocked,
        waitEnabled: validated.waitEnabled,
        waitSeconds: validated.waitSeconds,
        isPublished: false,
      },
    })

    return NextResponse.json({
      success: true,
      data: chapter,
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
