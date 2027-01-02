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

    const inboxResult = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: session.user.id },
        select: {
          isBanned: true,
          role: true,
          userRoles: { select: { role: true } },
        },
      })

      if (!actor || actor.isBanned) {
        return { assignments: null, reason: 'ACCESS' as const }
      }

      const roles = [actor.role, ...actor.userRoles.map((item) => item.role)]
      const isAdmin = roles.some((role) =>
        ['ADMIN', 'FOUNDER'].includes(role)
      )
      const canManage = isAdmin || roles.includes('CREATOR')

      if (!canManage) {
        return { assignments: null, reason: 'ACCESS' as const }
      }

      const assignments = await tx.translationAssignment.findMany({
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

      return { assignments, reason: 'OK' as const }
    }, { isolationLevel: 'Serializable' })

    if (inboxResult.reason === 'ACCESS') {
      return NextResponse.json(
        { success: false, message: 'Akses Creator diperlukan atau akun tidak tersedia.' },
        { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    const assignments = inboxResult.assignments ?? []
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

    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2034'
    ) {
      return NextResponse.json(
        { success: false, message: 'Akses daftar terjemahan sedang diperbarui. Muat ulang lalu coba lagi.' },
        { status: 409, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal memuat daftar terjemahan.',
      },
      { status: 500, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    )
  }
  })
}
