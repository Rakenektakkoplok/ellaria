import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'

import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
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

async function getRoles(userId: string, db: import('@prisma/client').PrismaClient) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      isBanned: true,
      userRoles: {
        select: { role: true },
      },
    },
  })

  if (!user || user.isBanned || !(await isActiveUser(userId, db))) return null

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

    const roles = await getRoles(session.user.id, db)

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

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format permintaan tidak valid.' },
        { status: 400 }
      )
    }

    const parsed = assignmentSchema.safeParse(body)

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

    const chapter = await db.chapter.findFirst({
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

    const translator = await db.user.findUnique({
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

    const translatorActive = await isActiveUser(translatorId, db)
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

    const assignmentResult = await db.$transaction(async (tx) => {
      const currentActor = await tx.user.findUnique({
        where: { id: session.user.id },
        select: {
          isBanned: true,
          role: true,
          userRoles: { select: { role: true } },
        },
      })
      const actorRoles = currentActor
        ? [currentActor.role, ...currentActor.userRoles.map((item) => item.role)]
        : []
      const canManageAllNow =
        !!currentActor &&
        !currentActor.isBanned &&
        actorRoles.some((role) => ['ADMIN', 'FOUNDER'].includes(role))
      const canManageNow =
        !!currentActor &&
        !currentActor.isBanned &&
        (canManageAllNow || actorRoles.includes('CREATOR'))

      if (!canManageNow) {
        return { ok: false as const, reason: 'ACCESS' as const }
      }

      const currentChapter = await tx.chapter.findFirst({
        where: {
          id: routeParams.chapterId,
          ...(canManageAllNow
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
          series: { select: { type: true, title: true } },
        },
      })

      if (!currentChapter) {
        return { ok: false as const, reason: 'NOT_FOUND' as const }
      }

      const currentIsNovel =
        String(currentChapter.contentType || currentChapter.series.type)
          .toUpperCase() === 'NOVEL'
      if (!currentIsNovel || !currentChapter.content?.trim()) {
        return { ok: false as const, reason: 'SOURCE_CHANGED' as const }
      }

      const currentTranslator = await tx.user.findUnique({
        where: { id: translatorId },
        select: {
          id: true,
          isBanned: true,
          role: true,
          userRoles: { select: { role: true } },
        },
      })
      const currentTranslatorRoles = currentTranslator
        ? [currentTranslator.role, ...currentTranslator.userRoles.map((item) => item.role)]
        : []

      if (
        !currentTranslator ||
        currentTranslator.isBanned ||
        !currentTranslatorRoles.includes('TRANSLATOR')
      ) {
        return { ok: false as const, reason: 'TRANSLATOR' as const }
      }

      const existing = await tx.translationAssignment.findUnique({
        where: {
          chapterId_translatorId: {
            chapterId: currentChapter.id,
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
        existing.sourceSnapshot !== currentChapter.content &&
        (
          existing.translatedContent.trim().length > 0 ||
          ['IN_PROGRESS', 'SUBMITTED', 'REVISION_REQUESTED', 'APPROVED'].includes(existing.status)
        )
      ) {
        return { ok: false as const, reason: 'SOURCE_CHANGED' as const }
      }

      const assignment = existing
        ? await tx.translationAssignment.update({
            where: { id: existing.id },
            data: {
              assignedById: session.user.id,
              sourceLanguage,
              targetLanguage,
              ...(existing.translatedContent.trim().length === 0
                ? { sourceSnapshot: currentChapter.content }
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
        : await tx.translationAssignment.create({
            data: {
              chapterId: currentChapter.id,
              translatorId,
              assignedById: session.user.id,
              sourceLanguage,
              targetLanguage,
              sourceSnapshot: currentChapter.content,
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

      return {
        ok: true as const,
        existing: !!existing,
        assignment,
        chapter: currentChapter,
      }
    }, { isolationLevel: 'Serializable' })

    if (!assignmentResult.ok) {
      const status =
        assignmentResult.reason === 'ACCESS' ? 403 :
        assignmentResult.reason === 'NOT_FOUND' ? 404 :
        assignmentResult.reason === 'TRANSLATOR' ? 404 : 409
      const message =
        assignmentResult.reason === 'ACCESS'
          ? 'Akses Creator sudah tidak tersedia.'
          : assignmentResult.reason === 'NOT_FOUND'
            ? 'Chapter tidak ditemukan atau akses ditolak.'
            : assignmentResult.reason === 'TRANSLATOR'
              ? 'Akun Translator tidak lagi tersedia.'
              : 'Naskah sumber berubah atau tugas memiliki hasil terjemahan. Periksa kembali sebelum membuat penugasan baru.'

      return NextResponse.json(
        { success: false, message },
        { status, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    const { assignment, chapter: currentChapter } = assignmentResult
    const wasExisting = assignmentResult.existing

    try {
      const shouldNotify = await shouldSendNotification(translatorId, 'TRANSLATION_ASSIGNED', new Date(), db)
      if (shouldNotify) {
        await db.notification.create({
          data: {
            userId: translatorId,
            type: 'TRANSLATION_ASSIGNED',
            title: 'Tugas Terjemahan Baru',
            message: `${currentChapter.series.title} — Chapter ${currentChapter.chapterNumber} menunggumu untuk diterjemahkan.`,
            data: {
              assignmentId: assignment.id,
              chapterId: currentChapter.id,
              seriesTitle: currentChapter.series.title,
            },
          },
        })
      }
    } catch (notificationError) {
      console.error('TRANSLATION_ASSIGNMENT_NOTIFICATION_ERROR:', notificationError)
    }

    return NextResponse.json({
      success: true,
      message: wasExisting
        ? 'Penugasan diperbarui tanpa menghapus draft Translator.'
        : 'Tugas berhasil diberikan kepada Translator.',
      data: assignment,
    })
  } catch (error) {
    console.error('TRANSLATION_ASSIGNMENT_ERROR:', error)

    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error.code === 'P2034' || error.code === 'P2002')
    ) {
      return NextResponse.json(
        { success: false, message: 'Penugasan sedang diperbarui atau sudah dibuat. Muat ulang lalu coba lagi.' },
        { status: 409, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal membuat penugasan terjemahan.',
      },
      { status: 500 }
    )
  }
  })
}
