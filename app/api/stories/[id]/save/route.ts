
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

type Context = {
  params: Promise<{ id: string }>
}

async function getAccessibleStory(storyId: string, viewerId: string) {
  const story = await prisma.story.findUnique({
    where: { id: storyId },
    select: {
      id: true,
      userId: true,
      visibility: true,
      allowSave: true,
      isArchived: true,
      expiresAt: true,
      user: {
        select: { isBanned: true },
      },
    },
  })

  if (
    !story ||
    story.isArchived ||
    story.expiresAt <= new Date() ||
    story.user.isBanned
  ) {
    return null
  }

  if (story.userId === viewerId) return story

  const block = await prisma.userBlock.findFirst({
    where: {
      OR: [
        { blockerId: viewerId, blockedId: story.userId },
        { blockerId: story.userId, blockedId: viewerId },
      ],
    },
    select: { id: true },
  })

  if (block) return null
  if (story.visibility === 'PRIVATE') return null
  if (story.visibility === 'PUBLIC') return story

  const follow = await prisma.follow.findUnique({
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

export async function POST(_request: Request, { params }: Context) {
  const routeParams = await params

  try {
    const session = await getServerSession(authOptions)
    const viewerId = session?.user?.id

    if (!viewerId) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu.' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(viewerId))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat menyimpan Story.' },
        { status: 403 }
      )
    }

    const story = await getAccessibleStory(routeParams.id, viewerId)

    if (!story) {
      return NextResponse.json(
        { success: false, message: 'Story tidak tersedia.' },
        { status: 404 }
      )
    }

    if (!story.allowSave && story.userId !== viewerId) {
      return NextResponse.json(
        { success: false, message: 'Pemilik Story tidak mengizinkan penyimpanan.' },
        { status: 403 }
      )
    }

    await prisma.storySave.upsert({
      where: {
        storyId_userId: {
          storyId: routeParams.id,
          userId: viewerId,
        },
      },
      create: {
        storyId: routeParams.id,
        userId: viewerId,
      },
      update: {},
    })

    return NextResponse.json({
      success: true,
      message: 'Story berhasil disimpan.',
    })
  } catch (error) {
    console.error('STORY SAVE ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal menyimpan Story.' },
      { status: 500 }
    )
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  const routeParams = await params

  try {
    const session = await getServerSession(authOptions)
    const viewerId = session?.user?.id

    if (!viewerId) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu.' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(viewerId))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat mengubah simpanan Story.' },
        { status: 403 }
      )
    }

    await prisma.storySave.deleteMany({
      where: {
        storyId: routeParams.id,
        userId: viewerId,
      },
    })

    return NextResponse.json({
      success: true,
      message: 'Story dihapus dari simpanan.',
    })
  } catch (error) {
    console.error('STORY UNSAVE ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal menghapus Story dari simpanan.' },
      { status: 500 }
    )
  }
}
    
