import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'

import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { isActiveUser } from '@/lib/users/is-active-user'

export async function GET() {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login.' },
        { status: 401 }
      )
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        role: true,
        userRoles: {
          select: { role: true },
        },
      },
    })

    if (!user || !(await isActiveUser(session.user.id))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak tersedia.' },
        { status: 403 }
      )
    }

    const roles = [
      user.role,
      ...user.userRoles.map((item) => item.role),
    ]

    if (!roles.some((role) => ['TRANSLATOR', 'ADMIN', 'FOUNDER'].includes(role))) {
      return NextResponse.json(
        { success: false, message: 'Akses Translator diperlukan.' },
        { status: 403 }
      )
    }

    const canManageAll = roles.some((role) => ['ADMIN', 'FOUNDER'].includes(role))

    const tasks =
      await prisma.translationAssignment.findMany({
        where: canManageAll ? {} : { translatorId: session.user.id },
        select: {
          id: true,
          sourceLanguage: true,
          targetLanguage: true,
          status: true,
          updatedAt: true,
          translator: { select: { username: true } },
          chapter: {
            select: {
              id: true,
              chapterNumber: true,
              title: true,
              series: {
                select: {
                  id: true,
                  title: true,
                  cover: true,
                  slug: true,
                },
              },
            },
          },
        },
        take: 100,
        orderBy: {
          updatedAt: 'desc',
        },
      })

    return NextResponse.json({
      success: true,
      data: tasks,
    }, {
      headers: {
        'Cache-Control': 'private, no-store, max-age=0',
      },
    })
  } catch (error) {
    console.error('TRANSLATOR_TASKS_ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal memuat daftar tugas.',
      },
      { status: 500 }
    )
  }
}
