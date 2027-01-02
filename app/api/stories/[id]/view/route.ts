import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Prisma } from '@prisma/client'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'

export const dynamic = 'force-dynamic'

type Context = {
  params: Promise<{ id: string }>
}

function privateJson(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store, max-age=0' },
  })
}

function isTransactionConflict(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034'
}

export async function POST(_request: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  const { id: storyId } = await params

  try {
    const session = await getServerSession(createAuthOptions(db))
    const viewerId = session?.user?.id

    if (!viewerId) {
      return privateJson({ success: false, message: 'Silakan login terlebih dahulu.' }, 401)
    }

    const result = await db.$transaction(async (tx) => {
      const viewer = await tx.user.findUnique({
        where: { id: viewerId },
        select: { isBanned: true },
      })
      if (!viewer || viewer.isBanned) return { forbidden: true as const }

      const story = await tx.story.findUnique({
        where: { id: storyId },
        select: {
          id: true,
          userId: true,
          visibility: true,
          expiresAt: true,
          isArchived: true,
          user: { select: { isBanned: true } },
        },
      })

      if (!story || story.isArchived || story.expiresAt <= new Date() || story.user.isBanned) {
        return { unavailable: true as const }
      }

      if (story.userId !== viewerId) {
        const block = await tx.userBlock.findFirst({
          where: {
            OR: [
              { blockerId: viewerId, blockedId: story.userId },
              { blockerId: story.userId, blockedId: viewerId },
            ],
          },
          select: { id: true },
        })
        if (block || story.visibility === 'PRIVATE') return { unavailable: true as const }

        if (story.visibility === 'FOLLOWERS') {
          const follow = await tx.follow.findUnique({
            where: {
              followerId_followingId: {
                followerId: viewerId,
                followingId: story.userId,
              },
            },
            select: { id: true },
          })
          if (!follow) return { unavailable: true as const }
        }
      }

      if (story.userId !== viewerId) {
        await tx.storyView.upsert({
          where: { storyId_userId: { storyId, userId: viewerId } },
          create: { storyId, userId: viewerId },
          update: {},
        })
      }

      const viewCount = await tx.storyView.count({ where: { storyId } })
      return { viewed: true as const, viewCount, isOwner: story.userId === viewerId }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })

    if ('forbidden' in result) {
      return privateJson({ success: false, message: 'Akun tidak dapat melihat atau mencatat tayangan Story.' }, 403)
    }
    if ('unavailable' in result) {
      return privateJson({ success: false, message: 'Story tidak tersedia.' }, 404)
    }

    return privateJson({
      success: true,
      viewed: true,
      viewCount: result.viewCount,
      isOwner: result.isOwner,
    })
  } catch (error) {
    if (isTransactionConflict(error)) {
      return privateJson({ success: false, message: 'Story atau izin akses berubah bersamaan. Muat ulang lalu coba lagi.' }, 409)
    }
    console.error('STORY VIEW ERROR:', error)
    return privateJson({ success: false, message: 'Gagal mencatat tayangan Story.' }, 500)
  }
  })
}
