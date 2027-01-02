import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'

import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

type Context = {
  params: Promise<{
    assignmentId: string
  }>
}

export async function GET(_request: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login.' },
        { status: 401 }
      )
    }

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: {
        role: true,
        userRoles: { select: { role: true } },
      },
    })

    if (!user || !(await isActiveUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak tersedia.' },
        { status: 403 }
      )
    }

    const roles = [user.role, ...user.userRoles.map((item) => item.role)]
    const isAdmin = roles.some((role) => ['ADMIN', 'FOUNDER'].includes(role))

    if (!isAdmin && !roles.includes('CREATOR')) {
      return NextResponse.json(
        { success: false, message: 'Akses Creator diperlukan.' },
        { status: 403 }
      )
    }

    const assignment = await db.translationAssignment.findFirst({
      where: {
        id: routeParams.assignmentId,
        ...(isAdmin
          ? {}
          : {
              chapter: {
                series: {
                  OR: [
                    { ownerId: session.user.id },
                    { creator: { is: { userId: session.user.id } } },
                  ],
                },
              },
            }),
      },
      select: {
        id: true,
        sourceSnapshot: true,
        translatedContent: true,
      },
    })

    if (!assignment) {
      return NextResponse.json(
        { success: false, message: 'Tugas tidak ditemukan atau bukan milikmu.' },
        { status: 404 }
      )
    }

    return NextResponse.json({
      success: true,
      data: assignment,
    }, {
      headers: {
        'Cache-Control': 'private, no-store, max-age=0',
      },
    })
  } catch (error) {
    console.error('CREATOR_TRANSLATION_DETAIL_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal memuat isi terjemahan.' },
      { status: 500 }
    )
  }
  })
}
