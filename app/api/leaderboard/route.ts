import { NextResponse } from 'next/server'
import { LeaderboardService } from '@/lib/leaderboard/leaderboard.service'
import { withRuntimePrisma } from '@/lib/db/cloudflare'

const categories = ['reader', 'creator-translator', 'donator', 'community']

export async function GET(req: Request) {
  try {
    const url = new URL(req.url)
    const category = url.searchParams.get('category') || 'reader'
    const requestedLimit = Number(url.searchParams.get('limit')) || 20
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(Math.max(Math.floor(requestedLimit), 1), 1000)
      : 20

    if (!categories.includes(category)) {
      return NextResponse.json(
        { success: false, message: 'Kategori ranking tidak dikenal.' },
        { status: 400 }
      )
    }

    const entries = await withRuntimePrisma((db) => LeaderboardService.getLeaderboard(category, limit, db))
    return NextResponse.json(
      { success: true, data: { category, entries } },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    )
  } catch (error) {
    console.error('GET LEADERBOARD ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal memuat ranking.' },
      { status: 500 }
    )
  }
}
