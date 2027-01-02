import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { isActiveUser } from '@/lib/users/is-active-user'
import { withRuntimePrisma } from '@/lib/db/cloudflare'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        {
          success: false,
          message: 'Unauthorized',
        },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json({ success: false, message: 'Akun tidak dapat mengakses riwayat transaksi.' }, { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
    }

    const { searchParams } = new URL(req.url)

    const pageParam = Number(searchParams.get('page') || '1')
    const limitParam = Number(searchParams.get('limit') || '20')

    const page = Number.isSafeInteger(pageParam) && pageParam > 0 ? pageParam : 1
    const limit = Number.isSafeInteger(limitParam) ? Math.min(Math.max(1, limitParam), 50) : 20
    const skip = (page - 1) * limit

    const [transactions, total] = await db.$transaction([
      db.coinTransaction.findMany({
        where: {
          userId: session.user.id,
        },
        orderBy: {
          createdAt: 'desc',
        },
        skip,
        take: limit,
      }),

      db.coinTransaction.count({
        where: {
          userId: session.user.id,
        },
      }),
    ])

    return NextResponse.json({
      success: true,
      data: transactions,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    })
  } catch (error) {
    console.error('GET /api/coins/transactions error:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil riwayat transaksi',
      },
      { status: 500 }
    )
  }
  })
}
