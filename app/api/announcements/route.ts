import { NextResponse } from 'next/server'
import { withRuntimePrisma } from '@/lib/db/cloudflare'

export const dynamic = 'force-dynamic'

export async function GET() {
  return withRuntimePrisma(async (db) => {
    try {
      const announcements = await db.announcement.findMany({
        where: { isActive: true },
        orderBy: { createdAt: 'desc' },
        take: 10,
      })

      return NextResponse.json({ success: true, data: announcements })
    } catch (error) {
      console.error('Failed to fetch active announcements:', error)
      return NextResponse.json(
        { success: false, message: 'Gagal memuat pengumuman.' },
        { status: 500 },
      )
    }
  })
}
