
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { isActiveUser } from '@/lib/users/is-active-user'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { z } from 'zod'

const chapterSchema = z.object({
  seriesId: z.string(),
  // Chapter numbering supports decimal entries such as 1.5 or 10.5.
  chapterNumber: z.number().finite().min(0),
  title: z.string().trim().max(200).optional(),
  contentType: z.enum(['IMAGE', 'NOVEL']).default('IMAGE'),
  wordCount: z.number().int().min(0).optional(),
  coinPrice: z.number().int().min(0).default(1),
  isPremium: z.boolean().default(false),
  isLocked: z.boolean().default(false),
  waitEnabled: z.boolean().default(false),
  waitSeconds: z.number().int().min(0).max(31_536_000).default(6),
}).superRefine((value, ctx) => {
  if (!value.waitEnabled) return

  if (!value.isPremium && !value.isLocked) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['waitEnabled'],
      message: 'Sistem waktu tunggu hanya berlaku untuk chapter Premium atau terkunci.',
    })
  }

  if (value.coinPrice <= 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['coinPrice'],
      message: 'Harga Coin harus lebih dari 0 saat waktu tunggu diaktifkan.',
    })
  }

  if (value.waitSeconds <= 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['waitSeconds'],
      message: 'Durasi waktu tunggu harus lebih dari 0 detik.',
    })
  }
})

const revenuePolicySchema = z.object({
  minCreatorSharePercent: z.number().min(0).max(100),
  maxCreatorSharePercent: z.number().min(0).max(100),
  schemes: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      creatorSharePercent: z.number().min(0).max(100),
      active: z.boolean(),
    })
  ),
})

async function hasValidRevenueScheme(userId: string | null) {
  if (!userId) return false

  const [profile, setting] = await Promise.all([
    prisma.creatorProfile.findUnique({
      where: { userId },
      select: { revenueSchemeKey: true },
    }),
    prisma.siteSetting.findUnique({
      where: { key: 'creator_revenue_policy' },
      select: { value: true },
    }),
  ])

  if (!profile?.revenueSchemeKey || !setting?.value) {
    return false
  }

  const parsed = revenuePolicySchema.safeParse(setting.value)

  if (!parsed.success) return false

  const policy = parsed.data

  if (
    policy.minCreatorSharePercent >
    policy.maxCreatorSharePercent
  ) {
    return false
  }

  return policy.schemes.some(
    (scheme) =>
      scheme.key === profile.revenueSchemeKey &&
      scheme.active &&
      scheme.creatorSharePercent >=
        policy.minCreatorSharePercent &&
      scheme.creatorSharePercent <=
        policy.maxCreatorSharePercent
  )
}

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

  const active = await isActiveUser(userId)
  if (!user || user.isBanned || !active) return null

  return Array.from(
    new Set([
      user.role,
      ...user.userRoles.map((item) => item.role),
    ])
  )
}

export async function GET(req: Request) {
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

    const canCreate = roles.some((role) =>
      ['CREATOR', 'ADMIN', 'FOUNDER'].includes(role)
    )

    if (!canCreate) {
      return NextResponse.json(
        { success: false, message: 'Forbidden' },
        { status: 403 }
      )
    }

    const { searchParams } = new URL(req.url)
    const seriesId = searchParams.get('seriesId')

    if (!seriesId) {
      return NextResponse.json(
        { success: false, message: 'Series ID wajib diisi' },
        { status: 400 }
      )
    }

    const series = await prisma.series.findUnique({
      where: { id: seriesId },
      select: {
        id: true,
        ownerId: true,
        creator: { select: { userId: true } },
      },
    })

    if (!series) {
      return NextResponse.json(
        { success: false, message: 'Series tidak ditemukan' },
        { status: 404 }
      )
    }

    const canManageAll = roles.some((role) =>
      ['ADMIN', 'FOUNDER'].includes(role)
    )

    if (
      series.ownerId !== session.user.id &&
      series.creator?.userId !== session.user.id &&
      !canManageAll
    ) {
      return NextResponse.json(
        { success: false, message: 'Forbidden' },
        { status: 403 }
      )
    }

    const chapters = await prisma.chapter.findMany({
      where: { seriesId },
      orderBy: [
        { chapterNumber: 'asc' },
        { createdAt: 'asc' },
      ],
      select: {
        id: true,
        chapterNumber: true,
        title: true,
        contentType: true,
        wordCount: true,
        coinPrice: true,
        isPremium: true,
        isLocked: true,
        waitEnabled: true,
        waitSeconds: true,
        isPublished: true,
        createdAt: true,
        updatedAt: true,
      },
    })

    return NextResponse.json({
      success: true,
      data: chapters,
    })
  } catch (error) {
    console.error('CREATOR_CHAPTERS_GET_ERROR:', error)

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

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format JSON tidak valid.' },
        { status: 400 }
      )
    }

    const validated = chapterSchema.parse(body)

    const series = await prisma.series.findUnique({
      where: { id: validated.seriesId },
      include: {
        creator: {
          select: { userId: true },
        },
      },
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

    if (
      series.ownerId !== session.user.id &&
      series.creator?.userId !== session.user.id &&
      !canManageAnySeries
    ) {
      return NextResponse.json(
        { success: false, message: 'Forbidden - bukan pemilik series' },
        { status: 403 }
      )
    }

    const duplicateChapter = await prisma.chapter.findFirst({
      where: {
        seriesId: validated.seriesId,
        chapterNumber: validated.chapterNumber,
      },
      select: { id: true },
    })

    if (duplicateChapter) {
      return NextResponse.json(
        {
          success: false,
          code: 'CHAPTER_NUMBER_ALREADY_EXISTS',
          message: 'Nomor chapter tersebut sudah digunakan dalam series ini.',
        },
        { status: 409 }
      )
    }

    if (validated.isPremium) {
      const hasScheme = await hasValidRevenueScheme(
        series.creator?.userId ?? null
      )

      if (!hasScheme) {
        return NextResponse.json(
          {
            success: false,
            code: 'CREATOR_REVENUE_SCHEME_REQUIRED',
            message:
              'Pilih skema bagi hasil yang aktif sebelum membuat chapter Premium.',
          },
          { status: 409 }
        )
      }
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

    console.error('CREATOR_CHAPTERS_POST_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Internal server error' },
      { status: 500 }
    )
  }
}
    
