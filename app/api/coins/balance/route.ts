import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { isActiveUser } from '@/lib/users/is-active-user'
import { getCoinBalance, hasUnlimitedCoins } from '@/lib/coins/wallet.service'

export async function GET() {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        {
          success: false,
          message: 'Unauthorized',
        },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id))) {
      return NextResponse.json({ success: false, message: 'Akun tidak dapat mengakses saldo Coin.' }, { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
    }

    const [balance, isUnlimited] = await Promise.all([
      getCoinBalance(session.user.id),
      hasUnlimitedCoins(session.user.id),
    ])

    return NextResponse.json({
      success: true,
      balance,
      isUnlimited,
    })
  } catch (error) {
    console.error('GET /api/coins/balance error:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil saldo coin',
      },
      { status: 500 }
    )
  }
}
