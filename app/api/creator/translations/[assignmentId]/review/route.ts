import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'

import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'

type Context = {
  params: Promise<{
    assignmentId: string
  }>
}

const reviewSchema = z.object({
  status: z.enum(['APPROVED', 'REVISION_REQUESTED']),
  reviewNote: z.string().trim().max(
    5000,
    'Catatan maksimal 5.000 karakter.'
  ).optional().default(''),
})

export async function PATCH(request: Request, { params }: Context) {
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
    const isAdmin = roles.some((role) =>
      ['ADMIN', 'FOUNDER'].includes(role)
    )

    if (!isAdmin && !roles.includes('CREATOR')) {
      return NextResponse.json(
        { success: false, message: 'Akses Creator diperlukan.' },
        { status: 403 }
      )
    }

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format JSON tidak valid.' },
        { status: 400, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    const parsed = reviewSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: parsed.error.issues[0]?.message || 'Data pemeriksaan tidak valid.',
        },
        { status: 400 }
      )
    }

    const { status, reviewNote } = parsed.data

    if (status === 'REVISION_REQUESTED' && !reviewNote) {
      return NextResponse.json(
        {
          success: false,
          message: 'Tulis catatan agar Translator tahu bagian yang perlu diperbaiki.',
        },
        { status: 400 }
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
        status: true,
        translatorId: true,
        chapter: {
          select: {
            chapterNumber: true,
            series: { select: { title: true } },
          },
        },
      },
    })

    if (!assignment) {
      return NextResponse.json(
        { success: false, message: 'Tugas tidak ditemukan atau bukan milikmu.' },
        { status: 404 }
      )
    }

    if (assignment.status !== 'SUBMITTED') {
      return NextResponse.json(
        {
          success: false,
          message: 'Hanya terjemahan yang sudah dikirim yang bisa diperiksa.',
        },
        { status: 409 }
      )
    }

    const updated = await db.$transaction(async (tx) => {
      // Recheck the actor's current roles and assignment ownership in the same
      // transaction; an earlier ADMIN/FOUNDER session must not retain access.
      const currentActor = await tx.user.findUnique({
        where: { id: session.user.id },
        select: {
          isBanned: true,
          role: true,
          userRoles: { select: { role: true } },
        },
      })
      const currentRoles = currentActor
        ? [currentActor.role, ...currentActor.userRoles.map((item) => item.role)]
        : []
      const currentIsAdmin =
        !!currentActor &&
        !currentActor.isBanned &&
        currentRoles.some((role) => ['ADMIN', 'FOUNDER'].includes(role))
      const currentCanReview =
        !!currentActor &&
        !currentActor.isBanned &&
        (currentIsAdmin || currentRoles.includes('CREATOR'))

      if (!currentCanReview) {
        return { count: 0, reason: 'ACCESS' as const }
      }

      const currentAssignment = await tx.translationAssignment.findFirst({
        where: {
          id: assignment.id,
          status: 'SUBMITTED',
          ...(currentIsAdmin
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
        select: { id: true, status: true },
      })

      if (!currentAssignment) {
        return { count: 0, reason: 'CONFLICT' as const }
      }

      const changed = await tx.translationAssignment.updateMany({
        where: {
          id: currentAssignment.id,
          status: 'SUBMITTED',
        },
        data: {
          status,
          reviewNote: status === 'REVISION_REQUESTED' ? reviewNote : null,
        },
      })

      if (changed.count === 1) {
        await tx.auditLog.create({
          data: {
            userId: session.user.id,
            action: status === 'APPROVED' ? 'TRANSLATION_APPROVED' : 'TRANSLATION_REVISION_REQUESTED',
            targetId: assignment.id,
            targetType: 'TRANSLATION_ASSIGNMENT',
            details: {
              previousStatus: currentAssignment.status,
              status,
              reviewNote: status === 'REVISION_REQUESTED' ? reviewNote : null,
            },
          },
        })
      }

      return { count: changed.count, reason: 'OK' as const }
    }, { isolationLevel: 'Serializable' })

    if (updated.count === 0) {
      return NextResponse.json(
        {
          success: false,
          message: updated.reason === 'ACCESS'
            ? 'Akses Creator sudah tidak tersedia.'
            : 'Status tugas sudah berubah atau akses tidak lagi tersedia. Muat ulang halaman.',
        },
        {
          status: updated.reason === 'ACCESS' ? 403 : 409,
          headers: { 'Cache-Control': 'private, no-store, max-age=0' },
        }
      )
    }

    try {
      const shouldNotify = await shouldSendNotification(assignment.translatorId, 'TRANSLATION_REVIEWED', new Date(), db)
      if (shouldNotify) {
        await db.notification.create({
          data: {
            userId: assignment.translatorId,
            type: 'TRANSLATION_REVIEWED',
            title: status === 'APPROVED' ? 'Terjemahan Disetujui' : 'Revisi Terjemahan',
            message: status === 'APPROVED'
              ? `${assignment.chapter.series.title} — Chapter ${assignment.chapter.chapterNumber} telah disetujui.`
              : `Ada catatan revisi untuk ${assignment.chapter.series.title} — Chapter ${assignment.chapter.chapterNumber}.`,
            data: {
              assignmentId: assignment.id,
              status,
              reviewNote: status === 'REVISION_REQUESTED' ? reviewNote : null,
            },
          },
        })
      }
    } catch (notificationError) {
      console.error('TRANSLATION_REVIEW_NOTIFICATION_ERROR:', notificationError)
    }

    return NextResponse.json({
      success: true,
      message:
        status === 'APPROVED'
          ? 'Terjemahan berhasil disetujui.'
          : 'Catatan revisi berhasil dikirim kepada Translator.',
      data: {
        id: assignment.id,
        status,
        reviewNote: status === 'REVISION_REQUESTED' ? reviewNote : null,
      },
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('CREATOR_TRANSLATION_REVIEW_ERROR:', error)

    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2034'
    ) {
      return NextResponse.json(
        { success: false, message: 'Tugas sedang diperbarui. Muat ulang lalu coba lagi.' },
        { status: 409, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal memproses pemeriksaan terjemahan.',
      },
      { status: 500 }
    )
  }
  })
}
