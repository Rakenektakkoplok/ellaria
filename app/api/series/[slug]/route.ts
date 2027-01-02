import { NextResponse } from 'next/server'
import { withRuntimePrisma } from '@/lib/db/cloudflare'

export const dynamic = 'force-dynamic'

type Params = {
  params: Promise<{
    slug: string
  }>
}

export async function GET(
  _req: Request,
  { params }: Params
) {
  const routeParams = await params

  return withRuntimePrisma(async (db) => {
    try {
      const series = await db.series.findFirst({
        where: {
          slug: routeParams.slug,
          published: true,
          is18Plus: false,
        },
        include: {
          genres: {
            include: {
              genre: true,
            },
          },

          chapters: {
            where: {
              isPublished: true,
            },
            orderBy: [
              { chapterNumber: 'asc' },
              { createdAt: 'asc' },
              { id: 'asc' },
            ],
            select: {
              id: true,
              chapterNumber: true,
              title: true,
              contentType: true,
              coinPrice: true,
              isPremium: true,
              isLocked: true,
              waitEnabled: true,
              waitSeconds: true,
              views: true,
              createdAt: true,
            },
          },

          owner: {
            select: {
              id: true,
              username: true,
              avatar: true,
              role: true,
              userRoles: {
                select: {
                  role: true,
                },
              },
            },
          },
        },
      })

      if (!series || !series.published) {
        return NextResponse.json(
          {
            success: false,
            message: 'Series tidak ditemukan',
          },
          { status: 404 }
        )
      }

      return NextResponse.json({
        success: true,
        data: series,
      })
    } catch (error) {
      console.error('SERIES_DETAIL_ERROR:', error)

      return NextResponse.json(
        {
          success: false,
          message: 'Gagal mengambil detail series',
        },
        { status: 500 }
      )
    }
  })
}
