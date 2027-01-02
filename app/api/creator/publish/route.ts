
import { NextResponse } from 'next/server'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'
import { z } from 'zod'

const publishSchema = z.object({
  seriesId: z.string().optional(),
  chapterId: z.string().optional(),
  published: z.boolean(),
}).superRefine((value, ctx) => {
  if (Boolean(value.seriesId) === Boolean(value.chapterId)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['seriesId'],
      message: 'Pilih tepat satu target publikasi: series atau chapter.',
    })
  }
})

const revenuePolicySchema = z.object({
  minCreatorSharePercent: z.number().min(0).max(100),
  maxCreatorSharePercent: z.number().min(0).max(100),
  schemes: z.array(z.object({
    key: z.string(),
    name: z.string(),
    creatorSharePercent: z.number().min(0).max(100),
    active: z.boolean(),
  })),
})

async function getCurrentUserRoles(userId: string, db: import('@prisma/client').PrismaClient) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      isBanned: true,
      role: true,
      userRoles: { select: { role: true } },
    },
  })

  if (!user || user.isBanned || !(await isActiveUser(userId, db))) return null

  return Array.from(new Set([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ]))
}

async function notifyFollowers(
  creatorId: string,
  type: 'NEW_SERIES' | 'NEW_CHAPTER',
  title: string,
  message: string,
  data: { seriesId: string; chapterId?: string },
  db: import('@prisma/client').PrismaClient
) {
  const followers = await db.follow.findMany({
    where: { followingId: creatorId },
    select: { followerId: true },
  })

  if (followers.length === 0) return

  const eligibleFollowers = await Promise.all(
    followers.map(async (follow) => {
      const allowed = await shouldSendNotification(follow.followerId, type, new Date(), db)

      return allowed ? follow.followerId : null
    })
  )

  const recipientIds = eligibleFollowers.filter(
    (id): id is string => id !== null
  )

  if (recipientIds.length === 0) return

  await db.notification.createMany({
    data: recipientIds.map((userId) => ({
      userId,
      type,
      title,
      message,
      data,
    })),
  })
}

export async function PUT(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const roles = await getCurrentUserRoles(session.user.id, db)

    if (!roles) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak tersedia atau diblokir' },
        { status: 403 }
      )
    }

    const canPublish = roles.some((role) =>
      ['CREATOR', 'ADMIN', 'FOUNDER'].includes(role)
    )

    const canManageAll = roles.some((role) =>
      ['ADMIN', 'FOUNDER'].includes(role)
    )

    if (!canPublish) {
      return NextResponse.json(
        { success: false, message: 'Forbidden' },
        { status: 403 }
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format JSON tidak valid.' },
        { status: 400 }
      )
    }
    const validated = publishSchema.parse(body)

    if (!validated.seriesId && !validated.chapterId) {
      return NextResponse.json(
        { success: false, message: 'Series atau chapter harus dipilih' },
        { status: 400 }
      )
    }

    const publication = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: session.user.id },
        select: {
          isBanned: true,
          role: true,
          userRoles: { select: { role: true } },
        },
      })

      const currentRoles = actor
        ? [actor.role, ...actor.userRoles.map((item) => item.role)]
        : []
      const canPublishNow =
        !!actor &&
        !actor.isBanned &&
        currentRoles.some((role) =>
          ['CREATOR', 'ADMIN', 'FOUNDER'].includes(role)
        )
      const canManageAllNow =
        !!actor &&
        !actor.isBanned &&
        currentRoles.some((role) =>
          ['ADMIN', 'FOUNDER'].includes(role)
        )

      if (!canPublishNow) {
        return { ok: false as const, reason: 'ACCESS' as const }
      }

      const validateRevenue = async (ownerId: string | null) => {
        if (!ownerId) return false
        const [profile, setting] = await Promise.all([
          tx.creatorProfile.findUnique({
            where: { userId: ownerId },
            select: { revenueSchemeKey: true },
          }),
          tx.siteSetting.findUnique({
            where: { key: 'creator_revenue_policy' },
            select: { value: true },
          }),
        ])
        if (!profile?.revenueSchemeKey || !setting?.value) return false
        const parsedPolicy = revenuePolicySchema.safeParse(setting.value)
        if (!parsedPolicy.success) return false
        const policy = parsedPolicy.data
        if (policy.minCreatorSharePercent > policy.maxCreatorSharePercent) return false
        return policy.schemes.some((scheme) =>
          scheme.key === profile.revenueSchemeKey &&
          scheme.active &&
          scheme.creatorSharePercent >= policy.minCreatorSharePercent &&
          scheme.creatorSharePercent <= policy.maxCreatorSharePercent
        )
      }

      if (validated.seriesId) {
        const series = await tx.series.findFirst({
          where: {
            id: validated.seriesId,
            ...(canManageAllNow
              ? {}
              : {
                  OR: [
                    { ownerId: session.user.id },
                    { creator: { is: { userId: session.user.id } } },
                  ],
                }),
          },
          include: {
            owner: { select: { role: true, userRoles: { select: { role: true } } } },
            creator: { select: { userId: true, user: { select: { role: true, userRoles: { select: { role: true } } } } } },
          },
        })

        if (!series) {
          return { ok: false as const, reason: 'NOT_FOUND' as const }
        }
        const seriesOwnerRoles = [
          ...(series.owner ? [series.owner.role] : []),
          ...(series.owner?.userRoles.map((item) => item.role) ?? []),
          ...(series.creator?.user ? [series.creator.user.role] : []),
          ...(series.creator?.user?.userRoles.map((item) => item.role) ?? []),
        ]
        if (seriesOwnerRoles.includes('FOUNDER') && !currentRoles.includes('FOUNDER')) {
          return { ok: false as const, reason: 'FOUNDER_PROTECTED' as const }
        }

        const creatorUserId = series.creator?.userId ?? series.ownerId
        if (validated.published) {
          const premiumChapters = await tx.chapter.count({
            where: { seriesId: series.id, isPremium: true },
          })
          if (premiumChapters > 0 && !(await validateRevenue(creatorUserId))) {
            return { ok: false as const, reason: 'REVENUE' as const }
          }
        }

        const changed = await tx.series.updateMany({
          where: { id: series.id, published: series.published },
          data: { published: validated.published },
        })
        if (changed.count !== 1) {
          return { ok: false as const, reason: 'CONFLICT' as const }
        }

        return {
          ok: true as const,
          notify: validated.published && !series.published && !!creatorUserId,
          creatorUserId,
          type: 'NEW_SERIES' as const,
          title: 'Series Baru',
          message: `Series baru telah dipublikasikan: ${series.title}`,
          data: { seriesId: series.id },
          db,
        }
      }

      const chapter = await tx.chapter.findFirst({
        where: {
          id: validated.chapterId!,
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
        include: {
          series: {
            include: {
              owner: { select: { role: true, userRoles: { select: { role: true } } } },
              creator: { select: { userId: true, user: { select: { role: true, userRoles: { select: { role: true } } } } } },
            },
          },
          images: { select: { id: true } },
        },
      })

      if (!chapter) {
        return { ok: false as const, reason: 'NOT_FOUND' as const }
      }
      const chapterOwnerRoles = [
        ...(chapter.series.owner ? [chapter.series.owner.role] : []),
        ...(chapter.series.owner?.userRoles.map((item) => item.role) ?? []),
        ...(chapter.series.creator?.user ? [chapter.series.creator.user.role] : []),
        ...(chapter.series.creator?.user?.userRoles.map((item) => item.role) ?? []),
      ]
      if (chapterOwnerRoles.includes('FOUNDER') && !currentRoles.includes('FOUNDER')) {
        return { ok: false as const, reason: 'FOUNDER_PROTECTED' as const }
      }

      const creatorUserId = chapter.series.creator?.userId ?? chapter.series.ownerId
      if (validated.published) {
        const isNovel = String(chapter.contentType || '').toUpperCase() === 'NOVEL'
        const hasContent = isNovel
          ? Boolean(chapter.content?.trim())
          : chapter.images.length > 0

        if (!hasContent) {
          return { ok: false as const, reason: 'CONTENT' as const, isNovel }
        }

        if (chapter.isPremium && !(await validateRevenue(creatorUserId))) {
          return { ok: false as const, reason: 'REVENUE' as const }
        }
      }

      const changed = await tx.chapter.updateMany({
        where: { id: chapter.id, isPublished: chapter.isPublished },
        data: { isPublished: validated.published },
      })
      if (changed.count !== 1) {
        return { ok: false as const, reason: 'CONFLICT' as const }
      }

      return {
        ok: true as const,
        notify: validated.published && !chapter.isPublished && !!creatorUserId,
        creatorUserId,
        type: 'NEW_CHAPTER' as const,
        title: 'Chapter Baru',
        message: `Chapter baru ${chapter.chapterNumber} dari ${chapter.series.title} telah dipublikasikan`,
        data: { seriesId: chapter.seriesId, chapterId: chapter.id },
      }
    }, { isolationLevel: 'Serializable' })

    if (!publication.ok) {
      if (publication.reason === 'ACCESS') {
        return NextResponse.json({ success: false, message: 'Akses Creator sudah tidak tersedia.' }, { status: 403 })
      }
      if (publication.reason === 'NOT_FOUND') {
        return NextResponse.json({ success: false, message: 'Series atau chapter tidak ditemukan atau akses ditolak.' }, { status: 404 })
      }
      if (publication.reason === 'FOUNDER_PROTECTED') {
        return NextResponse.json({ success: false, message: 'Karya milik Founder hanya dapat dipublikasikan atau diubah oleh Founder.' }, { status: 403 })
      }
      if (publication.reason === 'REVENUE') {
        return NextResponse.json({
          success: false,
          code: 'CREATOR_REVENUE_SCHEME_REQUIRED',
          message: 'Pilih skema pendapatan yang aktif sebelum mempublikasikan konten Premium.',
        }, { status: 409 })
      }
      if (publication.reason === 'CONTENT') {
        return NextResponse.json({
          success: false,
          code: 'CHAPTER_CONTENT_REQUIRED',
          message: publication.isNovel
            ? 'Isi Novel masih kosong. Simpan isi chapter sebelum menerbitkannya.'
            : 'Tambahkan minimal satu halaman gambar sebelum menerbitkan chapter.',
        }, { status: 409 })
      }
      return NextResponse.json({
        success: false,
        message: 'Status publikasi berubah. Muat ulang lalu coba lagi.',
      }, { status: 409 })
    }

    if (publication.notify && publication.creatorUserId) {
      try {
        await notifyFollowers(
          publication.creatorUserId,
          publication.type,
          publication.title,
          publication.message,
          publication.data,
          db,
        )
      } catch (notificationError) {
        console.error('CREATOR_PUBLICATION_NOTIFICATION_ERROR:', notificationError)
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Status publikasi diperbarui',
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, message: 'Input tidak valid' },
        { status: 400 }
      )
    }

    console.error('CREATOR_PUBLISH_ERROR:', error)

    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2034'
    ) {
      return NextResponse.json(
        { success: false, message: 'Konten sedang diperbarui. Muat ulang lalu coba lagi.' },
        { status: 409 }
      )
    }

    return NextResponse.json(
      { success: false, message: 'Internal server error' },
      { status: 500 }
    )
  }
  })
}
    
