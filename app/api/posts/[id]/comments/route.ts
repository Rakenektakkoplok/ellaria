
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { randomUUID } from 'crypto'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActivePostUser } from '@/lib/posts/ensure-active-user'
function privateJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers)
  headers.set('Cache-Control', 'private, no-store, max-age=0')
  return NextResponse.json(body, { ...init, headers })
}


type Context = {
  params: Promise<{ id: string }>
}

type CommentTreeNode = {
  id: string
  parentId: string | null
  createdAt: Date
  replies: CommentTreeNode[]
  [key: string]: unknown
}

const userSelect = {
  id: true,
  username: true,
  displayName: true,
  avatar: true,
  role: true,
  level: true,
}

const mediaSchema = z.object({
  type: z.enum(['IMAGE', 'GIF', 'STICKER', 'VIDEO']),
  url: z.string().url().max(2048).refine(
    (value) => {
      try {
        return new URL(value).protocol === 'https:'
      } catch {
        return false
      }
    },
    { message: 'URL media harus menggunakan HTTPS' }
  ),
  altText: z.string().max(300).optional().nullable(),
  width: z.number().int().positive().max(10000).optional().nullable(),
  height: z.number().int().positive().max(10000).optional().nullable(),
  duration: z.number().int().min(0).max(60000).optional().nullable(),
})

const commentSchema = z.object({
  content: z.string().trim().max(2000).default(''),
  parentId: z.string().min(1).max(64).optional().nullable(),
  media: z.array(mediaSchema).max(4).default([]),
  mentions: z.array(z.string().cuid()).max(20).default([]),
}).refine(
  (data) => data.content.length > 0 || data.media.length > 0,
  { message: 'Komentar harus berisi teks atau media' }
)

async function canAccessPost(postId: string, userId: string | undefined, db: import('@prisma/client').PrismaClient) {
  const post = await db.post.findUnique({
    where: { id: postId },
    select: {
      id: true,
      userId: true,
      visibility: true,
    },
  })

  if (!post) return false

  if (userId && post.userId !== userId) {
    const block = await db.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: userId, blockedId: post.userId },
          { blockerId: post.userId, blockedId: userId },
        ],
      },
      select: { id: true },
    })

    if (block) return false
  }

  if (post.visibility === 'PUBLIC') return true
  if (!userId) return false
  if (post.userId === userId) return true
  if (post.visibility === 'PRIVATE') return false

  const follow = await db.follow.findUnique({
    where: {
      followerId_followingId: {
        followerId: userId,
        followingId: post.userId,
      },
    },
    select: { followerId: true },
  })

  return Boolean(follow)
}

export async function GET(req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))
    const userId = session?.user?.id
    const allowed = await canAccessPost(routeParams.id, userId, db)

    if (!allowed) {
      return privateJson(
        { success: false, message: 'Postingan tidak tersedia' },
        { status: 404 }
      )
    }

    const { searchParams } = new URL(req.url)
    const limit = Math.min(Math.max(Number(searchParams.get('limit')) || 30, 1), 50)
    const rawCursor = searchParams.get('cursor')
    let cursor: { createdAt: string; id: string } | null = null

    if (rawCursor) {
      try {
        const parsed: unknown = JSON.parse(Buffer.from(rawCursor, 'base64url').toString('utf8'))
        if (
          !parsed ||
          typeof parsed !== 'object' ||
          !('createdAt' in parsed) ||
          !('id' in parsed) ||
          typeof parsed.createdAt !== 'string' ||
          typeof parsed.id !== 'string' ||
          parsed.id.length === 0 ||
          parsed.id.length > 64 ||
          Number.isNaN(new Date(parsed.createdAt).getTime())
        ) {
          throw new Error('Invalid comment cursor')
        }
        cursor = { createdAt: parsed.createdAt, id: parsed.id }
      } catch {
        return privateJson({ success: false, message: 'Penanda halaman komentar tidak valid' }, { status: 400 })
      }
    }

    const rootWhere: Prisma.PostCommentWhereInput = { postId: routeParams.id, parentId: null }
    if (cursor) {
      rootWhere.OR = [
        { createdAt: { lt: new Date(cursor.createdAt) } },
        { createdAt: new Date(cursor.createdAt), id: { lt: cursor.id } },
      ]
    }

    const [rootPage, totalRoots] = await Promise.all([
      db.postComment.findMany({
        where: rootWhere,
        take: limit + 1,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true, createdAt: true },
      }),
      db.postComment.count({ where: { postId: routeParams.id, parentId: null } }),
    ])

    const hasMore = rootPage.length > limit
    const selectedRoots = rootPage.slice(0, limit)
    const rootIds = selectedRoots.map((item) => item.id)
    const allIds = new Set(rootIds)
    let frontier = rootIds

    // Fetch every nested reply by level so a paginated root never loses its descendants.
    while (frontier.length > 0) {
      const next = await db.postComment.findMany({
        where: { postId: routeParams.id, parentId: { in: frontier } },
        select: { id: true },
      })
      frontier = next.map((item) => item.id).filter((id) => !allIds.has(id))
      frontier.forEach((id) => allIds.add(id))
    }

    const comments = allIds.size
      ? await db.postComment.findMany({
          where: { id: { in: [...allIds] }, postId: routeParams.id },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          include: {
            user: { select: userSelect },
            media: { orderBy: { createdAt: 'asc' } },
            mentions: { include: { mentionedUser: { select: userSelect } } },
            _count: { select: { likes: true, replies: true } },
            ...(userId ? { likes: { where: { userId }, select: { id: true } } } : {}),
            reactions: { select: { userId: true, reaction: true } },
          },
        })
      : []

    const commentMap = new Map<string, CommentTreeNode>()
    for (const comment of comments) {
      const node: CommentTreeNode = {
        ...comment,
        isOwner: Boolean(userId && comment.userId === userId),
        isLiked: 'likes' in comment ? comment.likes.length > 0 : false,
        myReaction: userId
          ? comment.reactions.find((item) => item.userId === userId)?.reaction ?? null
          : null,
        reactionCounts: comment.reactions.reduce<Record<string, number>>((counts, item) => {
          counts[item.reaction] = (counts[item.reaction] || 0) + 1
          return counts
        }, {}),
        replies: [],
      }
      commentMap.set(comment.id, node)
    }

    const roots: CommentTreeNode[] = []
    for (const comment of comments) {
      const current = commentMap.get(comment.id)
      if (!current) continue

      if (comment.parentId) {
        const parent = commentMap.get(comment.parentId)
        if (parent) parent.replies.push(current)
      } else {
        roots.push(current)
      }
    }

    roots.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
    const oldestRoot = selectedRoots[selectedRoots.length - 1]
    const nextCursor = hasMore && oldestRoot
      ? Buffer.from(JSON.stringify({ createdAt: oldestRoot.createdAt.toISOString(), id: oldestRoot.id })).toString('base64url')
      : null

    return privateJson({
      success: true,
      comments: roots,
      total: totalRoots,
      hasMore,
      nextCursor,
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('GET POST COMMENTS ERROR:', error)
    return privateJson(
      { success: false, message: 'Gagal mengambil komentar' },
      { status: 500 }
    )
  }
  })
}

export async function POST(req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu' },
        { status: 401 }
      )
    }

    if (!(await isActivePostUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat mengirim komentar.' },
        { status: 403 }
      )
    }

    const allowed = await canAccessPost(routeParams.id, session.user.id, db)

    if (!allowed) {
      return NextResponse.json(
        { success: false, message: 'Postingan tidak tersedia' },
        { status: 404 }
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format data komentar tidak valid' },
        { status: 400 }
      )
    }
    const data = commentSchema.parse(body)

    if (data.parentId) {
      const parent = await db.postComment.findFirst({
        where: {
          id: data.parentId,
          postId: routeParams.id,
        },
        select: { id: true },
      })

      if (!parent) {
        return NextResponse.json(
          { success: false, message: 'Komentar induk tidak valid' },
          { status: 400 }
        )
      }
    }

    if (data.mentions.length > 0) {
      const uniqueMentionIds = [...new Set(data.mentions)]

      const mentionedUsers = await db.user.findMany({
        where: { id: { in: uniqueMentionIds } },
        select: { id: true },
      })

      if (mentionedUsers.length !== uniqueMentionIds.length) {
        return NextResponse.json(
          { success: false, message: 'Pengguna yang disebutkan tidak valid' },
          { status: 400 }
        )
      }
    }

    const comment = await db.$transaction(async (tx) => {
      return tx.postComment.create({
        data: {
          id: randomUUID(),
          postId: routeParams.id,
          userId: session.user.id,
          content: data.content,
          parentId: data.parentId || null,
          media: {
            create: data.media.map((item) => ({
              id: randomUUID(),
              type: item.type,
              url: item.url,
              altText: item.altText || null,
              width: item.width || null,
              height: item.height || null,
              duration: item.duration || null,
            })),
          },
          mentions: {
            create: [...new Set(data.mentions)].map((mentionedUserId) => ({
              id: randomUUID(),
              mentionedUserId,
            })),
          },
        },
        include: {
          user: { select: userSelect },
          media: true,
          mentions: {
            include: {
              mentionedUser: { select: userSelect },
            },
          },
          _count: {
            select: { likes: true, replies: true },
          },
        },
      })
    })

    return NextResponse.json(
      {
        success: true,
        message: data.parentId
          ? 'Balasan berhasil dikirim'
          : 'Komentar berhasil dikirim',
        comment: {
          ...comment,
          isOwner: true,
          isLiked: false,
          replies: [],
        },
      },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, message: 'Isi komentar atau media tidak valid' },
        { status: 400 }
      )
    }

    console.error('CREATE POST COMMENT ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal mengirim komentar' },
      { status: 500 }
    )
  }
  })
}
    
