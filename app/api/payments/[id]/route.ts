
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { PaymentService } from '@/lib/payments/payment.service'
import { getStorageProvider } from '@/lib/storage/provider'
import { parsePaymentCheckoutDetails } from '@/lib/payments/payment-details'
import { Role } from '@prisma/client'

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function GET(
  _req: Request,
  context: RouteContext
) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu.' },
        { status: 401 }
      )
    }

    const params = await context.params
    const paymentId =
      typeof params.id === 'string' ? params.id.trim() : ''

    if (!paymentId) {
      return NextResponse.json(
        { success: false, message: 'ID pembayaran tidak valid.' },
        { status: 400 }
      )
    }

    const paymentAccess = await db.payment.findUnique({
      where: { id: paymentId },
      select: {
        id: true,
        userId: true,
      },
    })

    if (!paymentAccess) {
      return NextResponse.json(
        { success: false, message: 'Pembayaran tidak ditemukan.' },
        { status: 404 }
      )
    }

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        role: true,
        isBanned: true,
        userRoles: {
          select: { role: true },
        },
      },
    })

    if (!user || user.isBanned) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak memiliki akses.' },
        { status: 403 }
      )
    }

    const roles = new Set<Role>([
      user.role,
      ...user.userRoles.map((item) => item.role),
    ])

    const isAdmin =
      roles.has(Role.ADMIN) || roles.has(Role.FOUNDER)

    const isOwner = paymentAccess.userId === user.id

    if (!isOwner && !isAdmin) {
      return NextResponse.json(
        { success: false, message: 'Akses ditolak.' },
        { status: 403 }
      )
    }

    const payment = await PaymentService.getPaymentStatus(paymentId, db)

    if (!payment) {
      return NextResponse.json(
        { success: false, message: 'Pembayaran tidak ditemukan.' },
        { status: 404 }
      )
    }

    const checkoutDetails = parsePaymentCheckoutDetails(payment.adminNote)

    return NextResponse.json({
      success: true,
      data: {
        id: payment.id,
        checkoutUrl: checkoutDetails.paymentUrl || null,
        qrUrl: checkoutDetails.qrImage || null,
        instructions: checkoutDetails.instructions || null,
        userId: payment.userId,
        packageId: payment.packageId,
        amount: payment.amount,
        status: payment.status,
        provider: payment.provider,
        proofImage: payment.proofImage,
        reviewedAt: payment.reviewedAt,
        expiresAt: payment.expiresAt,
        createdAt: payment.createdAt,
        updatedAt: payment.updatedAt,
        package: payment.package,
        user: payment.user,
      },
    })
  } catch (error) {
    console.error('PAYMENT STATUS GET ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil status pembayaran.',
      },
      { status: 500 }
    )
  }
  })
}

export async function POST(
  req: Request,
  context: RouteContext
) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu.' },
        { status: 401 }
      )
    }

    const params = await context.params
    const paymentId =
      typeof params.id === 'string' ? params.id.trim() : ''

    if (!paymentId) {
      return NextResponse.json(
        { success: false, message: 'ID pembayaran tidak valid.' },
        { status: 400 }
      )
    }

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        isBanned: true,
      },
    })

    if (!user || user.isBanned) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak memiliki akses.' },
        { status: 403 }
      )
    }

    let body: unknown

    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format permintaan tidak valid.' },
        { status: 400 }
      )
    }

    if (
      !body ||
      typeof body !== 'object' ||
      typeof (body as Record<string, unknown>).storageKey !== 'string'
    ) {
      return NextResponse.json(
        { success: false, message: 'Bukti pembayaran tidak valid.' },
        { status: 400 }
      )
    }

    const storageKey = (
      body as Record<string, string>
    ).storageKey.trim()

    const escapedUserId = user.id.replace(
      /[.*+?^${}()|[\]\\]/g,
      '\\$&'
    )

    const proofPattern = new RegExp(
      `^proofs/${escapedUserId}-[0-9a-f-]{36}\\.(jpg|png|webp)$`,
      'i'
    )

    if (!proofPattern.test(storageKey)) {
      return NextResponse.json(
        { success: false, message: 'Bukti bukan milik akun ini.' },
        { status: 400 }
      )
    }

    if (!(await getStorageProvider().exists(storageKey))) {
      return NextResponse.json(
        { success: false, message: 'File bukti pembayaran tidak ditemukan di penyimpanan.' },
        { status: 400 }
      )
    }

    const payment = await db.payment.findFirst({
      where: {
        id: paymentId,
        userId: user.id,
      },
      select: {
        id: true,
        status: true,
        provider: true,
        proofImage: true,
        expiresAt: true,
      },
    })

    if (!payment) {
      return NextResponse.json(
        { success: false, message: 'Pembayaran tidak ditemukan.' },
        { status: 404 }
      )
    }

    if (payment.provider !== 'manual') {
      return NextResponse.json(
        {
          success: false,
          message: 'Unggah bukti hanya tersedia untuk pembayaran manual.',
        },
        { status: 400 }
      )
    }

    if (payment.status !== 'PENDING') {
      return NextResponse.json(
        { success: false, message: 'Pembayaran tidak lagi menunggu bukti.' },
        { status: 409 }
      )
    }

    if (
      payment.expiresAt &&
      payment.expiresAt.getTime() <= Date.now()
    ) {
      return NextResponse.json(
        { success: false, message: 'Masa pembayaran sudah berakhir.' },
        { status: 409 }
      )
    }

    if (payment.proofImage) {
      return NextResponse.json(
        {
          success: false,
          message: 'Bukti pembayaran sudah pernah dikirim.',
        },
        { status: 409 }
      )
    }

    const proofSubmittedAt = new Date()
    const updated = await db.payment.updateMany({
      where: {
        id: payment.id,
        userId: user.id,
        status: 'PENDING',
        provider: 'manual',
        proofImage: null,
        OR: [
          { expiresAt: null },
          { expiresAt: { gt: proofSubmittedAt } },
        ],
      },
      data: {
        proofImage: storageKey,
      },
    })

    if (updated.count !== 1) {
      const latestPayment = await db.payment.findUnique({
        where: { id: payment.id },
        select: { status: true, expiresAt: true, proofImage: true },
      })

      const isExpired =
        latestPayment?.status === 'PENDING' &&
        latestPayment.expiresAt !== null &&
        latestPayment.expiresAt.getTime() <= Date.now()

      return NextResponse.json(
        {
          success: false,
          message: isExpired
            ? 'Masa pembayaran sudah berakhir.'
            : latestPayment?.proofImage
              ? 'Bukti pembayaran sudah pernah dikirim.'
              : 'Pembayaran berubah. Muat ulang dan coba lagi.',
        },
        { status: 409 }
      )
    }

    return NextResponse.json({
      success: true,
      message: 'Bukti pembayaran berhasil dikirim untuk diperiksa.',
    })
  } catch (error) {
    console.error('PAYMENT PROOF ATTACH ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal menyimpan bukti pembayaran.',
      },
      { status: 500 }
    )
  }
  })
}
    
