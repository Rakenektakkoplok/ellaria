
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { WalletService } from '@/lib/coins/wallet.service'
import { PaymentStatus, Role } from '@prisma/client'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'
import { getStorageProvider } from '@/lib/storage/provider'

async function requireAdmin(db: import('@prisma/client').PrismaClient) {
  const session = await getServerSession(createAuthOptions(db))

  if (!session?.user?.id) return null

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      username: true,
      role: true,
      isBanned: true,
      userRoles: {
        select: { role: true },
      },
    },
  })

  const active = await isActiveUser(session.user.id, db)
  if (!user || user.isBanned || !active) return null

  const roles = new Set<Role>([
    user.role,
    ...user.userRoles.map((item) => item.role),
  ])

  if (
    !roles.has(Role.ADMIN) &&
    !roles.has(Role.FOUNDER)
  ) {
    return null
  }

  return user
  })
}

export async function GET(request: NextRequest) {
  return withRuntimePrisma(async (db) => {
  try {
    const admin = await requireAdmin(db)
    if (!admin) return NextResponse.json({ success: false, message: 'Tidak memiliki akses' }, { status: 403 })

    const params = request.nextUrl.searchParams
    const rawPage = Number(params.get('page') || 1)
    const rawLimit = Number(params.get('limit') || 20)
    const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1
    const limit = Number.isSafeInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 50) : 20
    const status = (params.get('status') || 'ALL').toUpperCase()
    const query = (params.get('q') || '').trim().slice(0, 100)
    const allowedStatuses = ['PENDING', 'PAID', 'REJECTED', 'EXPIRED', 'CANCELLED']
    if (status !== 'ALL' && !allowedStatuses.includes(status)) {
      return NextResponse.json({ success: false, message: 'Filter status tidak valid.' }, { status: 400 })
    }

    const where = {
      ...(status !== 'ALL' ? { status: status as PaymentStatus } : {}),
      ...(query ? {
        OR: [
          { id: { contains: query, mode: 'insensitive' as const } },
          { user: { username: { contains: query, mode: 'insensitive' as const } } },
          { user: { email: { contains: query, mode: 'insensitive' as const } } },
        ],
      } : {}),
    }

    const [payments, total, pending, paid, rejected, expired, cancelled, paidAmount] = await db.$transaction([
      db.payment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          user: { select: { id: true, username: true, email: true } },
          package: { select: { id: true, name: true, coins: true, price: true } },
        },
      }),
      db.payment.count({ where }),
      db.payment.count({ where: { status: 'PENDING' } }),
      db.payment.count({ where: { status: 'PAID' } }),
      db.payment.count({ where: { status: 'REJECTED' } }),
      db.payment.count({ where: { status: 'EXPIRED' } }),
      db.payment.count({ where: { status: 'CANCELLED' } }),
      db.payment.aggregate({ where: { status: 'PAID' }, _sum: { amount: true } }),
    ])

    return NextResponse.json({
      success: true,
      data: payments,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      summary: { pending, paid, rejected, expired, cancelled, paidAmount: Number(paidAmount._sum.amount || 0) },
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('ADMIN PAYMENTS GET ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal mengambil pembayaran' }, { status: 500 })
  }
  })
}

export async function PATCH(request: NextRequest) {
  return withRuntimePrisma(async (db) => {
  try {
    const admin = await requireAdmin(db)

    if (!admin) {
      return NextResponse.json(
        {
          success: false,
          message: 'Tidak memiliki akses',
        },
        { status: 403 }
      )
    }

    let parsedBody: unknown

    try {
      parsedBody = await request.json()
    } catch {
      return NextResponse.json(
        {
          success: false,
          message: 'Format permintaan tidak valid',
        },
        { status: 400 }
      )
    }

    if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
      return NextResponse.json(
        { success: false, message: 'Format permintaan tidak valid' },
        { status: 400 }
      )
    }

    const body = parsedBody as Record<string, unknown>

    const paymentId =
      typeof body.paymentId === 'string'
        ? body.paymentId.trim()
        : ''

    const action =
      typeof body.action === 'string'
        ? body.action.trim().toUpperCase()
        : ''

    const adminNote =
      typeof body.adminNote === 'string'
        ? body.adminNote.trim().slice(0, 500)
        : ''

    if (!paymentId) {
      return NextResponse.json(
        {
          success: false,
          message: 'ID pembayaran wajib diisi',
        },
        { status: 400 }
      )
    }

    if (!['APPROVE', 'REJECT'].includes(action)) {
      return NextResponse.json(
        {
          success: false,
          message: 'Aksi pembayaran tidak valid',
        },
        { status: 400 }
      )
    }

    const payment = await db.payment.findUnique({
      where: { id: paymentId },
      include: {
        package: true,
        user: {
          select: {
            id: true,
            username: true,
          },
        },
      },
    })

    if (!payment) {
      return NextResponse.json(
        {
          success: false,
          message: 'Pembayaran tidak ditemukan',
        },
        { status: 404 }
      )
    }

    if (payment.provider !== 'manual') {
      return NextResponse.json(
        {
          success: false,
          message: 'Pembayaran ini bukan pembayaran manual',
        },
        { status: 403 }
      )
    }

    if (payment.status !== PaymentStatus.PENDING) {
      return NextResponse.json(
        {
          success: false,
          message: 'Pembayaran sudah pernah diproses',
        },
        { status: 409 }
      )
    }

    if (action === 'APPROVE') {
      if (payment.expiresAt && payment.expiresAt.getTime() <= Date.now()) {
        return NextResponse.json(
          { success: false, message: 'Masa pembayaran sudah berakhir.' },
          { status: 409 }
        )
      }

      if (!payment.proofImage) {
        return NextResponse.json(
          {
            success: false,
            message: 'Bukti pembayaran belum diunggah',
          },
          { status: 400 }
        )
      }

      if (!(await getStorageProvider().exists(payment.proofImage))) {
        return NextResponse.json(
          {
            success: false,
            message: 'File bukti pembayaran tidak ditemukan di penyimpanan.',
          },
          { status: 400 }
        )
      }

      if (
        payment.package.coins <= 0 ||
        payment.amount < payment.package.price ||
        payment.amount > payment.package.price + 999
      ) {
        return NextResponse.json(
          {
            success: false,
            message: 'Nominal pembayaran atau data paket tidak valid',
          },
          { status: 400 }
        )
      }
    }

    const result = await db.$transaction(async (tx) => {
      const currentAdmin = await tx.user.findUnique({
        where: { id: admin.id },
        select: { isBanned: true, role: true, userRoles: { select: { role: true } } },
      })
      const currentRoles = currentAdmin
        ? [currentAdmin.role, ...currentAdmin.userRoles.map((item) => item.role)]
        : []
      const stillAuthorized = Boolean(
        currentAdmin &&
        !currentAdmin.isBanned &&
        currentRoles.some((role) => role === Role.ADMIN || role === Role.FOUNDER)
      )
      if (!stillAuthorized) throw new Error('ADMIN_ACCESS_REVOKED')

      const newStatus =
        action === 'APPROVE'
          ? PaymentStatus.PAID
          : PaymentStatus.REJECTED

      const updated = await tx.payment.updateMany({
        where: {
          id: paymentId,
          status: PaymentStatus.PENDING,
          provider: 'manual',
          ...(action === 'APPROVE'
            ? { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }
            : {}),
        },
        data: {
          status: newStatus,
          adminNote: adminNote || null,
          reviewedAt: new Date(),
        },
      })

      if (updated.count !== 1) {
        const latestPayment = await tx.payment.findUnique({
          where: { id: paymentId },
          select: { status: true, expiresAt: true },
        })
        if (latestPayment?.status === PaymentStatus.PENDING &&
          latestPayment.expiresAt &&
          latestPayment.expiresAt.getTime() <= Date.now()) {
          throw new Error('PAYMENT_EXPIRED')
        }
        throw new Error('PAYMENT_ALREADY_PROCESSED')
      }

      let newBalance: number | null = null

      if (action === 'APPROVE') {
        await WalletService.addCoinsInTransaction(
          tx,
          payment.userId,
          payment.package.coins,
          'TOPUP',
          payment.id,
          `Top up ${payment.package.name}`
        )

        const wallet = await tx.coinWallet.findUnique({
          where: {
            userId: payment.userId,
          },
          select: {
            balance: true,
          },
        })

        newBalance = wallet?.balance ?? null

      } else {
      }

      await tx.auditLog.create({
        data: {
          userId: admin.id,
          action:
            action === 'APPROVE'
              ? 'PAYMENT_APPROVED'
              : 'PAYMENT_REJECTED',
          targetId: payment.id,
          targetType: 'PAYMENT',
          details: {
            username: payment.user.username,
            amount: payment.amount,
            packageName: payment.package.name,
            coins:
              action === 'APPROVE'
                ? payment.package.coins
                : 0,
            provider: payment.provider,
            adminNote,
          },
        },
      })

      return {
        status: newStatus,
        balance: newBalance,
      }
    })

    try {
      const notificationType = action === 'APPROVE' ? 'PAYMENT_APPROVED' : 'PAYMENT_REJECTED'
      const shouldNotify = await shouldSendNotification(payment.userId, notificationType, new Date(), db)
      if (shouldNotify) {
        await db.notification.create({
          data: {
            userId: payment.userId,
            type: notificationType,
            title: action === 'APPROVE' ? 'Pembayaran Disetujui' : 'Pembayaran Ditolak',
            message: action === 'APPROVE'
              ? `${payment.package.coins} koin berhasil ditambahkan ke akun Anda.`
              : adminNote || 'Pembayaran Anda ditolak. Silakan hubungi admin.',
          },
        })
      }
    } catch (notificationError) {
      console.error('ADMIN_PAYMENT_NOTIFICATION_ERROR:', notificationError)
    }

    return NextResponse.json({
      success: true,
      message:
        action === 'APPROVE'
          ? 'Pembayaran disetujui dan koin berhasil ditambahkan'
          : 'Pembayaran berhasil ditolak',
      data: {
        paymentId,
        status: result.status,
        balance: result.balance,
      },
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'ADMIN_ACCESS_REVOKED') {
      return NextResponse.json(
        { success: false, message: 'Izin Admin sudah tidak tersedia.' },
        { status: 403 }
      )
    }

    if (error instanceof Error && error.message === 'PAYMENT_EXPIRED') {
      return NextResponse.json(
        { success: false, message: 'Masa pembayaran sudah berakhir.' },
        { status: 409 }
      )
    }

    if (
      error instanceof Error &&
      error.message === 'PAYMENT_ALREADY_PROCESSED'
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Pembayaran sudah diproses oleh admin lain',
        },
        { status: 409 }
      )
    }

    console.error('ADMIN PAYMENTS PATCH ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal memproses pembayaran',
      },
      { status: 500 }
    )
  }
  })
}
