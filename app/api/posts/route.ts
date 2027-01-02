
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { isActivePostUser } from '@/lib/posts/ensure-active-user'
import type { PrismaClient } from '@prisma/client'

export const dynamic = 'force-dynamic'

const userSelect = {
  id: true,
  username: true,
  displayName: true,
  avatar: true,
  role: true,
  level: true,
}

const createPostSchema = z.object({
  content: z.string().max(5000).optional().nullable(),
  mediaUrls: z.array(
    z.string().url().max(2048).refine((value) => {
      try {
        return new URL(value).protocol === 'https:'
      } catch {
        return false
      }
    }, { message: 'Media postingan harus menggunakan HTTPS' })
  ).max(10).optional().default([]),
  type: z.enum(['TEXT', 'IMAGE', 'MIXED']).optional(),
  visibility: z.enum(['PUBLIC', 'FOLLOWERS', 'PRIVATE']).optional(),
}).superRefine((data, ctx) => {
  const hasContent = Boolean(data.content?.trim())
  const hasMedia = data.mediaUrls.length > 0
  const expectedType = hasContent && hasMedia ? 'MIXED' : hasMedia ? 'IMAGE' : 'TEXT'
  if (data.type && data.type !== expectedType) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['type'],
      message: 'Jenis postingan tidak sesuai dengan isi dan media',
    })
  }
})

async function notifyMentionedUsers(
  content: string | null,
  authorId: string,
  postId: string,
  visibility: string,
  db: PrismaClient
) {
  if (!content || visibility === 'PRIVATE') return

  const usernames = Array.from(
    new Set(
      Array.from(
        content.matchAll(/@([a-zA-Z0-9_.]+)/g),
        (match) => match[1].toLowerCase()
      )
    )
  )

  if (usernames.length === 0) return

  const mentionedUsers = await db.user.findMany({
    where: {
      username: { in: usernames },
      isBanned: false,
      id: { not: authorId },
    },
    select: {
      id: true,
      username: true,
    },
  })

  if (mentionedUsers.length === 0) return

  let recipients = mentionedUsers

  if (visibility === 'FOLLOWERS') {
    const followers = await db.follow.findMany({
      where: {
        followingId: authorId,
        followerId: {
          in: mentionedUsers.map((user) => user.id),
        },
      },
      select: { followerId: true },
    })

    const followerIds = new Set(
      followers.map((item) => item.followerId)
    )

    recipients = mentionedUsers.filter((user) =>
      followerIds.has(user.id)
    )
  }

  if (recipients.length === 0) return

  const blocks = await db.userBlock.findMany({
    where: {
      OR: [
        {
          blockerId: authorId,
          blockedId: {
            in: recipients.map((user) => user.id),
          },
        },
        {
          blockedId: authorId,
          blockerId: {
            in: recipients.map((user) => user.id),
          },
        },
      ],
    },
    select: {
      blockerId: true,
      blockedId: true,
    },
  })

  const blockedIds = new Set<string>()

  for (const block of blocks) {
    blockedIds.add(
      block.blockerId === authorId
        ? block.blockedId
        : block.blockerId
    )
  }

  const finalRecipients = recipients.filter(
    (user) => !blockedIds.has(user.id)
  )

  if (finalRecipients.length === 0) return

  await db.notification.createMany({
    data: finalRecipients.map((user) => ({
      userId: user.id,
      type: 'POST_MENTION',
      title: 'Kamu disebut dalam postingan',
      message: `@${user.username} disebut dalam sebuah postingan.`,
      data: {
        postId,
        actorId: authorId,
        username: user.username,
      },
    })),
  })
}

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    const viewerId = session?.user?.id

    const { searchParams } = new URL(req.url)
    const feed = searchParams.get('feed') || 'for-you'

    const limit = Math.min(
      Math.max(Number(searchParams.get('limit')) || 20, 1),
      40
    )

    const skip = Math.min(
      Math.max(Number(searchParams.get('skip')) || 0, 0),
      10000
    )

    const [following, blocks] = viewerId
      ? await Promise.all([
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
      : [[], []]

    const followingIds = following.map(
      (item) => item.followingId
    )

    const blockedUserIds = viewerId
      ? blocks.map((block) =>
          block.blockerId === viewerId
            ? block.blockedId
            : block.blockerId
        )
      : []

    const visibilityFilter = viewerId
      ? {
          OR: [
            { visibility: 'PUBLIC' as const },
            { userId: viewerId },
            {
              visibility: 'FOLLOWERS' as const,
              userId: { in: followingIds },
            },
          ],
        }
      : { visibility: 'PUBLIC' as const }

    const conditions: Prisma.PostWhereInput[] = [
      { userId: { notIn: blockedUserIds } },
    ]

    if (feed === 'following') {
      conditions.push({
        userId: { in: followingIds },
      })
    }

    // Add a unique final key so offset pagination stays deterministic
    // when multiple posts share the same timestamp or like count.
    const orderBy =
      feed === 'popular'
        ? [
            { likes: { _count: 'desc' as const } },
            { createdAt: 'desc' as const },
            { id: 'desc' as const },
          ]
        : [
            { createdAt: 'desc' as const },
            { id: 'desc' as const },
          ]

    const posts = await db.post.findMany({
      where: {
        ...visibilityFilter,
        AND: conditions,
      },
      skip,
      take: limit + 1,
      orderBy,
      include: {
        user: { select: userSelect },
        sharingGiveaway: {
          select: {
            id: true,
            status: true,
          },
        },
        _count: {
          select: {
            likes: true,
            comments: true,
          },
        },
        ...(viewerId
          ? {
              likes: {
                where: { userId: viewerId },
                select: { id: true },
              },
              bookmarks: {
                where: { userId: viewerId },
                select: { id: true },
              },
            }
          : {}),
      },
    })

    const hasMore = posts.length > limit
    const visiblePosts = hasMore
      ? posts.slice(0, limit)
      : posts

    return NextResponse.json({
      success: true,
      hasMore,
      nextSkip: skip + visiblePosts.length,
      posts: visiblePosts.map((post) => ({
        ...post,
        isLiked: 'likes' in post ? post.likes.length > 0 : false,
        isBookmarked:
          'bookmarks' in post
            ? post.bookmarks.length > 0
            : false,
      })),
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('GET POSTS ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil postingan',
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

    if (!(await isActivePostUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat membuat postingan.' },
        { status: 403 }
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format data postingan tidak valid' },
        { status: 400 }
      )
    }
    const data = createPostSchema.parse(body)
    const content = data.content?.trim() || null
    const mediaUrls = data.mediaUrls

    if (!content && mediaUrls.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Isi tulisan atau tambahkan gambar',
        },
        { status: 400 }
      )
    }

    const type =
      data.type ||
      (content && mediaUrls.length
        ? 'MIXED'
        : mediaUrls.length
          ? 'IMAGE'
          : 'TEXT')

    if (type === 'TEXT' && !content) {
      return NextResponse.json(
        {
          success: false,
          message: 'Tulisan tidak boleh kosong',
        },
        { status: 400 }
      )
    }

    if (type === 'IMAGE' && mediaUrls.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Tambahkan gambar terlebih dahulu',
        },
        { status: 400 }
      )
    }

    const visibility = data.visibility || 'PUBLIC'

    const post = await db.post.create({
      data: {
        userId: session.user.id,
        content,
        mediaUrls,
        type,
        visibility,
      },
      include: {
        user: { select: userSelect },
        _count: {
          select: {
            likes: true,
            comments: true,
          },
        },
      },
    })

    try {
      await notifyMentionedUsers(
        content,
        session.user.id,
        post.id,
        visibility,
        db,
      )
    } catch (notificationError) {
      console.error(
        'POST MENTION NOTIFICATION ERROR:',
        notificationError
      )
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Postingan berhasil dibuat',
        post,
      },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          success: false,
          message: 'Data postingan tidak valid',
        },
        { status: 400 }
      )
    }

    console.error('CREATE POST ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal membuat postingan',
      },
      { status: 500 }
    )
  }
  })
}
    
