import { NextResponse } from 'next/server'
import { withRuntimePrisma } from '@/lib/db/cloudflare'

type Params = {
  params: Promise<{ slug: string }>
}

export const dynamic = 'force-dynamic'

export async function POST(_request: Request, { params }: Params) {
  return withRuntimePrisma(async (db) => {
    try {
      const { slug } = await params
      const series = await db.series.findFirst({
        where: {
          slug,
          published: true,
          is18Plus: false,
        },
        select: { id: true },
      })

      if (!series) {
        return NextResponse.json(
          { success: false, message: 'Series tidak ditemukan.' },
          { status: 404 }
        )
      }

      await db.series.update({
        where: { id: series.id },
        data: { views: { increment: 1 } },
        select: { id: true },
      })

      return new NextResponse(null, {
        status: 204,
        headers: { 'Cache-Control': 'no-store' },
      })
    } catch (error) {
      console.error('SERIES_VIEW_TRACK_ERROR:', error)
      return NextResponse.json(
        { success: false, message: 'Gagal mencatat view series.' },
        { status: 500 }
      )
    }
  })
}
