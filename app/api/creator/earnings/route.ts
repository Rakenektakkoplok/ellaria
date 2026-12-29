
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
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
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return privateJson(
        { success: false, message: 'Silakan masuk terlebih dahulu.' },
        { status: 401 }
      )
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        isBanned: true,
        role: true,
        userRoles: { select: { role: true } },
      },
    })

    const active = await isActiveUser(session.user.id)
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

    const creatorProfile = await prisma.creatorProfile.findUnique({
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
      prisma.creatorEarning.findMany({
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
      prisma.creatorEarning.count({ where }),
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
}
    
