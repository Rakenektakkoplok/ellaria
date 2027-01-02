
import { NextResponse } from 'next/server'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { addCoinsInTransaction } from '@/lib/coins/wallet.service'
import { tripayProvider } from '@/lib/payments/Tripay'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const signature =
      req.headers.get('x-callback-signature') || ''

    const callbackEvent =
      req.headers.get('x-callback-event')

    if (callbackEvent !== 'payment_status') {
      return NextResponse.json(
        { success: false, message: 'Event callback tidak valid' },
        { status: 400 }
      )
    }

    const rawBody = await req.text()

    let payload: Record<string, unknown>

    try {
      payload = JSON.parse(rawBody)
    } catch {
      return NextResponse.json(
        { success: false, message: 'Payload JSON tidak valid' },
        { status: 400 }
      )
    }

    if (!tripayProvider.validateCallback(rawBody, signature)) {
      return NextResponse.json(
        { success: false, message: 'Invalid signature' },
        { status: 403 }
      )
    }

    const merchantRef = payload.merchant_ref
    const reference = payload.reference
    const status = payload.status
    const totalAmount = payload.total_amount

    if (
      typeof merchantRef !== 'string' ||
      !merchantRef ||
      typeof reference !== 'string' ||
      !reference ||
      typeof status !== 'string' ||
      !['PAID', 'FAILED', 'EXPIRED'].includes(status) ||
      typeof totalAmount !== 'number' ||
      !Number.isSafeInteger(totalAmount) ||
      totalAmount <= 0
    ) {
      return NextResponse.json(
        { success: false, message: status === 'REFUND' ? 'Callback refund harus diproses melalui prosedur refund terpisah.' : 'Data callback tidak valid' },
        { status: 400 }
      )
    }

    const payment = await db.payment.findFirst({
      where: {
        provider: 'TRIPAY',
        providerRef: reference,

      },
      include: {
        package: true,
      },
    })

    let paymentMetadata: Record<string, unknown> | null = null
    if (payment?.adminNote) {
      try {
        const parsed = JSON.parse(payment.adminNote)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          paymentMetadata = parsed as Record<string, unknown>
        }
      } catch {
        paymentMetadata = null
      }
    }

    if (
      !payment ||
      paymentMetadata?.merchantRef !== merchantRef ||
      paymentMetadata?.reference !== reference ||
      paymentMetadata?.provider !== 'TRIPAY'
    ) {
      return NextResponse.json(
        { success: false, message: 'Payment tidak ditemukan' },
        { status: 404 }
      )
    }

    if (payment.amount !== totalAmount) {
      console.error('Tripay callback amount mismatch', {
        paymentId: payment.id,
        expected: payment.amount,
        received: totalAmount,
      })

      return NextResponse.json(
        { success: false, message: 'Nominal pembayaran tidak cocok' },
        { status: 400 }
      )
    }

    if (payment.status === 'PAID') {
      return NextResponse.json({
        success: true,
        message: 'Pembayaran sudah diproses sebelumnya',
      })
    }

    if (payment.status !== 'PENDING' && payment.status !== 'EXPIRED') {
      return NextResponse.json({
        success: true,
        message: 'Status pembayaran sudah tidak pending',
      })
    }

    if (status === 'PAID') {
      const credited = await db.$transaction(async (tx) => {
        const updated = await tx.payment.updateMany({
          where: {
            id: payment.id,
            status: { in: ['PENDING', 'EXPIRED'] },
          },
          data: {
            status: 'PAID',
            reviewedAt: new Date(),
            adminNote: JSON.stringify({
              merchantRef,
              reference,
              status: 'PAID',
              provider: 'TRIPAY',
              totalAmount,
            }),
          },
        })

        if (updated.count !== 1) {
          const latest = await tx.payment.findUnique({
            where: { id: payment.id },
            select: { status: true },
          })
          return latest?.status === 'PAID'
        }

        await addCoinsInTransaction(
          tx,
          payment.userId,
          payment.package.coins,
          'TOPUP',
          payment.id,
          `Top up ${payment.package.coins} coin`
        )

        return true
      })

      if (credited) {
        try {
          const shouldNotify = await shouldSendNotification(
            payment.userId,
            'TOPUP_COMPLETED',
            new Date(),
            db
          )

          if (shouldNotify) {
            await db.notification.create({
              data: {
                userId: payment.userId,
                type: 'TOPUP_COMPLETED',
                title: 'Top Up Berhasil',
                message: `${payment.package.coins} Ellaria Coins berhasil ditambahkan ke wallet kamu.`,
                data: {
                  paymentId: payment.id,
                  coins: payment.package.coins,
                  amount: payment.amount,
                },
              },
            })
          }
        } catch (notificationError) {
          console.error(
            'Top up notification error:',
            notificationError
          )
        }
      }

      return NextResponse.json({
        success: true,
        message: credited
          ? 'Pembayaran berhasil dan coin telah ditambahkan'
          : 'Pembayaran sudah diproses sebelumnya',
      })
    }

    if (status === 'EXPIRED' || status === 'FAILED') {
      await db.payment.updateMany({
        where: {
          id: payment.id,
          status: 'PENDING',
        },
        data: {
          status: status === 'EXPIRED' ? 'EXPIRED' : 'REJECTED',
          reviewedAt: new Date(),
        },
      })
    }

    return NextResponse.json({
      success: true,
      message: 'Callback diterima',
    })
  } catch (error) {
    console.error('Payment webhook error:', error)

    return NextResponse.json(
      { success: false, message: 'Webhook error' },
      { status: 500 }
    )
  }
  })
  })
}
    
