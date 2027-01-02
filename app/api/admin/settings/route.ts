
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { Prisma, Role } from '@prisma/client'
import { z } from 'zod'
import { isActiveUser } from '@/lib/users/is-active-user'
import type { PrismaClient } from '@prisma/client'

const schemeSchema = z.object({
  key: z.string().trim().min(1).max(40).regex(/^[a-z0-9_-]+$/),
  name: z.string().trim().min(1).max(60),
  creatorSharePercent: z.number().min(0).max(100),
  active: z.boolean().default(true),
})

const creatorRevenuePolicySchema = z.object({
  minCreatorSharePercent: z.number().min(0).max(100),
  maxCreatorSharePercent: z.number().min(0).max(100),
  schemes: z.array(schemeSchema).max(20),
}).superRefine((policy, ctx) => {
  if (policy.minCreatorSharePercent > policy.maxCreatorSharePercent) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['maxCreatorSharePercent'],
      message: 'Batas maksimum tidak boleh lebih kecil dari batas minimum.',
    })
  }

  const keys = policy.schemes.map((scheme) => scheme.key)

  if (new Set(keys).size !== keys.length) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['schemes'],
      message: 'Setiap skema harus memiliki key yang berbeda.',
    })
  }

  policy.schemes.forEach((scheme, index) => {
    if (
      scheme.creatorSharePercent < policy.minCreatorSharePercent ||
      scheme.creatorSharePercent > policy.maxCreatorSharePercent
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['schemes', index, 'creatorSharePercent'],
        message: 'Persentase skema harus berada dalam batas Founder.',
      })
    }
  })
})

const settingsSchema = z.object({
  siteName: z.string().trim().min(1).max(80).optional(),
  waitSeconds: z.number().int().min(0).max(86400).optional(),
  coinPrice: z.number().int().min(0).max(1000000).optional(),
  creatorRevenuePolicy: creatorRevenuePolicySchema.optional(),
})

async function getCurrentUser(db: PrismaClient) {
  const session = await getServerSession(createAuthOptions(db))

  if (!session?.user?.id) return null

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      role: true,
      isBanned: true,
      userRoles: {
        select: { role: true },
      },
    },
  })

  const active = user ? await isActiveUser(session.user.id, db) : false
  if (!user || user.isBanned || !active) return null

  const roles = new Set<Role>([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ])

  return {
    userId: user.id,
    isAdmin: roles.has(Role.ADMIN) || roles.has(Role.FOUNDER),
    isFounder: roles.has(Role.FOUNDER),
  }
}

async function assertAdminInTransaction(tx: Prisma.TransactionClient, userId: string, requiresFounder: boolean) {
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
  })
  const roles = new Set<Role>([
    ...(user ? [user.role] : []),
    ...(user?.userRoles.map((item) => item.role) ?? []),
  ])
  if (!user || user.isBanned || (!roles.has(Role.ADMIN) && !roles.has(Role.FOUNDER))) {
    throw new Error('ADMIN_ACCESS_REVOKED')
  }
  if (requiresFounder && !roles.has(Role.FOUNDER)) {
    throw new Error('FOUNDER_ACCESS_REVOKED')
  }
}

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const access = await getCurrentUser(db)

    if (!access?.isAdmin) {
      return NextResponse.json(
        { success: false, message: 'Tidak memiliki akses' },
        { status: 403 }
      )
    }

    const settings = await db.siteSetting.findMany({
      where: {
        key: {
          in: [
            'site_name',
            'wait_seconds',
            'coin_price',
            'creator_revenue_policy',
          ],
        },
      },
    })

    const values = new Map(
      settings.map((setting) => [setting.key, setting.value])
    )

    return NextResponse.json({
      success: true,
      data: {
        siteName: values.get('site_name') ?? 'Ellaria エル',
        waitSeconds: values.get('wait_seconds') ?? 6,
        coinPrice: values.get('coin_price') ?? 1,
        creatorRevenuePolicy: access.isFounder
          ? values.get('creator_revenue_policy') ?? null
          : undefined,
      },
    })
  } catch (error) {
    console.error('ADMIN_SETTINGS_GET_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal mengambil settings' },
      { status: 500 }
    )
  }
  })
}

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const access = await getCurrentUser(db)

    if (!access?.isAdmin) {
      return NextResponse.json(
        { success: false, message: 'Tidak memiliki akses' },
        { status: 403 }
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }
    const parsed = settingsSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: parsed.error.issues[0]?.message || 'Pengaturan tidak valid',
        },
        { status: 400 }
      )
    }

    const data = parsed.data

    if (data.creatorRevenuePolicy !== undefined && !access.isFounder) {
      return NextResponse.json(
        {
          success: false,
          message: 'Hanya Founder yang boleh mengatur pembagian pendapatan Creator.',
        },
        { status: 403 }
      )
    }

    const forwardedFor = req.headers.get('x-forwarded-for')
    const ipAddress = forwardedFor?.split(',')[0]?.trim() || null
    const userAgent = req.headers.get('user-agent') || null

    await db.$transaction(async (tx) => {
      await assertAdminInTransaction(tx, access.userId, data.creatorRevenuePolicy !== undefined)
      if (data.siteName !== undefined) {
        await tx.siteSetting.upsert({
          where: { key: 'site_name' },
          create: {
            key: 'site_name',
            value: data.siteName,
          },
          update: {
            value: data.siteName,
          },
        })
      }

      if (data.waitSeconds !== undefined) {
        await tx.siteSetting.upsert({
          where: { key: 'wait_seconds' },
          create: {
            key: 'wait_seconds',
            value: data.waitSeconds,
          },
          update: {
            value: data.waitSeconds,
          },
        })
      }

      if (data.coinPrice !== undefined) {
        await tx.siteSetting.upsert({
          where: { key: 'coin_price' },
          create: {
            key: 'coin_price',
            value: data.coinPrice,
          },
          update: {
            value: data.coinPrice,
          },
        })
      }

      if (data.creatorRevenuePolicy !== undefined) {
        const existing = await tx.siteSetting.findUnique({
          where: { key: 'creator_revenue_policy' },
          select: { id: true, value: true },
        })

        const previousPolicy = existing?.value ?? null

        const changed =
          JSON.stringify(previousPolicy) !==
          JSON.stringify(data.creatorRevenuePolicy)

        const savedPolicy = await tx.siteSetting.upsert({
          where: { key: 'creator_revenue_policy' },
          create: {
            key: 'creator_revenue_policy',
            value: data.creatorRevenuePolicy as Prisma.InputJsonValue,
          },
          update: {
            value: data.creatorRevenuePolicy as Prisma.InputJsonValue,
          },
        })

        if (changed) {
          const details = JSON.parse(
            JSON.stringify({
              previous: previousPolicy,
              next: data.creatorRevenuePolicy,
            })
          ) as Prisma.InputJsonValue

          await tx.auditLog.create({
            data: {
              userId: access.userId,
              action: 'CREATOR_REVENUE_POLICY_UPDATED',
              targetId: savedPolicy.id,
              targetType: 'SiteSetting',
              details,
              ipAddress,
              userAgent,
            },
          })
        }
      }
      const changedKeys = [
        data.siteName !== undefined ? 'site_name' : null,
        data.waitSeconds !== undefined ? 'wait_seconds' : null,
        data.coinPrice !== undefined ? 'coin_price' : null,
        data.creatorRevenuePolicy !== undefined ? 'creator_revenue_policy' : null,
      ].filter((key): key is string => key !== null)

      if (changedKeys.length) {
        await tx.auditLog.create({
          data: {
            userId: access.userId,
            action: 'SITE_SETTINGS_UPDATED',
            targetType: 'SITE_SETTINGS',
            details: { changedKeys },
            ipAddress,
            userAgent,
          },
        })
      }
    })

    return NextResponse.json({
      success: true,
      message: 'Pengaturan berhasil disimpan.',
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Akses Admin/Founder sudah tidak tersedia.' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'FOUNDER_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Hanya Founder yang boleh mengatur pembagian pendapatan Creator.' }, { status: 403 })
    }
    console.error('ADMIN_SETTINGS_SAVE_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal menyimpan pengaturan' },
      { status: 500 }
    )
  }
  })
}
    
