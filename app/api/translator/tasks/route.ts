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

    const taskResult = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: session.user.id },
        select: {
          isBanned: true,
          role: true,
          userRoles: { select: { role: true } },
        },
      })

      if (!actor || actor.isBanned || !(await isActiveUser(session.user.id, db))) {
        return { tasks: null, reason: 'ACCESS' as const }
      }

      const roles = [actor.role, ...actor.userRoles.map((item) => item.role)].map((role) => String(role).toUpperCase())
      const canManageAll = roles.some((role) =>
        ['ADMIN', 'FOUNDER'].includes(role)
      )
      const canTranslate = canManageAll || roles.includes('TRANSLATOR')

      if (!canTranslate) {
        return { tasks: null, reason: 'ACCESS' as const }
      }

      const tasks = await tx.translationAssignment.findMany({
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
        orderBy: { updatedAt: 'desc' },
      })

      return { tasks, reason: 'OK' as const }
    }, { isolationLevel: 'Serializable' })

    if (taskResult.reason === 'ACCESS') {
      return NextResponse.json(
        { success: false, message: 'Akses Translator diperlukan atau akun tidak tersedia.' },
        { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    const tasks = taskResult.tasks ?? []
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

    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2034'
    ) {
      return NextResponse.json(
        { success: false, message: 'Daftar tugas sedang diperbarui. Muat ulang lalu coba lagi.' },
        { status: 409, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal memuat daftar tugas.',
      },
      { status: 500, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    )
  }
  })
}
