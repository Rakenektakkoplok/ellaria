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

    const currentUser = await db.user.findUnique({
      where: { id: session.user.id },
      select: {
        role: true,
        isBanned: true,
        userRoles: { select: { role: true } },
      },
    })

    const active = await isActiveUser(session.user.id)
    if (!currentUser || currentUser.isBanned || !active) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak tersedia.' },
        { status: 403 }
      )
    }

    const roles = [
      currentUser.role,
      ...currentUser.userRoles.map((item) => item.role),
    ]

    if (!roles.some((role) =>
      ['CREATOR', 'ADMIN', 'FOUNDER'].includes(role)
    )) {
      return NextResponse.json(
        { success: false, message: 'Akses Creator diperlukan.' },
        { status: 403 }
      )
    }

    const translators = await db.user.findMany({
      where: {
        isBanned: false,
        OR: [
          { role: 'TRANSLATOR' },
          { userRoles: { some: { role: 'TRANSLATOR' } } },
        ],
      },
      select: {
        id: true,
        username: true,
        displayName: true,
        avatar: true,
        translatorProfile: {
          select: {
            displayName: true,
            languages: true,
          },
        },
      },
      orderBy: { username: 'asc' },
      take: 100,
    })

    return NextResponse.json({
      success: true,
      data: translators,
    })
  } catch (error) {
    console.error('CREATOR_TRANSLATORS_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal memuat daftar Translator.' },
      { status: 500 }
    )
  }
  })
}
