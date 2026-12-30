import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'

type Params = {
  params: Promise<{ chapterId: string }>
}

export async function POST(_request: Request, { params }: Params) {
  try {
    const { chapterId } = await params

    const chapter = await prisma.chapter.findFirst({
      where: {
        id: chapterId,
        isPublished: true,
        series: {
          published: true,
          is18Plus: false,
        },
      },
      select: { id: true },
    })

    if (!chapter) {
      return NextResponse.json(
        { success: false, message: 'Chapter tidak tersedia.' },
        { status: 404 }
      )
    }

    await prisma.chapter.update({
      where: { id: chapter.id },
      data: { views: { increment: 1 } },
      select: { id: true },
    })

    return new NextResponse(null, {
      status: 204,
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    console.error('CHAPTER_VIEW_TRACK_ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal mencatat view chapter.' },
      { status: 500 }
    )
  }
}
