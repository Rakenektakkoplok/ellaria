import { NextResponse } from 'next/server'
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

    const now = new Date()
    const legacyExpiryDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)

    // Prefer each payment's actual provider expiry (manual payments are 24 hours).
    // Keep a seven-day fallback only for older rows without an expiry timestamp.
    const expiredPayments = await db.payment.updateMany({
      where: {
        status: 'PENDING',
        OR: [
          { expiresAt: { lte: now } },
          {
            expiresAt: null,
            createdAt: { lte: legacyExpiryDate },
          },
        ],
      },
      data: {
        status: 'EXPIRED',
        reviewedAt: now,
      },
    })

    return NextResponse.json({
      success: true,
      message: `Expired ${expiredPayments.count} pending payments`,
    })
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error' },
      { status: 500 }
    )
  }
  })
}
