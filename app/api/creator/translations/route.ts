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
        userRoles: { select: { role: true } },
      },
    })

    if (!user || !(await isActiveUser(session.user.id))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak tersedia.' },
        { status: 403 }
      )
    }

    const roles = [user.role, ...user.userRoles.map((item) => item.role)]

    const canManage = roles.some((role) =>
      ['CREATOR', 'ADMIN', 'FOUNDER'].includes(role)
    )

    if (!canManage) {
      return NextResponse.json(
        { success: false, message: 'Akses Creator diperlukan.' },
        { status: 403 }
      )
    }

    const isAdmin = roles.some((role) =>
      ['ADMIN', 'FOUNDER'].includes(role)
    )

    const assignments = await prisma.translationAssignment.findMany({
      where: isAdmin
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
          },
      select: {
        id: true,
        sourceLanguage: true,
        targetLanguage: true,
        status: true,
        reviewNote: true,
        assignedAt: true,
        updatedAt: true,
        submittedAt: true,
        chapter: {
          select: {
            id: true,
            chapterNumber: true,
            title: true,
            series: {
              select: {
                id: true,
                title: true,
                slug: true,
                cover: true,
                ownerId: true,
              },
            },
          },
        },
        translator: {
          select: {
            id: true,
            username: true,
            displayName: true,
            avatar: true,
          },
        },
      },
      orderBy: [
        { submittedAt: 'desc' },
        { updatedAt: 'desc' },
      ],
      take: 100,
    })

    return NextResponse.json({
      success: true,
      data: assignments,
    }, {
      headers: {
        'Cache-Control': 'private, no-store, max-age=0',
      },
    })
  } catch (error) {
    console.error('CREATOR_TRANSLATIONS_INBOX_ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal memuat daftar terjemahan.',
      },
      { status: 500 }
    )
  }
}
