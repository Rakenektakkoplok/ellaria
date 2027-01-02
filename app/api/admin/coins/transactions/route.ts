import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Role, TransactionType, Prisma } from '@prisma/client'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import type { PrismaClient } from '@prisma/client'

export const dynamic = 'force-dynamic'

const allowedTypes = Object.values(TransactionType)

async function requireAdmin(db: PrismaClient) {
  const session = await getServerSession(createAuthOptions(db))
  if (!session?.user?.id) return null
  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, isBanned: true, userRoles: { select: { role: true } } },
  })
  const active = await isActiveUser(session.user.id, db)
  if (!user || user.isBanned || !active) return null
  const roles = new Set<Role>([user.role, ...user.userRoles.map((item) => item.role)])
  return roles.has(Role.ADMIN) || roles.has(Role.FOUNDER) ? user : null
}

export async function GET(request: NextRequest) {
  return withRuntimePrisma(async (db) => {
  try {
    const admin = await requireAdmin(db)
    if (!admin) return NextResponse.json({ success: false, message: 'Tidak memiliki akses.' }, { status: 403 })

    const params = request.nextUrl.searchParams
    const rawPage = Number(params.get('page') || 1)
    const rawLimit = Number(params.get('limit') || 30)
    const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? Math.min(rawPage, 1000000) : 1
    const limit = Number.isSafeInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 30
    const rawType = (params.get('type') || 'ALL').toUpperCase()
    if (rawType !== 'ALL' && !allowedTypes.includes(rawType as TransactionType)) {
      return NextResponse.json({ success: false, message: 'Filter transaksi tidak valid.' }, { status: 400 })
    }
    const query = (params.get('q') || '').trim().slice(0, 100)
    const where: Prisma.CoinTransactionWhereInput = {
      ...(rawType !== 'ALL' ? { type: rawType as TransactionType } : {}),
      ...(query ? {
        OR: [
          { user: { username: { contains: query, mode: 'insensitive' } } },
          { user: { email: { contains: query, mode: 'insensitive' } } },
          { referenceId: { contains: query, mode: 'insensitive' } },
          { description: { contains: query, mode: 'insensitive' } },
        ],
      } : {}),
    }

    const [transactions, total, aggregate] = await db.$transaction([
      db.coinTransaction.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true, type: true, amount: true, balance: true,
          referenceId: true, description: true, createdAt: true,
          user: { select: { id: true, username: true, email: true } },
        },
      }),
      db.coinTransaction.count({ where }),
      db.coinTransaction.aggregate({ where, _sum: { amount: true } }),
    ])

    return NextResponse.json({
      success: true,
      data: transactions,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      summary: { netAmount: aggregate._sum.amount ?? 0 },
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('ADMIN COIN TRANSACTIONS GET ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal memuat riwayat transaksi Coins.' }, { status: 500 })
  }
  })
}
