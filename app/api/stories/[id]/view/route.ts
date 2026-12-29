
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

type Context = {
  params: Promise<{ id: string }>
}

async function canViewStory(storyId: string, viewerId: string) {
  const story = await prisma.story.findUnique({
    where: { id: storyId },
    select: {
      id: true,
      userId: true,
      visibility: true,
      expiresAt: true,
      isArchived: true,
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
    return false
  }

  if (story.userId === viewerId) return true

  const block = await prisma.userBlock.findFirst({
    where: {
      OR: [
        { blockerId: viewerId, blockedId: story.userId },
        { blockerId: story.userId, blockedId: viewerId },
      ],
    },
    select: { id: true },
  })

  if (block) return false
  if (story.visibility === 'PRIVATE') return false
  if (story.visibility === 'PUBLIC') return true

  const follow = await prisma.follow.findUnique({
    where: {
      followerId_followingId: {
        followerId: viewerId,
        followingId: story.userId,
      },
    },
    select: { id: true },
  })

  return Boolean(follow)
}

export async function POST(_request: Request, { params }: Context) {
  const routeParams = await params

  try {
    const session = await getServerSession(authOptions)
    const viewerId = session?.user?.id

    if (!viewerId) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu.' },
        { status: 401, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    if (!(await isActiveUser(viewerId))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat melihat atau mencatat tayangan Story.' },
        { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    const allowed = await canViewStory(routeParams.id, viewerId)

    if (allowed) {
      const ownerStory = await prisma.story.findUnique({
        where: { id: routeParams.id },
        select: { userId: true },
      })
      if (ownerStory?.userId === viewerId) {
        const viewCount = await prisma.storyView.count({ where: { storyId: routeParams.id } })
        return NextResponse.json({ success: true, viewed: true, viewCount }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
      }
    }

    if (!allowed) {
      return NextResponse.json(
        { success: false, message: 'Story tidak tersedia.' },
        { status: 404, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      )
    }

    await prisma.storyView.upsert({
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

    const viewCount = await prisma.storyView.count({
      where: { storyId: routeParams.id },
    })

    return NextResponse.json({
      success: true,
      viewed: true,
      viewCount,
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('STORY VIEW ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal mencatat tayangan Story.' },
      { status: 500, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    )
  }
}
    
