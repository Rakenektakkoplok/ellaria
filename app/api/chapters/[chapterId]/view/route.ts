import { NextResponse } from 'next/server'
import { withRuntimePrisma } from '@/lib/db/cloudflare'

type Params = {
  params: Promise<{ chapterId: string }>
}

export async function POST(_request: Request, { params }: Params) {
  return withRuntimePrisma(async (db) => {
  try {
    const { chapterId } = await params

    const chapter = await db.chapter.findFirst({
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

    await db.chapter.update({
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
  })
}
