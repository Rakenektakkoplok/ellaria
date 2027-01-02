
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

type Context = { params: Promise<{ chapterId: string }> }

const schema = z.object({
  // Keep decimal chapter numbering for special/interlude chapters.
  chapterNumber: z.number().finite().min(0),
  title: z.string().trim().max(200).nullable(),
  coinPrice: z.number().int().min(0),
  isPremium: z.boolean(),
  isLocked: z.boolean(),
  waitEnabled: z.boolean(),
  waitSeconds: z.number().int().min(0).max(31536000),
}).superRefine((data, context) => {
  if (data.waitEnabled && (!data.isPremium && !data.isLocked)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['waitEnabled'],
      message: 'Sistem tunggu hanya tersedia untuk chapter terkunci.',
    })
  }

  if (data.waitEnabled && data.coinPrice <= 0) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['coinPrice'],
      message: 'Harga chapter harus lebih dari 0 Coin untuk sistem tunggu.',
    })
  }

  if (data.waitEnabled && data.waitSeconds <= 0) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['waitSeconds'],
      message: 'Durasi sistem tunggu harus lebih dari 0 detik.',
    })
  }
})

async function getAccess(userId: string, db: import('@prisma/client').PrismaClient) {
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

  const roles = [...new Set([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ])]

  return {
    allowed: roles.some((role) =>
      ['CREATOR', 'ADMIN', 'FOUNDER'].includes(role)
    ),
    admin: roles.some((role) =>
      ['ADMIN', 'FOUNDER'].includes(role)
    ),
  }
}

async function getChapter(
  chapterId: string,
  userId: string,
  admin: boolean,
  db: import('@prisma/client').PrismaClient
) {
  return db.chapter.findFirst({
    where: {
      id: chapterId,
      ...(admin
        ? {}
        : {
            series: {
              OR: [
                { ownerId: userId },
                { creator: { is: { userId } } },
              ],
            },
          }),
    },
    include: {
      series: {
        select: {
          id: true,
          ownerId: true,
          creator: {
            select: { userId: true },
          },
        },
      },
    },
  })
}

export async function GET(
  _req: Request,
  { params }: Context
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

    if (!access?.allowed) {
      return NextResponse.json(
        { success: false, message: 'Forbidden' },
        { status: 403 }
      )
    }

    const chapter = await getChapter(
      routeParams.chapterId,
      session.user.id,
      access.admin,
      db,
    )

    if (!chapter) {
      return NextResponse.json(
        {
          success: false,
          message: 'Chapter tidak ditemukan atau akses ditolak.',
        },
        { status: 404 }
      )
    }

    const { series, ...data } = chapter

    return NextResponse.json({
      success: true,
      data: {
        ...data,
        seriesId: series.id,
      },
    }, {
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    })
  } catch (error) {
    console.error('CHAPTER_SETTINGS_GET_ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal memuat pengaturan chapter.',
      },
      { status: 500 }
    )
  }
  })
}

export async function PUT(
  req: Request,
  { params }: Context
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

    if (!access?.allowed) {
      return NextResponse.json(
        { success: false, message: 'Forbidden' },
        { status: 403 }
      )
    }

    const chapter = await getChapter(
      routeParams.chapterId,
      session.user.id,
      access.admin,
      db,
    )

    if (!chapter) {
      return NextResponse.json(
        {
          success: false,
          message: 'Chapter tidak ditemukan atau akses ditolak.',
        },
        { status: 404 }
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format pengaturan chapter tidak valid.' },
        { status: 400 }
      )
    }

    const parsed = schema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message:
            parsed.error.issues[0]?.message || 'Input tidak valid.',
        },
        { status: 400 }
      )
    }

    const data = parsed.data

    if (data.isPremium) {
      const ownerId = chapter.series.creator?.userId ?? chapter.series.ownerId

      if (!ownerId) {
        return NextResponse.json(
          {
            success: false,
            code: 'CREATOR_OWNER_REQUIRED',
            message: 'Pemilik series belum terhubung ke akun creator.',
          },
          { status: 409 }
        )
      }

      const [profile, setting] = await Promise.all([
        db.creatorProfile.findUnique({
          where: { userId: ownerId },
          select: { revenueSchemeKey: true },
        }),
        db.siteSetting.findUnique({
          where: { key: 'creator_revenue_policy' },
          select: { value: true },
        }),
      ])

      const policySchema = z.object({
        minCreatorSharePercent: z.number().min(0).max(100),
        maxCreatorSharePercent: z.number().min(0).max(100),
        schemes: z.array(
          z.object({
            key: z.string(),
            creatorSharePercent: z.number().min(0).max(100),
            active: z.boolean(),
          })
        ),
      })

      const policy = policySchema.safeParse(setting?.value)

      const validScheme =
        !!profile?.revenueSchemeKey &&
        policy.success &&
        policy.data.minCreatorSharePercent <=
          policy.data.maxCreatorSharePercent &&
        policy.data.schemes.some(
          (scheme) =>
            scheme.key === profile.revenueSchemeKey &&
            scheme.active &&
            scheme.creatorSharePercent >=
              policy.data.minCreatorSharePercent &&
            scheme.creatorSharePercent <=
              policy.data.maxCreatorSharePercent
        )

      if (!validScheme) {
        return NextResponse.json(
          {
            success: false,
            code: 'CREATOR_REVENUE_SCHEME_REQUIRED',
            message:
              'Pilih skema pendapatan aktif sebelum mengatur chapter Premium.',
          },
          { status: 409 }
        )
      }
    }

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

      const currentChapter = await tx.chapter.findFirst({
        where: {
          id: chapter.id,
          ...(canManageAllNow
            ? {}
            : {
                series: {
                  OR: [
                    { ownerId: session.user.id },
                    { creator: { is: { userId: session.user.id } } },
                  ],
                },
              }),
        },
        select: {
          id: true,
          seriesId: true,
          series: {
            select: {
              ownerId: true,
              owner: { select: { role: true, userRoles: { select: { role: true } } } },
              creator: {
                select: {
                  userId: true,
                  user: { select: { role: true, userRoles: { select: { role: true } } } },
                },
              },
            },
          },
        },
      })

      if (!currentChapter) {
        return { ok: false as const, reason: 'NOT_FOUND' as const }
      }
      const ownerRoles = [
        ...(currentChapter.series.owner ? [currentChapter.series.owner.role] : []),
        ...(currentChapter.series.owner?.userRoles.map((item) => item.role) ?? []),
        ...(currentChapter.series.creator?.user ? [currentChapter.series.creator.user.role] : []),
        ...(currentChapter.series.creator?.user?.userRoles.map((item) => item.role) ?? []),
      ]
      if (ownerRoles.includes('FOUNDER') && !actorRoles.includes('FOUNDER')) {
        return { ok: false as const, reason: 'FOUNDER_PROTECTED' as const }
      }

      if (data.isPremium) {
        const ownerId = currentChapter.series.creator?.userId ?? currentChapter.series.ownerId
        if (!ownerId) {
          return { ok: false as const, reason: 'REVENUE' as const }
        }

        const [profile, setting] = await Promise.all([
          tx.creatorProfile.findUnique({
            where: { userId: ownerId },
            select: { revenueSchemeKey: true },
          }),
          tx.siteSetting.findUnique({
            where: { key: 'creator_revenue_policy' },
            select: { value: true },
          }),
        ])
        const policySchema = z.object({
          minCreatorSharePercent: z.number().min(0).max(100),
          maxCreatorSharePercent: z.number().min(0).max(100),
          schemes: z.array(z.object({
            key: z.string(),
            creatorSharePercent: z.number().min(0).max(100),
            active: z.boolean(),
          })),
        })
        const policy = policySchema.safeParse(setting?.value)
        const validScheme = Boolean(
          profile?.revenueSchemeKey &&
          policy.success &&
          policy.data.minCreatorSharePercent <= policy.data.maxCreatorSharePercent &&
          policy.data.schemes.some((scheme) =>
            scheme.key === profile.revenueSchemeKey &&
            scheme.active &&
            scheme.creatorSharePercent >= policy.data.minCreatorSharePercent &&
            scheme.creatorSharePercent <= policy.data.maxCreatorSharePercent
          )
        )
        if (!validScheme) {
          return { ok: false as const, reason: 'REVENUE' as const }
        }
      }

      const duplicate = await tx.chapter.findFirst({
        where: {
          seriesId: currentChapter.seriesId,
          chapterNumber: data.chapterNumber,
          id: { not: currentChapter.id },
        },
        select: { id: true },
      })

      if (duplicate) {
        return { ok: false as const, reason: 'DUPLICATE' as const }
      }

      const updated = await tx.chapter.update({
        where: { id: currentChapter.id },
        data: {
          chapterNumber: data.chapterNumber,
          title: data.title,
          coinPrice: data.coinPrice,
          isPremium: data.isPremium,
          isLocked: data.isLocked,
          waitEnabled: data.waitEnabled,
          waitSeconds: data.waitSeconds,
        },
        select: {
          id: true,
          chapterNumber: true,
          title: true,
          coinPrice: true,
          isPremium: true,
          isLocked: true,
          waitEnabled: true,
          waitSeconds: true,
          isPublished: true,
        },
      })

      return { ok: true as const, data: updated }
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
      if (updateResult.reason === 'DUPLICATE') {
        return NextResponse.json(
          { success: false, message: 'Nomor chapter sudah digunakan.' },
          { status: 409 }
        )
      }
      if (updateResult.reason === 'REVENUE') {
        return NextResponse.json(
          {
            success: false,
            code: 'CREATOR_REVENUE_SCHEME_REQUIRED',
            message: 'Skema pendapatan aktif diperlukan untuk chapter Premium.',
          },
          { status: 409 }
        )
      }
      return NextResponse.json(
        { success: false, message: 'Chapter tidak ditemukan atau akses ditolak.' },
        { status: 404 }
      )
    }

    const updated = updateResult.data

    return NextResponse.json({
      success: true,
      message: 'Pengaturan chapter berhasil disimpan.',
      data: updated,
    }, {
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    })
  } catch (error) {
    console.error('CHAPTER_SETTINGS_UPDATE_ERROR:', error)

    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2034'
    ) {
      return NextResponse.json(
        { success: false, message: 'Chapter sedang diperbarui. Muat ulang lalu coba lagi.' },
        { status: 409 }
      )
    }

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal menyimpan pengaturan chapter.',
      },
      { status: 500 }
    )
  }
  })
}
    
