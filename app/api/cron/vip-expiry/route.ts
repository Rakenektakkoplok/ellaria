import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db/prisma'

export async function GET(req: Request) {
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
    const expiredVIPs = await prisma.userVIP.findMany({
      where: { expiresAt: { lte: now } },
      select: {
        id: true,
        userId: true,
        expiresAt: true,
      },
    })

    let notified = 0
    let alreadyNotified = 0

    for (const vip of expiredVIPs) {
      // A cron can run more than once. Keep one expiry notice per VIP period.
      const existingNotice = await prisma.notification.findFirst({
        where: {
          userId: vip.userId,
          type: 'VIP_EXPIRED',
          createdAt: { gte: vip.expiresAt },
        },
        select: { id: true },
      })

      if (existingNotice) {
        alreadyNotified++
        continue
      }

      await prisma.notification.create({
        data: {
          userId: vip.userId,
          type: 'VIP_EXPIRED',
          title: 'VIP Berakhir',
          message:
            'Masa VIP Anda telah berakhir. Perpanjang sekarang untuk mendapatkan kembali akses eksklusif.',
          data: { vipId: vip.id, expiresAt: vip.expiresAt.toISOString() },
        },
      })
      notified++
    }

    return NextResponse.json({
      success: true,
      processed: expiredVIPs.length,
      notified,
      alreadyNotified,
    })
  } catch (error) {
    console.error('VIP expiry cron error:', error)
    return NextResponse.json(
      { success: false, message: 'Internal server error' },
      { status: 500 }
    )
  }
}
