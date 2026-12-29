
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'
import { isActiveUser } from '@/lib/users/is-active-user'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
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

async function getCurrentUserRoles(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      isBanned: true,
      role: true,
      userRoles: { select: { role: true } },
    },
  })

  if (!user || user.isBanned || !(await isActiveUser(userId))) return null

  return Array.from(new Set([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ]))
}

async function hasValidRevenueScheme(ownerId: string) {
  const [profile, setting] = await Promise.all([
    prisma.creatorProfile.findUnique({
      where: { userId: ownerId },
      select: { revenueSchemeKey: true },
    }),
    prisma.siteSetting.findUnique({
      where: { key: 'creator_revenue_policy' },
      select: { value: true },
    }),
  ])

  if (!profile?.revenueSchemeKey || !setting?.value) {
    return false
  }

  const parsed = revenuePolicySchema.safeParse(setting.value)

  if (!parsed.success) return false

  const policy = parsed.data

  if (
    policy.minCreatorSharePercent > policy.maxCreatorSharePercent
  ) {
    return false
  }

  return policy.schemes.some((scheme) =>
    scheme.key === profile.revenueSchemeKey &&
    scheme.active &&
    scheme.creatorSharePercent >= policy.minCreatorSharePercent &&
    scheme.creatorSharePercent <= policy.maxCreatorSharePercent
  )
}

async function notifyFollowers(
  creatorId: string,
  type: 'NEW_SERIES' | 'NEW_CHAPTER',
  title: string,
  message: string,
  data: { seriesId: string; chapterId?: string }
) {
  const followers = await prisma.follow.findMany({
    where: { followingId: creatorId },
    select: { followerId: true },
  })

  if (followers.length === 0) return

  const eligibleFollowers = await Promise.all(
    followers.map(async (follow) => {
      const allowed = await shouldSendNotification(
        follow.followerId,
        type
      )

      return allowed ? follow.followerId : null
    })
  )

  const recipientIds = eligibleFollowers.filter(
    (id): id is string => id !== null
  )

  if (recipientIds.length === 0) return

  await prisma.notification.createMany({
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
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    const roles = await getCurrentUserRoles(session.user.id)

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

    if (validated.seriesId) {
      const series = await prisma.series.findUnique({
        where: { id: validated.seriesId },
        include: { creator: { select: { userId: true } } },
      })

      if (!series) {
        return NextResponse.json(
          { success: false, message: 'Series tidak ditemukan' },
          { status: 404 }
        )
      }

      const creatorUserId = series.creator?.userId ?? series.ownerId

      if (
        series.ownerId !== session.user.id &&
        series.creator?.userId !== session.user.id &&
        !canManageAll
      ) {
        return NextResponse.json(
          { success: false, message: 'Forbidden' },
          { status: 403 }
        )
      }

      if (validated.published) {
        const premiumChapters = await prisma.chapter.count({
          where: {
            seriesId: series.id,
            isPremium: true,
          },
        })

        if (
          premiumChapters > 0 &&
          !(await hasValidRevenueScheme(creatorUserId ?? ''))
        ) {
          return NextResponse.json(
            {
              success: false,
              code: 'CREATOR_REVENUE_SCHEME_REQUIRED',
              message: 'Pilih skema pendapatan yang aktif sebelum mempublikasikan series dengan chapter Premium.',
            },
            { status: 409 }
          )
        }
      }

      await prisma.series.update({
        where: { id: validated.seriesId },
        data: { published: validated.published },
      })

      if (validated.published && !series.published && creatorUserId) {
        try {
          await notifyFollowers(
            creatorUserId,
            'NEW_SERIES',
            'Series Baru',
            `Series baru telah dipublikasikan: ${series.title}`,
            { seriesId: series.id }
          )
        } catch (notificationError) {
          console.error('NEW_SERIES_NOTIFICATION_ERROR:', notificationError)
        }
      }
    }

    if (validated.chapterId) {
      const chapter = await prisma.chapter.findUnique({
        where: { id: validated.chapterId },
        include: {
          series: {
            include: { creator: { select: { userId: true } } },
          },
          images: { select: { id: true } },
        },
      })

      if (!chapter) {
        return NextResponse.json(
          { success: false, message: 'Chapter tidak ditemukan' },
          { status: 404 }
        )
      }

      const chapterCreatorUserId =
        chapter.series.creator?.userId ?? chapter.series.ownerId

      if (
        chapter.series.ownerId !== session.user.id &&
        chapter.series.creator?.userId !== session.user.id &&
        !canManageAll
      ) {
        return NextResponse.json(
          { success: false, message: 'Forbidden' },
          { status: 403 }
        )
      }

      if (validated.published) {
        const isNovel = String(chapter.contentType || '').toUpperCase() === 'NOVEL'
        const hasContent = isNovel
          ? Boolean(chapter.content?.trim())
          : chapter.images.length > 0

        if (!hasContent) {
          return NextResponse.json(
            {
              success: false,
              code: 'CHAPTER_CONTENT_REQUIRED',
              message: isNovel
                ? 'Isi Novel masih kosong. Simpan isi chapter sebelum menerbitkannya.'
                : 'Tambahkan minimal satu halaman gambar sebelum menerbitkan chapter.',
            },
            { status: 409 }
          )
        }
      }

      if (
        validated.published &&
        chapter.isPremium &&
        !(await hasValidRevenueScheme(chapterCreatorUserId ?? ''))
      ) {
        return NextResponse.json(
          {
            success: false,
            code: 'CREATOR_REVENUE_SCHEME_REQUIRED',
            message: 'Pilih skema pendapatan yang aktif sebelum mempublikasikan chapter Premium.',
          },
          { status: 409 }
        )
      }

      await prisma.chapter.update({
        where: { id: validated.chapterId },
        data: { isPublished: validated.published },
      })

      if (validated.published && !chapter.isPublished && chapterCreatorUserId) {
        try {
          await notifyFollowers(
            chapterCreatorUserId,
            'NEW_CHAPTER',
            'Chapter Baru',
            `Chapter baru ${chapter.chapterNumber} dari ${chapter.series.title} telah dipublikasikan`,
            {
              seriesId: chapter.seriesId,
              chapterId: chapter.id,
            }
          )
        } catch (notificationError) {
          console.error('NEW_CHAPTER_NOTIFICATION_ERROR:', notificationError)
        }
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

    return NextResponse.json(
      { success: false, message: 'Internal server error' },
      { status: 500 }
    )
  }
}
    
