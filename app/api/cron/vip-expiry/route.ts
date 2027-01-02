import { NextResponse } from 'next/server'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'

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
    const expiredVIPs = await db.userVIP.findMany({
      where: { expiresAt: { lte: now } },
      select: {
        id: true,
        userId: true,
        expiresAt: true,
      },
    })

    let notified = 0
    let alreadyNotified = 0
    let skippedByPreference = 0

    for (const vip of expiredVIPs) {
      if (!(await shouldSendNotification(vip.userId, 'VIP_EXPIRED', now, db))) {
        skippedByPreference++
        continue
      }

      try {
        const result = await db.$transaction(async (tx) => {
          // Recheck that this exact VIP period is still expired; it may have
          // been renewed after the initial batch query.
          const currentVIP = await tx.userVIP.findFirst({
            where: {
              id: vip.id,
              userId: vip.userId,
              expiresAt: { lte: now },
            },
            select: { expiresAt: true },
          })

          if (!currentVIP || currentVIP.expiresAt.getTime() !== vip.expiresAt.getTime()) {
            return 'RENEWED' as const
          }

          const existingNotice = await tx.notification.findFirst({
            where: {
              userId: vip.userId,
              type: 'VIP_EXPIRED',
              createdAt: { gte: currentVIP.expiresAt },
            },
            select: { id: true },
          })

          if (existingNotice) return 'EXISTS' as const

          await tx.notification.create({
            data: {
              userId: vip.userId,
              type: 'VIP_EXPIRED',
              title: 'VIP Berakhir',
              message:
                'Masa VIP Anda telah berakhir. Perpanjang sekarang untuk mendapatkan kembali akses eksklusif.',
              data: { vipId: vip.id, expiresAt: currentVIP.expiresAt.toISOString() },
            },
          })

          return 'CREATED' as const
        }, { isolationLevel: 'Serializable' })

        if (result === 'CREATED') notified++
        else alreadyNotified++
      } catch (error) {
        // Concurrent cron workers can race on the same notification. A
        // serialization conflict means another worker may have won; the next
        // run will observe its committed notification.
        if (
          typeof error === 'object' && error !== null &&
          'code' in error && error.code === 'P2034'
        ) {
          alreadyNotified++
          continue
        }
        throw error
      }
    }

    return NextResponse.json({
      success: true,
      processed: expiredVIPs.length,
      notified,
      alreadyNotified,
      skippedByPreference,
    })
  } catch (error) {
    console.error('VIP expiry cron error:', error)
    return NextResponse.json(
      { success: false, message: 'Internal server error' },
      { status: 500 }
    )
  }
  })
}
