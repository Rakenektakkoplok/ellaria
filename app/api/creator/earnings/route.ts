
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const privateHeaders = { 'Cache-Control': 'private, no-store, max-age=0' }

function privateJson(body: Record<string, unknown>, init?: { status?: number }) {
  return NextResponse.json(body, { ...init, headers: privateHeaders })
}

const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  status: z.enum(['ALL', 'PENDING', 'AVAILABLE', 'REVERSED']).default('ALL'),
})

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return privateJson(
        { success: false, message: 'Silakan masuk terlebih dahulu.' },
        { status: 401 }
      )
    }

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: {
        isBanned: true,
        role: true,
        userRoles: { select: { role: true } },
      },
    })

    const active = await isActiveUser(session.user.id, db)
    if (!user || user.isBanned || !active) {
      return privateJson(
        { success: false, message: 'Akun tidak tersedia.' },
        { status: 403 }
      )
    }

    const roles = new Set([
      user.role,
      ...user.userRoles.map(item => item.role),
    ])

    if (
      !roles.has('CREATOR') &&
      !roles.has('ADMIN') &&
      !roles.has('FOUNDER')
    ) {
      return privateJson(
        { success: false, message: 'Akses Creator diperlukan.' },
        { status: 403 }
      )
    }

    const url = new URL(req.url)
    const parsed = querySchema.safeParse({
      page: url.searchParams.get('page') ?? 1,
      status: url.searchParams.get('status') ?? 'ALL',
    })

    if (!parsed.success) {
      return privateJson(
        { success: false, message: 'Filter tidak valid.' },
        { status: 400 }
      )
    }

    const { page, status } = parsed.data
    const pageSize = 20

    const creatorProfile = await db.creatorProfile.findUnique({
      where: { userId: session.user.id },
      select: { id: true },
    })

    if (!creatorProfile) {
      return privateJson({
        success: true,
        data: [],
        pagination: {
          page,
          pageSize,
          total: 0,
          hasMore: false,
        },
      })
    }

    const where = {
      creatorProfileId: creatorProfile.id,
      ...(status !== 'ALL' ? { status } : {}),
    }

    const [items, total] = await Promise.all([
      db.creatorEarning.findMany({
        where,
        orderBy: [
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          grossCoins: true,
          creatorCoins: true,
          platformCoins: true,
          creatorSharePercent: true,
          status: true,
          createdAt: true,
          series: {
            select: {
              title: true,
              slug: true,
            },
          },
          chapter: {
            select: {
              chapterNumber: true,
              title: true,
            },
          },
        },
      }),
      db.creatorEarning.count({ where }),
    ])

    return privateJson({
      success: true,
      data: items.map(item => ({
        id: item.id,
        grossCoins: item.grossCoins,
        creatorCoins: item.creatorCoins,
        platformCoins: item.platformCoins,
        creatorSharePercent: item.creatorSharePercent.toString(),
        status: item.status,
        createdAt: item.createdAt.toISOString(),
        series: item.series,
        chapter: item.chapter,
      })),
      pagination: {
        page,
        pageSize,
        total,
        hasMore: page * pageSize < total,
      },
    })
  } catch (error) {
    console.error('GET /api/creator/earnings error:', error)

    return privateJson(
      { success: false, message: 'Gagal memuat riwayat pendapatan.' },
      { status: 500 }
    )
  }
  })
}
    
