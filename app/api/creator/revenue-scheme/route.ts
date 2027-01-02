
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { Prisma } from '@prisma/client'
import { z } from 'zod'

const policySchema = z.object({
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

const selectionSchema = z.object({
  schemeKey: z.string().trim().min(1).max(40),
})

async function getAuthorizedUser(db: import('@prisma/client').PrismaClient) {
  const session = await getServerSession(createAuthOptions(db))

  if (!session?.user?.id) return null

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      username: true,
      displayName: true,
      role: true,
      isBanned: true,
      userRoles: {
        select: { role: true },
      },
    },
  })

  const active = await isActiveUser(session.user.id)
  if (!user || user.isBanned || !active) return null

  const roles = new Set([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ])

  if (!['CREATOR', 'ADMIN', 'FOUNDER'].some(role => roles.has(role as never))) {
    return null
  }

  return user
}

async function getRevenuePolicy(db: import('@prisma/client').PrismaClient) {
  const setting = await db.siteSetting.findUnique({
    where: { key: 'creator_revenue_policy' },
    select: { value: true },
  })

  if (!setting) return null

  const parsed = policySchema.safeParse(setting.value)

  if (!parsed.success) return null

  const policy = parsed.data

  if (
    policy.minCreatorSharePercent > policy.maxCreatorSharePercent
  ) {
    return null
  }

  return {
    ...policy,
    schemes: policy.schemes.filter(
      scheme =>
        scheme.active &&
        scheme.creatorSharePercent >= policy.minCreatorSharePercent &&
        scheme.creatorSharePercent <= policy.maxCreatorSharePercent
    ),
  }
}

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const user = await getAuthorizedUser(db)

    if (!user) {
      return NextResponse.json(
        { success: false, message: 'Akses Creator diperlukan.' },
        { status: 403 }
      )
    }

    const [profile, policy] = await Promise.all([
      db.creatorProfile.findUnique({
        where: { userId: user.id },
        select: {
          id: true,
          revenueSchemeKey: true,
        },
      }),
      getRevenuePolicy(db),
    ])

    return NextResponse.json({
      success: true,
      data: {
        currentSchemeKey: profile?.revenueSchemeKey ?? null,
        schemes: policy?.schemes ?? [],
        minCreatorSharePercent:
          policy?.minCreatorSharePercent ?? null,
        maxCreatorSharePercent:
          policy?.maxCreatorSharePercent ?? null,
        configured: Boolean(policy && policy.schemes.length > 0),
      },
    })
  } catch (error) {
    console.error('CREATOR_REVENUE_SCHEME_GET_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal mengambil skema pendapatan.' },
      { status: 500 }
    )
  }
  })
}

export async function PUT(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const user = await getAuthorizedUser(db)

    if (!user) {
      return NextResponse.json(
        { success: false, message: 'Akses Creator diperlukan.' },
        { status: 403 }
      )
    }

    const body = await req.json()
    const parsed = selectionSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, message: 'Pilihan skema tidak valid.' },
        { status: 400 }
      )
    }

    const policy = await getRevenuePolicy(db)

    if (!policy || policy.schemes.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Belum ada skema pendapatan aktif dari Founder.',
        },
        { status: 409 }
      )
    }

    const selectedScheme = policy.schemes.find(
      scheme => scheme.key === parsed.data.schemeKey
    )

    if (!selectedScheme) {
      return NextResponse.json(
        {
          success: false,
          message: 'Skema tidak tersedia atau sudah dinonaktifkan.',
        },
        { status: 400 }
      )
    }

    const forwardedFor = req.headers.get('x-forwarded-for')
    const ipAddress = forwardedFor?.split(',')[0]?.trim() || null
    const userAgent = req.headers.get('user-agent') || null

    const result = await db.$transaction(async tx => {
      const profile = await tx.creatorProfile.upsert({
        where: { userId: user.id },
        update: {},
        create: {
          userId: user.id,
          displayName: user.displayName || user.username,
        },
        select: {
          id: true,
          revenueSchemeKey: true,
        },
      })

      const previousKey = profile.revenueSchemeKey

      if (previousKey === selectedScheme.key) {
        return {
          changed: false,
          scheme: selectedScheme,
        }
      }

      await tx.creatorProfile.update({
        where: { id: profile.id },
        data: {
          revenueSchemeKey: selectedScheme.key,
        },
      })

      const details = {
        previousSchemeKey: previousKey,
        newSchemeKey: selectedScheme.key,
        newSchemeName: selectedScheme.name,
        creatorSharePercent: selectedScheme.creatorSharePercent,
        note: 'Pilihan ini berlaku untuk transaksi baru setelah perubahan.',
      } as Prisma.InputJsonValue

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: 'CREATOR_REVENUE_SCHEME_SELECTED',
          targetId: profile.id,
          targetType: 'CreatorProfile',
          details,
          ipAddress,
          userAgent,
        },
      })

      return {
        changed: true,
        scheme: selectedScheme,
      }
    })

    return NextResponse.json({
      success: true,
      message: result.changed
        ? 'Skema pendapatan berhasil diperbarui.'
        : 'Skema ini sudah menjadi pilihanmu.',
      data: {
        currentSchemeKey: result.scheme.key,
        scheme: result.scheme,
      },
    })
  } catch (error) {
    console.error('CREATOR_REVENUE_SCHEME_UPDATE_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal menyimpan pilihan skema.' },
      { status: 500 }
    )
  }
  })
}
    
