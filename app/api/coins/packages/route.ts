
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
export const dynamic = 'force-dynamic'

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        {
          success: false,
          message: 'Silakan login terlebih dahulu.',
        },
        { status: 401 }
      )
    }

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        isBanned: true,
      },
    })

    if (!user || user.isBanned) {
      return NextResponse.json(
        {
          success: false,
          message: 'Akun tidak dapat mengakses paket koin.',
        },
        { status: 403 }
      )
    }

    const packages = await db.coinPackage.findMany({
      where: {
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        description: true,
        coins: true,
        price: true,
      },
      orderBy: [
        { price: 'asc' },
        { coins: 'asc' },
      ],
    })

    return NextResponse.json({
      success: true,
      data: packages,
    })
  } catch (error) {
    console.error('GET COIN PACKAGES ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil daftar paket koin.',
      },
      { status: 500 }
    )
  }
  })
}
    
