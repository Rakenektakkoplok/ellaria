
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { PaymentService } from '@/lib/payments/payment.service'
import { tripayProvider } from '@/lib/payments/Tripay'
import { parsePaymentCheckoutDetails } from '@/lib/payments/payment-details'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, message: 'Silakan login terlebih dahulu.' }, { status: 401 })
    }

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, isBanned: true },
    })
    if (!user || user.isBanned) {
      return NextResponse.json({ success: false, message: 'Akun tidak dapat mengakses riwayat pembayaran.' }, { status: 403 })
    }

    const params = new URL(request.url).searchParams
    const rawPage = Number(params.get('page') || 1)
    const rawLimit = Number(params.get('limit') || 8)
    const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1
    const limit = Number.isSafeInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 20) : 8
    const where = { userId: user.id }

    const [payments, total] = await db.$transaction([
      db.payment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          amount: true,
          status: true,
          provider: true,
          proofImage: true,
          adminNote: true,
          expiresAt: true,
          createdAt: true,
          reviewedAt: true,
          package: { select: { name: true, coins: true } },
        },
      }),
      db.payment.count({ where }),
    ])

    return NextResponse.json({
      success: true,
      data: payments.map(({ adminNote, ...payment }) => {
        const details = parsePaymentCheckoutDetails(adminNote)
        return {
          ...payment,
          checkoutUrl: details.paymentUrl || null,
          qrUrl: details.qrImage || null,
          instructions: details.instructions || null,
        }
      }),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('GET /api/payments error:', error)
    return NextResponse.json({ success: false, message: 'Gagal mengambil riwayat pembayaran.' }, { status: 500 })
  }
  })
  })
}

export async function POST(req: Request) {
  const configuredProvider = (process.env.PAYMENT_PROVIDER || 'manual').toLowerCase()
  const manualBankConfigured = Boolean(
    process.env.MANUAL_BANK_NAME?.trim() &&
    process.env.MANUAL_BANK_ACCOUNT?.trim()
  )
  const manualQrConfigured = Boolean(
    process.env.QRIS_IMAGE_URL?.trim() &&
    /^https:\/\//i.test(process.env.QRIS_IMAGE_URL.trim())
  )

  // Manual transfer is the initial payment method. It only opens after official
  // bank/QR details are configured; automated providers remain disabled.
  if (
    (configuredProvider === 'manual' && !manualBankConfigured && !manualQrConfigured) ||
    (configuredProvider !== 'manual' && process.env.PAYMENTS_ENABLED !== 'true')
  ) {
    return NextResponse.json(
      { success: false, message: 'Fitur pembayaran belum diaktifkan.' },
      { status: 503 }
    )
  }

  return withRuntimePrisma(async (db) => {
  let paymentId: string | null = null

  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu.' },
        { status: 401 }
      )
    }

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        username: true,
        email: true,
        isBanned: true,
      },
    })

    if (!user || user.isBanned) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat melakukan pembayaran.' },
        { status: 403 }
      )
    }

    let parsedBody: unknown

    try {
      parsedBody = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format permintaan tidak valid.' },
        { status: 400 }
      )
    }

    if (
      !parsedBody ||
      typeof parsedBody !== 'object' ||
      Array.isArray(parsedBody)
    ) {
      return NextResponse.json(
        { success: false, message: 'Format permintaan tidak valid.' },
        { status: 400 }
      )
    }

    const body = parsedBody as Record<string, unknown>
    const packageId =
      typeof body.packageId === 'string'
        ? body.packageId.trim()
        : ''

    const method =
      body.method === undefined
        ? 'BANK_TRANSFER'
        : typeof body.method === 'string'
          ? body.method.trim().toUpperCase()
          : ''

    if (!packageId) {
      return NextResponse.json(
        { success: false, message: 'Paket koin wajib dipilih.' },
        { status: 400 }
      )
    }

    if (!/^[A-Z0-9_]{2,20}$/.test(method)) {
      return NextResponse.json(
        { success: false, message: 'Metode pembayaran tidak valid.' },
        { status: 400 }
      )
    }

    const coinPackage = await db.coinPackage.findUnique({
      where: { id: packageId },
      select: {
        id: true,
        name: true,
        price: true,
        coins: true,
        isActive: true,
      },
    })

    if (!coinPackage || !coinPackage.isActive) {
      return NextResponse.json(
        { success: false, message: 'Paket koin tidak tersedia.' },
        { status: 404 }
      )
    }

    if (
      !Number.isSafeInteger(coinPackage.price) ||
      coinPackage.price <= 0 ||
      !Number.isSafeInteger(coinPackage.coins) ||
      coinPackage.coins <= 0
    ) {
      return NextResponse.json(
        { success: false, message: 'Data paket tidak valid.' },
        { status: 400 }
      )
    }

    const providerName = PaymentService.getProvider(db).name.toLowerCase()

    if (providerName === 'manual') {
      const payment = await PaymentService.createPayment(
        user.id,
        coinPackage.id,
        {
          method,
          username: user.username || 'Ellaria User',
          email: user.email || '',
        },
        db
      )

      paymentId = payment.id

      const metadata =
        payment.metadata &&
        typeof payment.metadata === 'object'
          ? payment.metadata as Record<string, unknown>
          : {}

      return NextResponse.json({
        success: true,
        paymentId: payment.id,
        amount: payment.amount,
        status: payment.status,
        provider: 'manual',
        checkoutUrl: payment.paymentUrl || null,
        qrUrl: payment.qrImage || null,
        expiredAt: payment.expiresAt || null,
        instructions:
          typeof metadata.instructions === 'string'
            ? metadata.instructions
            : 'Silakan lakukan pembayaran dan unggah bukti pembayaran.',
      })
    }

    if (providerName === 'duitku') {
      const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim() || ''
      const callbackUrl =
        process.env.DUITKU_CALLBACK_URL?.trim() ||
        (appUrl ? `${appUrl.replace(/\/$/, '')}/api/webhooks/duitku` : '')

      const isSecurePublicUrl = (value: string) => {
        try {
          const parsed = new URL(value)
          return (
            parsed.protocol === 'https:' &&
            !['localhost', '127.0.0.1', '::1'].includes(parsed.hostname)
          )
        } catch {
          return false
        }
      }

      if (
        !process.env.DUITKU_API_KEY?.trim() ||
        !process.env.DUITKU_MERCHANT_CODE?.trim() ||
        !appUrl ||
        (process.env.NODE_ENV === 'production' &&
          (!isSecurePublicUrl(appUrl) || !isSecurePublicUrl(callbackUrl)))
      ) {
        return NextResponse.json(
          {
            success: false,
            message: 'Konfigurasi pembayaran Duitku belum lengkap atau URL callback belum publik dan aman.',
          },
          { status: 503 }
        )
      }

      if (coinPackage.price < 10000) {
        return NextResponse.json(
          {
            success: false,
            message: 'Nominal paket belum memenuhi minimum pembayaran Duitku.',
          },
          { status: 400 }
        )
      }

      const payment = await PaymentService.createPayment(
        user.id,
        coinPackage.id,
        {
          method,
          username: user.username || 'Ellaria User',
          email: user.email || '',
          callbackUrl: process.env.DUITKU_CALLBACK_URL,
          returnUrl: process.env.NEXT_PUBLIC_APP_URL
            ? `${process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '')}/coins`
            : undefined,
        },
        db
      )

      paymentId = payment.id

      return NextResponse.json({
        success: true,
        paymentId: payment.id,
        amount: payment.amount,
        status: payment.status,
        provider: 'duitku',
        checkoutUrl: payment.paymentUrl || null,
        qrUrl: payment.qrImage || null,
        expiredAt: payment.expiresAt || null,
      })
    }

    if (providerName !== 'tripay') {
      return NextResponse.json(
        {
          success: false,
          message: 'Provider pembayaran ini belum dihubungkan ke alur pembayaran Ellaria.',
        },
        { status: 503 }
      )
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim() || ''
    const tripayCallbackUrl =
      process.env.TRIPAY_CALLBACK_URL?.trim() ||
      (appUrl ? `${appUrl.replace(/\/$/, '')}/api/webhooks/payment` : '')
    const tripayReturnUrl =
      process.env.TRIPAY_RETURN_URL?.trim() ||
      (appUrl ? `${appUrl.replace(/\/$/, '')}/coins` : '')

    const isSecurePublicUrl = (value: string) => {
      try {
        const parsed = new URL(value)
        return (
          parsed.protocol === 'https:' &&
          !['localhost', '127.0.0.1', '::1'].includes(parsed.hostname)
        )
      } catch {
        return false
      }
    }

    if (
      !process.env.TRIPAY_API_KEY?.trim() ||
      !process.env.TRIPAY_PRIVATE_KEY?.trim() ||
      !process.env.TRIPAY_MERCHANT_CODE?.trim() ||
      !appUrl ||
      (process.env.NODE_ENV === 'production' &&
        (!isSecurePublicUrl(appUrl) ||
          !isSecurePublicUrl(tripayCallbackUrl) ||
          !isSecurePublicUrl(tripayReturnUrl)))
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Konfigurasi pembayaran TriPay belum lengkap atau URL callback belum publik dan aman.',
        },
        { status: 503 }
      )
    }

    const merchantRef = `ELLARIA-${Date.now()}-${Math.random()
      .toString(36)
      .substring(2, 10)
      .toUpperCase()}`

    const payment = await db.payment.create({
      data: {
        userId: user.id,
        packageId: coinPackage.id,
        amount: coinPackage.price,
        status: 'PENDING',
        provider: 'TRIPAY',
      },
    })

    paymentId = payment.id

    try {
      const result = await tripayProvider.createPayment({
        merchantRef,
        amount: coinPackage.price,
        method,
        customerName: user.username || 'Ellaria User',
        customerEmail: user.email || '',
        itemName: coinPackage.name,
        callbackUrl: tripayCallbackUrl,
        returnUrl: tripayReturnUrl,
      })

      if (
        !result.providerReference ||
        (result.amount !== undefined &&
          Number(result.amount) !== coinPackage.price)
      ) {
        throw new Error('INVALID_PROVIDER_RESPONSE')
      }

      const metadata = {
        merchantRef,
        reference: result.providerReference,
        provider: 'TRIPAY',
        method,
        paymentUrl: result.paymentUrl || null,
        qrImage: result.qrImage || null,
        expiresAt: result.expiresAt || null,
      }

      await db.payment.update({
        where: { id: payment.id },
        data: {
          providerRef: result.providerReference,
          expiresAt: result.expiresAt
            ? new Date(result.expiresAt)
            : null,
          adminNote: JSON.stringify(metadata),
        },
      })

      return NextResponse.json({
        success: true,
        paymentId: payment.id,
        merchantRef,
        reference: result.providerReference,
        amount: coinPackage.price,
        status: result.status || 'PENDING',
        provider: 'TRIPAY',
        checkoutUrl: result.paymentUrl || null,
        qrUrl: result.qrImage || null,
        expiredAt: result.expiresAt || null,
      })
    } catch (providerError) {
      console.error('TRIPAY CREATE PAYMENT ERROR:', providerError)

      await db.payment.update({
        where: { id: payment.id },
        data: {
          status: 'REJECTED',
          reviewedAt: new Date(),
          adminNote: 'Provider gagal membuat pembayaran.',
        },
      })

      return NextResponse.json(
        {
          success: false,
          message: 'Pembayaran gagal dibuat. Silakan coba kembali.',
          paymentId: payment.id,
        },
        { status: 502 }
      )
    }
  } catch (error) {
    console.error('POST /api/payments ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Terjadi kesalahan saat membuat pembayaran.',
        paymentId,
      },
      { status: 500 }
    )
  }
  })
}
    
