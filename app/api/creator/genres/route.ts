
import { NextResponse } from 'next/server'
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
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: {
        role: true,
        isBanned: true,
        userRoles: { select: { role: true } },
      },
    })

    const active = await isActiveUser(session.user.id, db)
    if (!user || user.isBanned || !active) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak diizinkan.' },
        { status: 403 }
      )
    }

    const roles = new Set([
      user.role,
      ...user.userRoles.map((item) => item.role),
    ])

    if (
      !['CREATOR', 'ADMIN', 'FOUNDER'].some((role) =>
        roles.has(role as typeof user.role)
      )
    ) {
      return NextResponse.json(
        { success: false, message: 'Akses ditolak.' },
        { status: 403 }
      )
    }

    const genres = await db.genre.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        slug: true,
      },
      orderBy: { name: 'asc' },
    })

    return NextResponse.json({
      success: true,
      data: genres,
    })
  } catch (error) {
    console.error('CREATOR_GENRES_GET_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal mengambil daftar genre.' },
      { status: 500 }
    )
  }
  })
}
