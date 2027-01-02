import { NextResponse } from 'next/server'
import { withRuntimePrisma } from '@/lib/db/cloudflare'

export const dynamic = 'force-dynamic'

export async function GET() {
  return withRuntimePrisma(async (db) => {
    try {
      const banners = await db.banner.findMany({
        where: { isActive: true },
        orderBy: [
          { isPinned: 'desc' },
          { order: 'asc' },
          { createdAt: 'desc' },
        ],
        take: 10,
      })

      return NextResponse.json({ success: true, data: banners })
    } catch (error) {
      console.error('Failed to fetch active banners:', error)
      return NextResponse.json(
        { success: false, message: 'Gagal memuat banner.' },
        { status: 500 },
      )
    }
  })
}
