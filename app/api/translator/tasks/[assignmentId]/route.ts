import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'

import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'
import { isActiveUser } from '@/lib/users/is-active-user'
import type { PrismaClient } from '@prisma/client'

type Context = {
  params: Promise<{
    assignmentId: string
  }>
}

const updateSchema = z.object({
  translatedContent: z.string().max(
    300000,
    'Terjemahan maksimal 300.000 karakter.'
  ),
  submit: z.boolean().optional().default(false),
})

async function hasTranslatorAccess(userId: string, db: PrismaClient) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      userRoles: {
        select: { role: true },
      },
    },
  })

  if (!user || !(await isActiveUser(userId, db))) return false

  return [user.role, ...user.userRoles.map((item) => item.role)].map((role) => String(role).toUpperCase()).some((role) =>
    ['TRANSLATOR', 'ADMIN', 'FOUNDER'].includes(role)
  )
}

async function getAssignment(assignmentId: string, userId: string, db: PrismaClient, canManageAll = false) {
  return db.translationAssignment.findFirst({
    where: {
      id: assignmentId,
      ...(canManageAll ? {} : { translatorId: userId }),
    },
    select: {
      id: true,
      sourceLanguage: true,
      targetLanguage: true,
      sourceSnapshot: true,
      translatedContent: true,
      status: true,
      reviewNote: true,
      submittedAt: true,
      assignedById: true,
      chapter: {
        select: {
          id: true,
          chapterNumber: true,
          title: true,
          series: {
            select: {
              title: true,
              slug: true,
            },
          },
        },
      },
    },
  })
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

    const accessResult = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: session.user.id },
        select: {
          isBanned: true,
          role: true,
          userRoles: { select: { role: true } },
        },
      })

      if (!actor || actor.isBanned) {
        return { assignment: null, reason: 'ACCESS' as const }
      }

      const roles = [actor.role, ...actor.userRoles.map((item) => item.role)].map((role) => String(role).toUpperCase())
      const canManageAll = roles.some((role) =>
        ['ADMIN', 'FOUNDER'].includes(role)
      )
      const canTranslate = roles.some((role) =>
        ['TRANSLATOR', 'ADMIN', 'FOUNDER'].includes(role)
      )

      if (!canTranslate) {
        return { assignment: null, reason: 'ACCESS' as const }
      }

      const assignment = await tx.translationAssignment.findFirst({
        where: {
          id: routeParams.assignmentId,
          ...(canManageAll ? {} : { translatorId: session.user.id }),
        },
        select: {
          id: true,
          sourceLanguage: true,
          targetLanguage: true,
          sourceSnapshot: true,
          translatedContent: true,
          status: true,
          reviewNote: true,
          submittedAt: true,
          assignedById: true,
          chapter: {
            select: {
              id: true,
              chapterNumber: true,
              title: true,
              series: {
                select: {
                  title: true,
                  slug: true,
                },
              },
            },
          },
        },
      })

      return { assignment, reason: assignment ? 'OK' as const : 'NOT_FOUND' as const }
    }, { isolationLevel: 'Serializable' })

    if (accessResult.reason === 'ACCESS') {
      return NextResponse.json(
        { success: false, message: 'Akses Translator diperlukan atau akun tidak tersedia.' },
        { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    const assignment = accessResult.assignment
    if (!assignment) {
      return NextResponse.json(
        { success: false, message: 'Tugas tidak ditemukan.' },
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
    console.error('TRANSLATION_TASK_GET_ERROR:', error)

    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2034'
    ) {
      return NextResponse.json(
        { success: false, message: 'Akses tugas sedang diperbarui. Muat ulang lalu coba lagi.' },
        { status: 409, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    return NextResponse.json(
      { success: false, message: 'Gagal memuat tugas.' },
      { status: 500, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    )
  }
  })
}

export async function PUT(request: Request, { params }: Context) {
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

    if (!(await hasTranslatorAccess(session.user.id, db))) {
      return NextResponse.json(
        {
          success: false,
          message: 'Akses Translator diperlukan atau akun tidak tersedia.',
        },
        { status: 403 }
      )
    }

    const userRoles = await db.user.findUnique({
      where: { id: session.user.id },
      select: { role: true, userRoles: { select: { role: true } } },
    })
    const canManageAll = [userRoles?.role, ...(userRoles?.userRoles.map(item => item.role) ?? [])]
      .map(role => String(role).toUpperCase())
      .some(role => role === 'ADMIN' || role === 'FOUNDER')

    const assignment = await getAssignment(
      routeParams.assignmentId,
      session.user.id,
      db,
      canManageAll
    )

    if (!assignment) {
      return NextResponse.json(
        { success: false, message: 'Tugas tidak ditemukan.' },
        { status: 404 }
      )
    }

    if (assignment.status === 'APPROVED') {
      return NextResponse.json(
        {
          success: false,
          message: 'Terjemahan sudah disetujui dan tidak dapat diedit.',
        },
        { status: 409 }
      )
    }

    if (assignment.status === 'SUBMITTED') {
      return NextResponse.json(
        {
          success: false,
          message: 'Terjemahan sedang diperiksa Creator. Tunggu hasil pemeriksaan.',
        },
        { status: 409 }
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

    const parsed = updateSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message:
            parsed.error.issues[0]?.message ||
            'Data terjemahan tidak valid.',
        },
        { status: 400 }
      )
    }

    const content = parsed.data.translatedContent
    const isSubmitted = parsed.data.submit

    if (isSubmitted && !content.trim()) {
      return NextResponse.json(
        {
          success: false,
          message: 'Isi terjemahan sebelum mengirim tugas.',
        },
        { status: 400 }
      )
    }

    const updateResult = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: session.user.id },
        select: {
          isBanned: true,
          role: true,
          userRoles: { select: { role: true } },
        },
      })

      if (!actor || actor.isBanned) {
        return { count: 0, reason: 'ACCESS' as const }
      }

      const currentRoles = [
        actor.role,
        ...actor.userRoles.map((item) => item.role),
      ].map((role) => String(role).toUpperCase())
      const canManageAllNow = currentRoles.some((role) =>
        ['ADMIN', 'FOUNDER'].includes(role)
      )
      const canTranslateNow = currentRoles.some((role) =>
        ['TRANSLATOR', 'ADMIN', 'FOUNDER'].includes(role)
      )

      if (!canTranslateNow) {
        return { count: 0, reason: 'ACCESS' as const }
      }

      const currentAssignment = await tx.translationAssignment.findFirst({
        where: {
          id: assignment.id,
          ...(canManageAllNow ? {} : { translatorId: session.user.id }),
        },
        select: {
          id: true,
          status: true,
          assignedById: true,
          chapter: {
            select: {
              id: true,
              chapterNumber: true,
              series: { select: { title: true } },
            },
          },
        },
      })

      if (!currentAssignment) {
        return { count: 0, reason: 'NOT_FOUND' as const }
      }

      if (!['ASSIGNED', 'IN_PROGRESS', 'REVISION_REQUESTED'].includes(currentAssignment.status)) {
        return { count: 0, reason: 'CONFLICT' as const }
      }

      const nextStatus = isSubmitted
        ? 'SUBMITTED'
        : currentAssignment.status === 'REVISION_REQUESTED'
          ? 'REVISION_REQUESTED'
          : content.trim()
            ? 'IN_PROGRESS'
            : 'ASSIGNED'

      const changed = await tx.translationAssignment.updateMany({
        where: {
          id: currentAssignment.id,
          status: currentAssignment.status,
          ...(canManageAllNow ? {} : { translatorId: session.user.id }),
        },
        data: {
          translatedContent: content,
          status: nextStatus,
          submittedAt: isSubmitted ? new Date() : null,
        },
      })

      if (changed.count !== 1) {
        return { count: 0, reason: 'CONFLICT' as const }
      }

      const result = await tx.translationAssignment.findUnique({
        where: { id: currentAssignment.id },
        select: {
          id: true,
          status: true,
          translatedContent: true,
          updatedAt: true,
          submittedAt: true,
          reviewNote: true,
          assignedById: true,
        },
      })

      return {
        count: 1,
        reason: 'OK' as const,
        result,
        assignedById: currentAssignment.assignedById,
        chapter: currentAssignment.chapter,
      }
    }, { isolationLevel: 'Serializable' })

    if (updateResult.count === 0) {
      const status = updateResult.reason === 'ACCESS'
        ? 403
        : updateResult.reason === 'NOT_FOUND'
          ? 404
          : 409

      return NextResponse.json(
        {
          success: false,
          message: updateResult.reason === 'ACCESS'
            ? 'Akses Translator sudah tidak tersedia.'
            : updateResult.reason === 'NOT_FOUND'
              ? 'Tugas tidak ditemukan atau bukan milikmu.'
              : 'Status tugas berubah. Muat ulang sebelum melanjutkan.',
        },
        { status, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    const result = updateResult.result
    const notificationRecipientId = updateResult.assignedById

    if (isSubmitted && notificationRecipientId) {
      try {
        const shouldNotify = await shouldSendNotification(notificationRecipientId, 'TRANSLATION_SUBMITTED', new Date(), db)
        if (shouldNotify) {
          await db.notification.create({
            data: {
              userId: notificationRecipientId,
              type: 'TRANSLATION_SUBMITTED',
              title: 'Terjemahan Menunggu Pemeriksaan',
              message: `${updateResult.chapter.series.title} — Chapter ${updateResult.chapter.chapterNumber} sudah dikirim oleh Translator.`,
              data: {
                assignmentId: assignment.id,
                chapterId: updateResult.chapter.id,
              },
            },
          })
        }
      } catch (notificationError) {
        console.error('TRANSLATION_SUBMISSION_NOTIFICATION_ERROR:', notificationError)
      }
    }

    return NextResponse.json({
      success: true,
      message: isSubmitted
        ? 'Terjemahan berhasil dikirim.'
        : 'Draft terjemahan berhasil disimpan.',
      data: result,
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('TRANSLATION_TASK_UPDATE_ERROR:', error)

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
        message: 'Gagal menyimpan terjemahan.',
      },
      { status: 500 }
    )
  }
  })
}
