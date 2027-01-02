
import { WalletService } from '@/lib/coins/wallet.service'
import type {
  PaymentProvider,
  CreatePaymentParams,
  PaymentResult,
} from './PaymentProvider'
import { ManualQRISProvider } from './ManualQRIS'
import { MidtransProvider } from './Midtrans'
import { XenditProvider } from './Xendit'
import { TripayProvider } from './Tripay'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'
import { DuitkuProvider } from './Duitku'
import type {
  Prisma,
  PaymentStatus as PrismaPaymentStatus,
  PrismaClient,
} from '@prisma/client'

async function withPaymentDatabase<T>(db: PrismaClient | undefined, operation: (client: PrismaClient) => Promise<T>): Promise<T> {
  if (db) return operation(db)
  const { withRuntimePrisma } = await import('@/lib/db/cloudflare')
  return withRuntimePrisma(operation)
}

export class PaymentService {

  private static createProvider(
    providerName: string,
    db: PrismaClient
  ): PaymentProvider {
    switch (providerName.toLowerCase()) {
      case 'midtrans':
        return new MidtransProvider()
      case 'xendit':
        return new XenditProvider()
      case 'tripay':
        return new TripayProvider()
      case 'duitku':
        return new DuitkuProvider()
      case 'manual':
      default:
        return new ManualQRISProvider(db)
    }
  }

  static getProvider(db: PrismaClient): PaymentProvider {
    const providerName = (process.env.PAYMENT_PROVIDER || 'manual').toLowerCase()
    return this.createProvider(providerName, db)
  }

  static async createPayment(
    userId: string,
    packageId: string,
    metadata?: Record<string, unknown>,
    db?: PrismaClient
  ): Promise<Prisma.PaymentGetPayload<Prisma.PaymentDefaultArgs> & { provider: string; providerRef: string; providerReference?: string; paymentUrl?: string; qrImage?: string; paymentId?: string; metadata?: unknown; success?: boolean; message?: string }> {
    if (!db) return withPaymentDatabase(undefined, (client) => this.createPayment(userId, packageId, metadata, client))
    const provider = this.getProvider(db)

    const packageData = await db.coinPackage.findUnique({
      where: { id: packageId },
    })

    if (!packageData) {
      throw new Error('Paket tidak ditemukan')
    }

    const merchantRef = `ELLARIA-${Date.now()}-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`

    const params: CreatePaymentParams = {
      merchantRef,
      amount: packageData.price,
      method:
        typeof metadata?.method === 'string'
          ? metadata.method
          : undefined,
      customerName:
        typeof metadata?.username === 'string'
          ? metadata.username
          : undefined,
      customerEmail:
        typeof metadata?.email === 'string'
          ? metadata.email
          : undefined,
      customerPhone:
        typeof metadata?.phone === 'string'
          ? metadata.phone
          : undefined,
      itemName: packageData.name,
      callbackUrl:
        typeof metadata?.callbackUrl === 'string'
          ? metadata.callbackUrl
          : provider.name === 'duitku'
            ? process.env.DUITKU_CALLBACK_URL || undefined
            : process.env.PAYMENT_CALLBACK_URL || undefined,
      returnUrl:
        typeof metadata?.returnUrl === 'string'
          ? metadata.returnUrl
          : process.env.NEXT_PUBLIC_APP_URL || undefined,
      metadata,
      userId,
      packageId,
    }

    const payment = await db.payment.create({
      data: {
        userId,
        packageId,
        amount: packageData.price,
        status: 'PENDING',
        provider: provider.name,
      },
    })
    params.paymentRecordId = payment.id

    try {
      const providerResult: PaymentResult =
        await provider.createPayment(params)

      const providerRefValue =
        providerResult.providerReference ||
        providerResult.reference ||
        providerResult.merchantRef
      const providerRef =
        typeof providerRefValue === 'string' && providerRefValue.length > 0
          ? providerRefValue
          : merchantRef

      const providerMetadata =
        providerResult.metadata &&
        typeof providerResult.metadata === 'object' &&
        !Array.isArray(providerResult.metadata)
          ? providerResult.metadata as Record<string, unknown>
          : {}

      const checkoutDetails = {
        provider: provider.name,
        instructions:
          typeof providerMetadata.instructions === 'string'
            ? providerMetadata.instructions
            : undefined,
        paymentUrl:
          typeof providerResult.paymentUrl === 'string'
            ? providerResult.paymentUrl
            : undefined,
        qrImage:
          typeof providerResult.qrImage === 'string'
            ? providerResult.qrImage
            : undefined,
      }

      await db.payment.update({
        where: { id: payment.id },
        data: {
          providerRef,
          ...(typeof providerResult.amount === 'number' &&
            Number.isSafeInteger(providerResult.amount) &&
            providerResult.amount > 0
            ? { amount: providerResult.amount }
            : {}),
          expiresAt: providerResult.expiresAt
            ? typeof providerResult.expiresAt === 'string'
              ? new Date(providerResult.expiresAt)
              : providerResult.expiresAt
            : undefined,
          adminNote:
            checkoutDetails.instructions ||
            checkoutDetails.paymentUrl ||
            checkoutDetails.qrImage
              ? JSON.stringify(checkoutDetails)
              : undefined,
        },
      })

      const expiresAt = providerResult.expiresAt
        ? providerResult.expiresAt instanceof Date
          ? providerResult.expiresAt
          : new Date(providerResult.expiresAt)
        : payment.expiresAt

      return {
        ...payment,
        expiresAt,
        provider: provider.name,
        providerRef,
        providerReference:
          typeof providerResult.providerReference === 'string'
            ? providerResult.providerReference
            : undefined,
        paymentUrl: checkoutDetails.paymentUrl,
        qrImage: checkoutDetails.qrImage,
        paymentId:
          typeof providerResult.paymentId === 'string'
            ? providerResult.paymentId
            : undefined,
        metadata: providerResult.metadata,
        success:
          typeof providerResult.success === 'boolean'
            ? providerResult.success
            : undefined,
        message:
          typeof providerResult.message === 'string'
            ? providerResult.message
            : undefined,
      }
    } catch (error) {
      await db.payment.update({
        where: { id: payment.id },
        data: { status: 'CANCELLED' },
      })

      throw error
    }
  }

  static async processWebhook(
    provider: string,
    body: unknown,
    signature?: string,
    db?: PrismaClient
  ): Promise<{ success: boolean; message: string }> {
    if (!db) return withPaymentDatabase(undefined, (client) => this.processWebhook(provider, body, signature, client))
    const normalizedProvider = provider.toLowerCase()

    if (
      !['midtrans', 'xendit', 'tripay', 'duitku'].includes(
        normalizedProvider
      )
    ) {
      throw new Error('Provider webhook tidak didukung')
    }

    const providerInstance = this.createProvider(normalizedProvider, db)

    if (providerInstance.name.toLowerCase() !== normalizedProvider) {
      throw new Error('Provider webhook tidak cocok')
    }

    const isValidWebhook =
      (typeof providerInstance.validateCallback === 'function' &&
        providerInstance.validateCallback(body, signature)) ||
      (typeof providerInstance.verifyWebhookSignature === 'function' &&
        providerInstance.verifyWebhookSignature(body, signature))

    if (!isValidWebhook) {
      throw new Error('Invalid webhook signature')
    }

    const payload =
      typeof body === 'object' && body !== null
        ? (body as Record<string, unknown>)
        : {}

    let providerReference = ''
    let status: PrismaPaymentStatus = 'PENDING'

    switch (normalizedProvider) {
      case 'midtrans': {
        providerReference =
          typeof payload.order_id === 'string'
            ? payload.order_id
            : typeof payload.transaction_id === 'string'
              ? payload.transaction_id
              : ''

        const value =
          typeof payload.transaction_status === 'string'
            ? payload.transaction_status
            : ''

        status =
          value === 'settlement' || value === 'capture'
            ? 'PAID'
            : value === 'expire'
              ? 'EXPIRED'
              : 'PENDING'
        break
      }

      case 'xendit': {
        providerReference =
          typeof payload.id === 'string' ? payload.id : ''

        const value =
          typeof payload.status === 'string'
            ? payload.status
            : ''

        status =
          value === 'PAID' || value === 'SETTLED'
            ? 'PAID'
            : value === 'EXPIRED'
              ? 'EXPIRED'
              : 'PENDING'
        break
      }

      case 'tripay': {
        providerReference =
          typeof payload.reference === 'string'
            ? payload.reference
            : ''

        const value =
          typeof payload.status === 'string'
            ? payload.status
            : ''

        status =
          value === 'PAID' || value === 'SETTLED'
            ? 'PAID'
            : value === 'EXPIRED'
              ? 'EXPIRED'
              : 'PENDING'
        break
      }

      case 'duitku': {
        // The merchant order ID is the canonical local payment lookup key.
        // Duitku's separate reference is retained in provider metadata.
        providerReference =
          typeof payload.merchantOrderId === 'string'
            ? payload.merchantOrderId
            : ''

        const callbackResult = typeof payload.resultCode === 'string'
          ? payload.resultCode
          : ''
        const statusResult = typeof payload.statusCode === 'string'
          ? payload.statusCode
          : ''

        status =
          callbackResult === '00' || statusResult === '00'
            ? 'PAID'
            : callbackResult === '01'
              ? 'REJECTED'
              : statusResult === '02'
                ? 'CANCELLED'
                : 'PENDING'
        break
      }
    }

    if (!providerReference) {
      throw new Error('Provider reference tidak ditemukan')
    }

    if (normalizedProvider === 'duitku') {
      const amountText = String(payload.amount ?? '').trim()
      if (!/^\d+$/.test(amountText)) {
        throw new Error('Nominal callback Duitku tidak valid')
      }

      const callbackAmount = Number(amountText)
      const matchingPayment = await db.payment.findFirst({
        where: {
          providerRef: providerReference,
          provider: normalizedProvider,
        },
        select: { amount: true },
      })

      if (
        !Number.isSafeInteger(callbackAmount) ||
        callbackAmount <= 0 ||
        !matchingPayment ||
        matchingPayment.amount !== callbackAmount
      ) {
        throw new Error('Nominal callback Duitku tidak cocok')
      }
    }

    if (status === 'PAID') {
      const result = await this.processPaymentInternal(
        providerReference,
        normalizedProvider,
        db
      )

      return {
        success: result.success,
        message: result.message,
      }
    }

    if (
      status === 'EXPIRED' ||
      status === 'REJECTED' ||
      status === 'CANCELLED'
    ) {
      await db.payment.updateMany({
        where: {
          providerRef: providerReference,
          provider: normalizedProvider,
          status: 'PENDING',
        },
        data: { status },
      })
    }

    return {
      success: true,
      message: `Payment status: ${status}`,
    }
  }

  private static async processPaymentInternal(
    providerReference: string,
    provider: string,
    db: PrismaClient
  ): Promise<{ success: boolean; message: string }> {
    return db.$transaction(async (tx) => {
      const payment = await tx.payment.findFirst({
        where: {
          providerRef: providerReference,
          provider,
        },
        include: {
          package: true,
          user: true,
        },
      })

      if (!payment) {
        throw new Error('Payment tidak ditemukan')
      }

      if (payment.status === 'PAID') {
        return {
          success: true,
          message: 'Payment already processed',
        }
      }

      if (payment.status !== 'PENDING' && payment.status !== 'EXPIRED') {
        return {
          success: false,
          message: `Payment status is ${payment.status}`,
        }
      }

      // A signed callback or authenticated provider status is authoritative.
      // It may arrive after the local expiry cron has marked the row EXPIRED.
      const now = new Date()
      const transition = await tx.payment.updateMany({
        where: {
          id: payment.id,
          status: { in: ['PENDING', 'EXPIRED'] },
        },
        data: {
          status: 'PAID',
          reviewedAt: now,
        },
      })

      if (transition.count === 0) {
        const latest = await tx.payment.findUnique({
          where: { id: payment.id },
          select: { status: true },
        })

        return {
          success: latest?.status === 'PAID',
          message: latest?.status === 'PAID'
            ? 'Payment already processed'
            : `Payment status is ${latest?.status || 'UNKNOWN'}`,
        }
      }

      await WalletService.addCoinsInTransaction(
        tx as Prisma.TransactionClient,
        payment.userId,
        payment.package.coins,
        'TOPUP',
        payment.id,
        `Auto topup ${payment.package.name} via ${provider}`
      )

      const shouldNotify = await shouldSendNotification(
        payment.userId,
        'PAYMENT_APPROVED',
        new Date(),
        tx
      )
      if (shouldNotify) {
        await tx.notification.create({
          data: {
            userId: payment.userId,
            type: 'PAYMENT_APPROVED',
            title: 'Payment Berhasil',
            message: `${payment.package.coins} koin telah ditambahkan ke akun Anda melalui ${provider}`,
          },
        })
      }

      return {
        success: true,
        message: `Payment ${payment.id} processed`,
      }
    })
  }

  static async getPaymentStatus(paymentId: string, db?: PrismaClient): Promise<Prisma.PaymentGetPayload<{ include: { package: true; user: { select: { id: true; username: true; avatar: true } } } }> | null> {
    if (!db) return withPaymentDatabase(undefined, (client) => this.getPaymentStatus(paymentId, client))
    const payment = await db.payment.findUnique({
      where: { id: paymentId },
      include: {
        package: true,
        user: {
          select: {
            id: true,
            username: true,
            avatar: true,
          },
        },
      },
    })

    if (!payment) {
      throw new Error('Payment tidak ditemukan')
    }

    // Pembayaran manual hanya dapat diubah oleh admin.
    if (
      !payment.provider ||
      payment.provider === 'manual' ||
      !['PENDING', 'EXPIRED'].includes(payment.status) ||
      !payment.providerRef
    ) {
      return payment
    }

    const provider = this.createProvider(payment.provider.toLowerCase(), db)

    try {
      let result:
        | { status: string; metadata?: unknown }
        | undefined

      if (typeof provider.verifyPayment === 'function') {
        result = await provider.verifyPayment(payment.providerRef)
      } else if (
        typeof provider.getPaymentStatus === 'function'
      ) {
        result = await provider.getPaymentStatus(payment.providerRef)
      }

      // Providers without a status lookup must leave the stored payment state unchanged.
      if (!result) return payment

      const verifiedStatus = result.status.toUpperCase()

      if (verifiedStatus === 'PAID') {
        if (payment.provider === 'duitku') {
          const verified = (
            result.metadata &&
            typeof result.metadata === 'object' &&
            !Array.isArray(result.metadata)
          )
            ? result.metadata as Record<string, unknown>
            : null
          const verifiedAmount = Number(verified?.amount)
          const verifiedOrderId = verified?.merchantOrderId

          if (
            !Number.isSafeInteger(verifiedAmount) ||
            verifiedAmount !== payment.amount ||
            verifiedOrderId !== payment.providerRef
          ) {
            return payment
          }
        }

        await this.processPaymentInternal(
          payment.providerRef,
          payment.provider,
          db
        )
      } else if (
        verifiedStatus === 'EXPIRED' ||
        verifiedStatus === 'REJECTED' ||
        verifiedStatus === 'CANCELLED'
      ) {
        await db.payment.updateMany({
          where: {
            id: payment.id,
            status: 'PENDING',
          },
          data: {
            status: verifiedStatus as PrismaPaymentStatus,
            reviewedAt: new Date(),
          },
        })
      }

      if (
        verifiedStatus === 'PAID' ||
        verifiedStatus === 'EXPIRED' ||
        verifiedStatus === 'REJECTED' ||
        verifiedStatus === 'CANCELLED'
      ) {
        return await db.payment.findUnique({
          where: { id: paymentId },
          include: {
            package: true,
            user: {
              select: {
                id: true,
                username: true,
                avatar: true,
              },
            },
          },
        })
      }
    } catch {
      // Status database tetap digunakan jika verifikasi gagal.
    }

    return payment
  }

  static async manualApprove(
    paymentId: string,
    adminUserId: string,
    note?: string,
    db?: PrismaClient
  ): Promise<Prisma.PaymentGetPayload<{ include: { package: true } }>> {
    if (!db) return withPaymentDatabase(undefined, (client) => this.manualApprove(paymentId, adminUserId, note, client))
    return db.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        include: { package: true },
      })

      if (!payment) {
        throw new Error('Payment tidak ditemukan')
      }

      if (payment.provider !== 'manual') {
        throw new Error('Payment bukan pembayaran manual')
      }

      if (payment.status !== 'PENDING') {
        throw new Error(
          `Payment status adalah ${payment.status}`
        )
      }

      const now = new Date()
      if (payment.expiresAt && payment.expiresAt.getTime() <= now.getTime()) {
        throw new Error('Payment sudah kedaluwarsa')
      }

      const transition = await tx.payment.updateMany({
        where: {
          id: paymentId,
          status: 'PENDING',
          provider: 'manual',
          OR: [
            { expiresAt: null },
            { expiresAt: { gt: now } },
          ],
        },
        data: {
          status: 'PAID',
          reviewedAt: now,
          adminNote: note,
        },
      })

      if (transition.count === 0) {
        throw new Error('Payment sudah diproses')
      }

      await WalletService.addCoinsInTransaction(
        tx as Prisma.TransactionClient,
        payment.userId,
        payment.package.coins,
        'TOPUP',
        payment.id,
        `Manual approval ${payment.package.name}`
      )

      await tx.notification.create({
        data: {
          userId: payment.userId,
          type: 'PAYMENT_APPROVED',
          title: 'Payment Disetujui (Manual)',
          message: `${payment.package.coins} koin telah ditambahkan ke akun Anda`,
        },
      })

      return payment
    })
  }

  static async manualReject(
    paymentId: string,
    adminUserId: string,
    note?: string,
    db?: PrismaClient
  ): Promise<Prisma.PaymentGetPayload<Prisma.PaymentDefaultArgs>> {
    if (!db) return withPaymentDatabase(undefined, (client) => this.manualReject(paymentId, adminUserId, note, client))
    return db.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
      })

      if (!payment) {
        throw new Error('Payment tidak ditemukan')
      }

      if (payment.provider !== 'manual') {
        throw new Error('Payment bukan pembayaran manual')
      }

      if (payment.status !== 'PENDING') {
        throw new Error(
          `Payment status adalah ${payment.status}`
        )
      }

      const transition = await tx.payment.updateMany({
        where: {
          id: paymentId,
          status: 'PENDING',
          provider: 'manual',
        },
        data: {
          status: 'REJECTED',
          reviewedAt: new Date(),
          adminNote: note,
        },
      })

      if (transition.count === 0) {
        throw new Error('Payment sudah diproses')
      }

      await tx.notification.create({
        data: {
          userId: payment.userId,
          type: 'PAYMENT_REJECTED',
          title: 'Payment Ditolak',
          message:
            note ||
            'Payment Anda ditolak. Silakan hubungi admin.',
        },
      })

      return payment
    })
  }
}
    
