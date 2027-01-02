import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { randomUUID } from 'crypto'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActivePostUser } from '@/lib/posts/ensure-active-user'

type Context = { params: Promise<{ commentId: string }> }
const schema = z.object({ reaction: z.enum(['LIKE', 'LOVE', 'LAUGH', 'WOW', 'SAD', 'SUPPORT']) })

async function accessible(commentId: string, userId: string, db: import('@prisma/client').PrismaClient) {
  const comment = await db.postComment.findUnique({ where: { id: commentId }, select: { id: true, post: { select: { userId: true, visibility: true } } } })
  if (!comment) return false
  const post = comment.post
  if (post.userId !== userId) {
    const blocked = await db.userBlock.findFirst({ where: { OR: [{ blockerId: userId, blockedId: post.userId }, { blockerId: post.userId, blockedId: userId }] }, select: { id: true } })
    if (blocked) return false
  }
  if (post.visibility === 'PUBLIC' || post.userId === userId) return true
  if (post.visibility === 'PRIVATE') return false
  return Boolean(await db.follow.findUnique({ where: { followerId_followingId: { followerId: userId, followingId: post.userId } }, select: { followerId: true } }))
}

export async function POST(req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login terlebih dahulu' }, { status: 401 })
    if (!(await isActivePostUser(session.user.id, db))) return NextResponse.json({ success: false, message: 'Akun tidak dapat memberi reaksi.' }, { status: 403 })
    const { commentId } = await params
    if (!(await accessible(commentId, session.user.id, db))) return NextResponse.json({ success: false, message: 'Komentar tidak tersedia' }, { status: 404 })
    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format reaksi tidak valid' }, { status: 400 })
    }
    const { reaction } = schema.parse(body)
    await db.postCommentReaction.upsert({ where: { commentId_userId: { commentId, userId: session.user.id } }, create: { id: randomUUID(), commentId, userId: session.user.id, reaction }, update: { reaction } })
    const rows = await db.postCommentReaction.groupBy({ by: ['reaction'], where: { commentId }, _count: { reaction: true } })
    return NextResponse.json({ success: true, myReaction: reaction, reactionCounts: Object.fromEntries(rows.map(row => [row.reaction, row._count.reaction])) })
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ success: false, message: 'Jenis reaksi tidak valid' }, { status: 400 })
    console.error('POST COMMENT REACTION ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal menyimpan reaksi' }, { status: 500 })
  }
  })
}

export async function DELETE(_req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login terlebih dahulu' }, { status: 401 })
    if (!(await isActivePostUser(session.user.id, db))) return NextResponse.json({ success: false, message: 'Akun tidak dapat menghapus reaksi.' }, { status: 403 })
    const { commentId } = await params
    if (!(await accessible(commentId, session.user.id, db))) return NextResponse.json({ success: false, message: 'Komentar tidak tersedia' }, { status: 404 })
    await db.postCommentReaction.deleteMany({ where: { commentId, userId: session.user.id } })
    const rows = await db.postCommentReaction.groupBy({ by: ['reaction'], where: { commentId }, _count: { reaction: true } })
    return NextResponse.json({ success: true, myReaction: null, reactionCounts: Object.fromEntries(rows.map(row => [row.reaction, row._count.reaction])) })
  } catch (error) {
    console.error('DELETE POST COMMENT REACTION ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal menghapus reaksi' }, { status: 500 })
  }
  })
}
