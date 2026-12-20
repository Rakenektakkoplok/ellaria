
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'

export const dynamic = 'force-dynamic'

type Context = {
  params: { id: string }
}

export async function GET(_request: Request, { params }: Context) {
  try {
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id

    if (!userId) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu.' },
        { status: 401 }
      )
    }

    const story = await prisma.story.findUnique({
      where: { id: params.id },
      select: {
        id: true,
        userId: true,
        isArchived: true,
        expiresAt: true,
      },
    })

    if (!story || story.userId !== userId) {
      return NextResponse.json(
        { success: false, message: 'Daftar penonton tidak tersedia.' },
        { status: 404 }
      )
    }

    const [views, total] = await Promise.all([
      prisma.storyView.findMany({
        where: { storyId: story.id },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              username: true,
              displayName: true,
              avatar: true,
            },
          },
        },
      }),
      prisma.storyView.count({
        where: { storyId: story.id },
      }),
    ])

    return NextResponse.json({
      success: true,
      total,
      viewers: views,
      hasMore: total > views.length,
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('STORY VIEWERS ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal memuat daftar penonton.' },
      { status: 500 }
    )
  }
}
    
