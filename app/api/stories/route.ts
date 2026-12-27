
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

const createStorySchema = z.object({
  mediaUrl: z
    .string()
    .url()
    .max(2048)
    .refine((value) => {
      try {
        return new URL(value).protocol === 'https:'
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
  try {
    const session = await getServerSession(authOptions)
    const viewerId = session?.user?.id
    const { searchParams } = new URL(req.url)

    const limit = Math.min(
      Math.max(Number(searchParams.get('limit')) || 30, 1),
      60
    )

    let followingIds: string[] = []
    let blockedUserIds: string[] = []

    if (viewerId) {
      const [following, blocks] = await Promise.all([
        prisma.follow.findMany({
          where: { followerId: viewerId },
          select: { followingId: true },
        }),
        prisma.userBlock.findMany({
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

    const stories = await prisma.story.findMany({
      where,
      take: limit,
      orderBy: {
        createdAt: 'desc',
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

    return NextResponse.json({
      success: true,
      stories: stories.map((story) => ({
        ...story,
        hasViewed:
          'views' in story ? story.views.length > 0 : false,
        isSaved:
          'saves' in story ? story.saves.length > 0 : false,
      })),
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('GET STORIES ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil Stories',
      },
      { status: 500 }
    )
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        {
          success: false,
          message: 'Silakan login terlebih dahulu',
        },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat menerbitkan Story.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      )
    }

    const currentUser = await prisma.user.findUnique({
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

    const story = await prisma.story.create({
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

    return NextResponse.json(
      {
        success: true,
        message: 'Story berhasil dibuat',
        story,
      },
      { status: 201 }
    )
  } catch (error) {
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
}
    
