import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'

import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { isActiveUser } from '@/lib/users/is-active-user'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'

type Context = {
  params: Promise<{
    chapterId: string
  }>
}

const assignmentSchema = z.object({
  translatorId: z.string().min(1),
  sourceLanguage: z.string().trim().min(2).max(50),
  targetLanguage: z.string().trim().min(2).max(50),
})

async function getRoles(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      isBanned: true,
      userRoles: {
        select: { role: true },
      },
    },
  })

  if (!user || user.isBanned || !(await isActiveUser(userId))) return null

  return Array.from(
    new Set([
      user.role,
      ...user.userRoles.map((item) => item.role),
    ])
  )
}

export async function POST(
  request: Request,
  { params }: Context
) {
  const routeParams = await params

  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login.' },
        { status: 401 }
      )
    }

    const roles = await getRoles(session.user.id)

    if (!roles) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak tersedia.' },
        { status: 403 }
      )
    }

    const canManage = roles.some((role) =>
      ['CREATOR', 'ADMIN', 'FOUNDER'].includes(role)
    )

    if (!canManage) {
      return NextResponse.json(
        { success: false, message: 'Akses ditolak.' },
        { status: 403 }
      )
    }

    const parsed = assignmentSchema.safeParse(
      await request.json()
    )

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message:
            parsed.error.issues[0]?.message ||
            'Data penugasan tidak valid.',
        },
        { status: 400 }
      )
    }

    const {
      translatorId,
      sourceLanguage,
      targetLanguage,
    } = parsed.data

    if (
      sourceLanguage.toLowerCase() ===
      targetLanguage.toLowerCase()
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Bahasa sumber dan target harus berbeda.',
        },
        { status: 400 }
      )
    }

    const isAdmin = roles.some((role) =>
      ['ADMIN', 'FOUNDER'].includes(role)
    )

    const chapter = await prisma.chapter.findFirst({
      where: {
        id: routeParams.chapterId,
        ...(isAdmin
          ? {}
          : {
              series: {
                OR: [
                  { ownerId: session.user.id },
                  { creator: { is: { userId: session.user.id } } },
                ],
              },
            }),
      },
      select: {
        id: true,
        chapterNumber: true,
        title: true,
        content: true,
        contentType: true,
        series: {
          select: {
            type: true,
            title: true,
          },
        },
      },
    })

    if (!chapter) {
      return NextResponse.json(
        {
          success: false,
          message: 'Chapter tidak ditemukan atau bukan milikmu.',
        },
        { status: 404 }
      )
    }

    const isNovel =
      String(chapter.contentType || chapter.series.type)
        .toUpperCase() === 'NOVEL'

    if (!isNovel || !chapter.content?.trim()) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Hanya chapter Novel yang sudah memiliki naskah yang dapat ditugaskan.',
        },
        { status: 409 }
      )
    }

    const translator = await prisma.user.findUnique({
      where: { id: translatorId },
      select: {
        id: true,
        isBanned: true,
        role: true,
        userRoles: {
          select: { role: true },
        },
      },
    })

    const translatorActive = await isActiveUser(translatorId)
    if (!translator || translator.isBanned || !translatorActive) {
      return NextResponse.json(
        {
          success: false,
          message: 'Akun Translator tidak tersedia.',
        },
        { status: 404 }
      )
    }

    const translatorRoles = [
      translator.role,
      ...translator.userRoles.map((item) => item.role),
    ]

    if (!translatorRoles.includes('TRANSLATOR')) {
      return NextResponse.json(
        {
          success: false,
          message: 'Pengguna tersebut bukan Translator.',
        },
        { status: 400 }
      )
    }

    const existing = await prisma.translationAssignment.findUnique({
      where: {
        chapterId_translatorId: {
          chapterId: chapter.id,
          translatorId,
        },
      },
      select: {
        id: true,
        status: true,
        sourceSnapshot: true,
        translatedContent: true,
      },
    })

    if (
      existing &&
      existing.sourceSnapshot !== chapter.content &&
      (
        existing.translatedContent.trim().length > 0 ||
        ['IN_PROGRESS', 'SUBMITTED', 'REVISION_REQUESTED', 'APPROVED'].includes(existing.status)
      )
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Naskah sumber sudah berubah sementara tugas ini memiliki hasil terjemahan. Buat penugasan kepada Translator lain agar hasil lama tetap aman.',
        },
        { status: 409 }
      )
    }

    const assignment = existing
      ? await prisma.translationAssignment.update({
          where: { id: existing.id },
          data: {
            assignedById: session.user.id,
            sourceLanguage,
            targetLanguage,
            ...(existing.translatedContent.trim().length === 0
              ? { sourceSnapshot: chapter.content }
              : {}),
          },
          select: {
            id: true,
            chapterId: true,
            translatorId: true,
            sourceLanguage: true,
            targetLanguage: true,
            status: true,
            assignedAt: true,
          },
        })
      : await prisma.translationAssignment.create({
          data: {
            chapterId: chapter.id,
            translatorId,
            assignedById: session.user.id,
            sourceLanguage,
            targetLanguage,
            sourceSnapshot: chapter.content,
            translatedContent: '',
            status: 'ASSIGNED',
          },
          select: {
            id: true,
            chapterId: true,
            translatorId: true,
            sourceLanguage: true,
            targetLanguage: true,
            status: true,
            assignedAt: true,
          },
        })

    try {
      const shouldNotify = await shouldSendNotification(
        translatorId,
        'TRANSLATION_ASSIGNED'
      )
      if (shouldNotify) {
        await prisma.notification.create({
          data: {
            userId: translatorId,
            type: 'TRANSLATION_ASSIGNED',
            title: 'Tugas Terjemahan Baru',
            message: `${chapter.series.title} — Chapter ${chapter.chapterNumber} menunggumu untuk diterjemahkan.`,
            data: {
              assignmentId: assignment.id,
              chapterId: chapter.id,
              seriesTitle: chapter.series.title,
            },
          },
        })
      }
    } catch (notificationError) {
      console.error('TRANSLATION_ASSIGNMENT_NOTIFICATION_ERROR:', notificationError)
    }

    return NextResponse.json({
      success: true,
      message: existing
        ? 'Penugasan diperbarui tanpa menghapus draft Translator.'
        : 'Tugas berhasil diberikan kepada Translator.',
      data: assignment,
    })
  } catch (error) {
    console.error('TRANSLATION_ASSIGNMENT_ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal membuat penugasan terjemahan.',
      },
      { status: 500 }
    )
  }
}
