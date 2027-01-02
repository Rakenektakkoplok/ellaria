import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Prisma } from '@prisma/client'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'

export const dynamic = 'force-dynamic'

type Context = {
  params: Promise<{ id: string }>
}

async function getAccessibleStory(
  tx: Prisma.TransactionClient,
  storyId: string,
  viewerId: string
) {
  const story = await tx.story.findUnique({
    where: { id: storyId },
    select: {
      id: true,
      userId: true,
      visibility: true,
      allowSave: true,
      isArchived: true,
      expiresAt: true,
      user: { select: { isBanned: true } },
    },
  })

  if (!story || story.isArchived || story.expiresAt <= new Date() || story.user.isBanned) {
    return null
  }

  if (story.userId === viewerId) return story

  const block = await tx.userBlock.findFirst({
    where: {
      OR: [
        { blockerId: viewerId, blockedId: story.userId },
        { blockerId: story.userId, blockedId: viewerId },
      ],
    },
    select: { id: true },
  })

  if (block || story.visibility === 'PRIVATE') return null
  if (story.visibility === 'PUBLIC') return story

  const follow = await tx.follow.findUnique({
    where: {
      followerId_followingId: {
        followerId: viewerId,
        followingId: story.userId,
      },
    },
    select: { id: true },
  })

  return follow ? story : null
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
      return NextResponse.json({ success: false, message: 'Silakan login terlebih dahulu.' }, { status: 401 })
    }

    const result = await db.$transaction(async (tx) => {
      const viewer = await tx.user.findUnique({
        where: { id: viewerId },
        select: { isBanned: true },
      })
      if (!viewer || viewer.isBanned) return { forbidden: true as const }

      const story = await getAccessibleStory(tx, storyId, viewerId)
      if (!story) return { unavailable: true as const }
      if (!story.allowSave && story.userId !== viewerId) return { saveDisabled: true as const }

      await tx.storySave.upsert({
        where: { storyId_userId: { storyId, userId: viewerId } },
        create: { storyId, userId: viewerId },
        update: {},
      })
      return { saved: true as const }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })

    if ('forbidden' in result) {
      return NextResponse.json({ success: false, message: 'Akun tidak dapat menyimpan Story.' }, { status: 403 })
    }
    if ('unavailable' in result) {
      return NextResponse.json({ success: false, message: 'Story tidak tersedia.' }, { status: 404 })
    }
    if ('saveDisabled' in result) {
      return NextResponse.json({ success: false, message: 'Pemilik Story tidak mengizinkan penyimpanan.' }, { status: 403 })
    }

    return NextResponse.json({ success: true, message: 'Story berhasil disimpan.' })
  } catch (error) {
    if (isTransactionConflict(error)) {
      return NextResponse.json(
        { success: false, message: 'Story atau izin akses berubah bersamaan. Muat ulang lalu coba lagi.' },
        { status: 409, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }
    console.error('STORY SAVE ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal menyimpan Story.' }, { status: 500 })
  }
  })
}

export async function DELETE(_request: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  const { id: storyId } = await params

  try {
    const session = await getServerSession(createAuthOptions(db))
    const viewerId = session?.user?.id

    if (!viewerId) {
      return NextResponse.json({ success: false, message: 'Silakan login terlebih dahulu.' }, { status: 401 })
    }

    const viewer = await db.user.findUnique({
      where: { id: viewerId },
      select: { isBanned: true },
    })
    if (!viewer || viewer.isBanned) {
      return NextResponse.json({ success: false, message: 'Akun tidak dapat mengubah simpanan Story.' }, { status: 403 })
    }

    await db.storySave.deleteMany({ where: { storyId, userId: viewerId } })
    return NextResponse.json({ success: true, message: 'Story dihapus dari simpanan.' })
  } catch (error) {
    console.error('STORY UNSAVE ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal menghapus Story dari simpanan.' }, { status: 500 })
  }
  })
}
