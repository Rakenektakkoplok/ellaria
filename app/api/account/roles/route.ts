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
        { success: false, message: 'Silakan login.' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak tersedia.' },
        { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: {
        role: true,
        isBanned: true,
        userRoles: {
          select: { role: true },
        },
      },
    })

    if (!user || user.isBanned) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak tersedia.' },
        { status: 403 }
      )
    }

    const roles = Array.from(new Set([
      user.role,
      ...user.userRoles.map((item) => item.role),
    ]))

    return NextResponse.json(
      { success: true, data: { roles } },
      {
        headers: {
          'Cache-Control': 'private, no-store, max-age=0',
        },
      }
    )
  } catch (error) {
    console.error('ACCOUNT_ROLES_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal memeriksa akses akun.' },
      { status: 500 }
    )
  }
  })
}
