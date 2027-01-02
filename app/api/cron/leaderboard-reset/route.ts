import { NextResponse } from 'next/server'
import { LeaderboardService } from '@/lib/leaderboard/leaderboard.service'
import { withRuntimePrisma } from '@/lib/db/cloudflare'

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const cronSecret = process.env.CRON_SECRET
    const authHeader = req.headers.get('authorization')
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    await LeaderboardService.calculateAndResetLeaderboard(db)

    return NextResponse.json({
      success: true,
      message: 'Leaderboard reset completed',
    })
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error' },
      { status: 500 }
    )
  }
  })
}
