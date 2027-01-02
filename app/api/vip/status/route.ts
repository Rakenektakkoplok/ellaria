import { NextResponse } from 'next/server'
export const dynamic = 'force-dynamic'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export async function GET() {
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
      return NextResponse.json({ success: false, message: 'Akun tidak dapat mengakses status VIP.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } })
    }

    const vip = await db.userVIP.findUnique({
      where: {
        userId: session.user.id,
      },
      include: {
        plan: true,
      },
    })

    if (!vip) {
      return NextResponse.json({
        success: true,
        active: false,
        data: null,
      })
    }

    const now = new Date()
    const active = vip.expiresAt > now

    return NextResponse.json({
      success: true,
      active,
      data: {
        id: vip.id,
        plan: vip.plan,
        startedAt: vip.startedAt,
        expiresAt: vip.expiresAt,
        autoRenew: vip.autoRenew,
      },
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('GET /api/vip/status:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil status VIP',
      },
      { status: 500 }
    )
  }
  })
}
