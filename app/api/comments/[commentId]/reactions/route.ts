
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { randomUUID } from 'crypto'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { findAccessibleComment } from '@/lib/comments/access'

type Context = {
  params: Promise<{
    commentId: string
  }>
}

const schema = z.object({
  reaction: z.enum([
    'LIKE',
    'LOVE',
    'LAUGH',
    'WOW',
    'SAD',
    'SUPPORT',
  ]),
})

async function getComment(commentId: string, userId: string | undefined, roles: string[], db: import('@prisma/client').PrismaClient) {
  return findAccessibleComment(commentId, userId, roles, db)
}

async function getCounts(commentId: string, db: import('@prisma/client').PrismaClient) {
  const rows = await db.$queryRaw<
    Array<{ reaction: string; count: number }>
  >`
    SELECT "reaction", COUNT(*)::int AS "count"
    FROM "CommentReaction"
    WHERE "commentId" = ${commentId}
    GROUP BY "reaction"
  `

  return rows.map(row => ({
    reaction: row.reaction,
    count: Number(row.count),
  }))
}

export async function GET(
  _req: Request,
  { params }: Context
) {
  return withRuntimePrisma(async (db) => {
  const { commentId } = await params
  try {
    const session = await getServerSession(createAuthOptions(db))
    const userId = session?.user?.id
    const comment = await getComment(
      commentId,
      userId,
      [session?.user?.role ?? '', ...(session?.user?.roles ?? [])],
      db,
    )

    if (!comment) {
      return NextResponse.json(
        { success: false, message: 'Ulasan tidak ditemukan' },
        { status: 404 }
      )
    }

    const counts = await getCounts(comment.id, db)

    let myReaction: string | null = null

    if (userId) {
      const mine = await db.$queryRaw<
        Array<{ reaction: string }>
      >`
        SELECT "reaction"
        FROM "CommentReaction"
        WHERE "commentId" = ${comment.id}
          AND "userId" = ${userId}
        LIMIT 1
      `

      myReaction = mine[0]?.reaction ?? null
    }

    return NextResponse.json({
      success: true,
      counts,
      myReaction,
    })
  } catch (error) {
    console.error('GET COMMENT REACTIONS ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal mengambil reaksi' },
      { status: 500 }
    )
  }
  })
}

export async function POST(
  req: Request,
  { params }: Context
) {
  return withRuntimePrisma(async (db) => {
  const { commentId } = await params
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat memberi reaksi.' },
        { status: 403 }
      )
    }

    const comment = await getComment(commentId, session.user.id, [session.user.role, ...(session.user.roles ?? [])], db)

    if (!comment) {
      return NextResponse.json(
        { success: false, message: 'Ulasan tidak ditemukan' },
        { status: 404 }
      )
    }

    const data = schema.parse(await req.json())

    const activeReaction = await db.$transaction(async tx => {
      const existing = await tx.$queryRaw<
        Array<{ reaction: string }>
      >`
        SELECT "reaction"
        FROM "CommentReaction"
        WHERE "commentId" = ${comment.id}
          AND "userId" = ${session.user.id}
        LIMIT 1
      `

      if (existing[0]?.reaction === data.reaction) {
        await tx.$executeRaw`
          DELETE FROM "CommentReaction"
          WHERE "commentId" = ${comment.id}
            AND "userId" = ${session.user.id}
        `

        return null
      }

      await tx.$executeRaw`
        INSERT INTO "CommentReaction"
          ("id", "commentId", "userId", "reaction", "createdAt")
        VALUES (
          ${randomUUID()},
          ${comment.id},
          ${session.user.id},
          ${data.reaction},
          CURRENT_TIMESTAMP
        )
        ON CONFLICT ("commentId", "userId")
        DO UPDATE SET
          "reaction" = EXCLUDED."reaction",
          "createdAt" = CURRENT_TIMESTAMP
      `

      return data.reaction
    })

    return NextResponse.json({
      success: true,
      myReaction: activeReaction,
      counts: await getCounts(comment.id, db),
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, message: 'Jenis reaksi tidak valid' },
        { status: 400 }
      )
    }

    console.error('POST COMMENT REACTION ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal memberikan reaksi' },
      { status: 500 }
    )
  }
  })
}

export async function DELETE(
  _req: Request,
  { params }: Context
) {
  return withRuntimePrisma(async (db) => {
  const { commentId } = await params
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat memberi reaksi.' },
        { status: 403 }
      )
    }

    const comment = await getComment(commentId, session.user.id, [session.user.role, ...(session.user.roles ?? [])], db)

    if (!comment) {
      return NextResponse.json(
        { success: false, message: 'Ulasan tidak ditemukan' },
        { status: 404 }
      )
    }

    await db.$executeRaw`
      DELETE FROM "CommentReaction"
      WHERE "commentId" = ${comment.id}
        AND "userId" = ${session.user.id}
    `

    return NextResponse.json({
      success: true,
      myReaction: null,
      counts: await getCounts(comment.id, db),
    })
  } catch (error) {
    console.error('DELETE COMMENT REACTION ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal menghapus reaksi' },
      { status: 500 }
    )
  }
  })
}
    
