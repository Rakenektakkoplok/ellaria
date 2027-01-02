
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

const createStorySchema = z.object({
  mediaUrl: z
    .string()
    .url()
    .max(2048)
    .refine((value) => {
      try {
        const url = new URL(value)
        const cloudName = process.env.CLOUDINARY_CLOUD_NAME
        if (
          url.protocol !== 'https:' ||
          url.hostname !== 'res.cloudinary.com' ||
          !cloudName
        ) return false

        const segments = url.pathname.split('/').filter(Boolean)
        const uploadIndex = segments.indexOf('upload')
        return (
          segments[0] === cloudName &&
          uploadIndex === 2 &&
          ['image', 'video'].includes(segments[1])
        )
      } catch {
        return false
      }
    }),
  mediaType: z.enum(['IMAGE', 'VIDEO']).default('IMAGE'),
  caption: z.string().max(500).optional().nullable(),
  visibility: z
    .enum(['PUBLIC', 'FOLLOWERS', 'PRIVATE'])
    .default('PUBLIC'),
  allowSave: z.boolean().default(false),
}).superRefine((data, ctx) => {
  try {
    const url = new URL(data.mediaUrl)
    const segments = url.pathname.split('/').filter(Boolean)
    const resourceType = data.mediaType === 'VIDEO' ? 'video' : 'image'
    const uploadIndex = segments.indexOf('upload')
    const hasEllariaPostsFolder = segments.some(
      (segment, index) =>
        segment === 'ellaria' && segments[index + 1] === 'posts'
    )

    if (
      segments[1] !== resourceType ||
      uploadIndex !== 2 ||
      !hasEllariaPostsFolder
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['mediaUrl'],
        message: 'Media Story harus berasal dari folder upload Ellaria yang sesuai.',
      })
    }
  } catch {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['mediaUrl'],
      message: 'URL media Story tidak valid.',
    })
  }
})

const userSelect = {
  id: true,
  username: true,
  displayName: true,
  avatar: true,
  frames: { where: { isActive: true }, select: { frame: { select: { image: true, name: true } } }, take: 1 },
  role: true,
  userRoles: { select: { role: true } },
  level: true,
}

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    const viewerId = session?.user?.id
    const { searchParams } = new URL(req.url)

    if (viewerId && !(await isActiveUser(viewerId, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat mengakses Stories.' },
        { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    const rawLimit = searchParams.get('limit')
    const limit = rawLimit === null ? 30 : Number(rawLimit)
    const cursor = searchParams.get('cursor')?.trim() || null
    if (!Number.isInteger(limit) || limit < 1 || limit > 60) {
      return NextResponse.json(
        { success: false, message: 'Limit Story harus antara 1 dan 60.' },
        { status: 400, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    let followingIds: string[] = []
    let blockedUserIds: string[] = []

    if (viewerId) {
      const [following, blocks] = await Promise.all([
        db.follow.findMany({
          where: { followerId: viewerId },
          select: { followingId: true },
        }),
        db.userBlock.findMany({
          where: {
            OR: [
              { blockerId: viewerId },
              { blockedId: viewerId },
            ],
          },
          select: {
            blockerId: true,
            blockedId: true,
          },
        }),
      ])

      followingIds = following.map((item) => item.followingId)

      blockedUserIds = blocks.map((block) =>
        block.blockerId === viewerId
          ? block.blockedId
          : block.blockerId
      )
    }

    const visibilityFilter: Prisma.StoryWhereInput = viewerId
      ? {
          OR: [
            { visibility: 'PUBLIC' },
            { userId: viewerId },
            {
              visibility: 'FOLLOWERS',
              userId: { in: followingIds },
            },
          ],
        }
      : {
          visibility: 'PUBLIC',
        }

    const where: Prisma.StoryWhereInput = {
      AND: [
        visibilityFilter,
        {
          userId: { notIn: blockedUserIds },
        },
        {
          isArchived: false,
          expiresAt: { gt: new Date() },
        },
        {
          user: {
            isBanned: false,
          },
        },
      ],
    }

    if (cursor) {
      const cursorStory = await db.story.findFirst({
        where: { ...where, id: cursor },
        select: { id: true },
      })
      if (!cursorStory) {
        return NextResponse.json(
          { success: false, message: 'Penanda halaman Story tidak valid.' },
          { status: 400, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
        )
      }
    }

    const rows = await db.story.findMany({
      where,
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        user: {
          select: userSelect,
        },
        _count: {
          select: {
            views: true,
            saves: true,
          },
        },
        ...(viewerId
          ? {
              views: {
                where: { userId: viewerId },
                select: { id: true },
              },
              saves: {
                where: { userId: viewerId },
                select: { id: true },
              },
            }
          : {}),
      },
    })

    const hasMore = rows.length > limit
    const stories = hasMore ? rows.slice(0, limit) : rows
    const nextCursor = hasMore ? stories[stories.length - 1]?.id ?? null : null

    return NextResponse.json({
      success: true,
      stories: stories.map((story) => ({
        ...story,
        hasViewed:
          'views' in story ? story.views.length > 0 : false,
        isSaved:
          'saves' in story ? story.saves.length > 0 : false,
      })),
      hasMore,
      nextCursor,
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('GET STORIES ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil Stories',
      },
      { status: 500, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    )
  }
  })
}

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        {
          success: false,
          message: 'Silakan login terlebih dahulu',
        },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat menerbitkan Story.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      )
    }

    const currentUser = await db.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        isBanned: true,
      },
    })

    if (!currentUser || currentUser.isBanned) {
      return NextResponse.json(
        {
          success: false,
          message: 'Akun tidak dapat membuat Story',
        },
        { status: 403 }
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format permintaan tidak valid.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      )
    }

    const data = createStorySchema.parse(body)

    const story = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: currentUser.id },
        select: { isBanned: true },
      })
      if (!actor || actor.isBanned) throw new Error('STORY_CREATOR_ACCESS_REVOKED')

      return tx.story.create({
        data: {
          userId: currentUser.id,
          mediaUrl: data.mediaUrl,
          mediaType: data.mediaType,
          caption: data.caption?.trim() || null,
          visibility: data.visibility,
          allowSave: data.allowSave,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
        include: {
          user: {
            select: userSelect,
          },
          _count: {
            select: {
              views: true,
              saves: true,
            },
          },
        },
      })
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })

    return NextResponse.json(
      {
        success: true,
        message: 'Story berhasil dibuat',
        story,
      },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof Error && error.message === 'STORY_CREATOR_ACCESS_REVOKED') {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat menerbitkan Story.' },
        { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return NextResponse.json(
        { success: false, message: 'Status akun berubah bersamaan. Muat ulang lalu coba lagi.' },
        { status: 409, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          success: false,
          message: 'Data Story tidak valid',
          errors: error.flatten(),
        },
        { status: 400 }
      )
    }

    console.error('CREATE STORY ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal membuat Story',
      },
      { status: 500 }
    )
  }
  })
}
    
