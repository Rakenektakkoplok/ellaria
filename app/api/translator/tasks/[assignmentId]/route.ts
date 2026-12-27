import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'

import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'
import { isActiveUser } from '@/lib/users/is-active-user'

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

async function hasTranslatorAccess(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      userRoles: {
        select: { role: true },
      },
    },
  })

  if (!user || !(await isActiveUser(userId))) return false

  return [user.role, ...user.userRoles.map((item) => item.role)].some((role) =>
    ['TRANSLATOR', 'ADMIN', 'FOUNDER'].includes(role)
  )
}

async function getAssignment(assignmentId: string, userId: string, canManageAll = false) {
  return prisma.translationAssignment.findFirst({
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
  const routeParams = await params

  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login.' },
        { status: 401 }
      )
    }

    if (!(await hasTranslatorAccess(session.user.id))) {
      return NextResponse.json(
        {
          success: false,
          message: 'Akses Translator diperlukan atau akun tidak tersedia.',
        },
        { status: 403 }
      )
    }

    const userRoles = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { role: true, userRoles: { select: { role: true } } },
    })
    const canManageAll = [userRoles?.role, ...(userRoles?.userRoles.map(item => item.role) ?? [])]
      .some(role => role === 'ADMIN' || role === 'FOUNDER')

    const assignment = await getAssignment(
      routeParams.assignmentId,
      session.user.id,
      canManageAll
    )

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

    return NextResponse.json(
      { success: false, message: 'Gagal memuat tugas.' },
      { status: 500 }
    )
  }
}

export async function PUT(request: Request, { params }: Context) {
  const routeParams = await params

  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login.' },
        { status: 401 }
      )
    }

    if (!(await hasTranslatorAccess(session.user.id))) {
      return NextResponse.json(
        {
          success: false,
          message: 'Akses Translator diperlukan atau akun tidak tersedia.',
        },
        { status: 403 }
      )
    }

    const userRoles = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { role: true, userRoles: { select: { role: true } } },
    })
    const canManageAll = [userRoles?.role, ...(userRoles?.userRoles.map(item => item.role) ?? [])]
      .some(role => role === 'ADMIN' || role === 'FOUNDER')

    const assignment = await getAssignment(
      routeParams.assignmentId,
      session.user.id,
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

    const updated = await prisma.translationAssignment.updateMany({
      where: {
        id: assignment.id,
        ...(canManageAll ? {} : { translatorId: session.user.id }),
        status: {
          in: ['ASSIGNED', 'IN_PROGRESS', 'REVISION_REQUESTED'],
        },
      },
      data: {
        translatedContent: content,
        status: isSubmitted
          ? 'SUBMITTED'
          : assignment.status === 'REVISION_REQUESTED'
            ? 'REVISION_REQUESTED'
            : content.trim()
              ? 'IN_PROGRESS'
              : 'ASSIGNED',
        submittedAt: isSubmitted ? new Date() : null,
      },
    })

    if (updated.count === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Status tugas berubah. Muat ulang sebelum melanjutkan.',
        },
        { status: 409 }
      )
    }

    const result = await prisma.translationAssignment.findUnique({
      where: { id: assignment.id },
      select: {
        id: true,
        status: true,
        translatedContent: true,
        updatedAt: true,
        submittedAt: true,
        reviewNote: true,
      },
    })

    if (isSubmitted && assignment.assignedById) {
      try {
        const shouldNotify = await shouldSendNotification(
          assignment.assignedById,
          'TRANSLATION_SUBMITTED'
        )
        if (shouldNotify) {
          await prisma.notification.create({
            data: {
              userId: assignment.assignedById,
              type: 'TRANSLATION_SUBMITTED',
              title: 'Terjemahan Menunggu Pemeriksaan',
              message: `${assignment.chapter.series.title} — Chapter ${assignment.chapter.chapterNumber} sudah dikirim oleh Translator.`,
              data: {
                assignmentId: assignment.id,
                chapterId: assignment.chapter.id,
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

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal menyimpan terjemahan.',
      },
      { status: 500 }
    )
  }
}
