import type {
  PaymentProvider,
  CreatePaymentParams,
  PaymentResult,
} from './PaymentProvider'

export class ManualQRISProvider implements PaymentProvider {
  name = 'manual'

  async createPayment(
    params: CreatePaymentParams
  ): Promise<PaymentResult> {
    const qrImage = process.env.QRIS_IMAGE_URL?.trim()

    // Never create a payable order with a fake placeholder QR.
    // The manual payment flow must be explicitly configured by the project owner.
    if (!qrImage || !/^https:\/\//i.test(qrImage)) {
      throw new Error(
        'Top up belum tersedia. Pembayaran manual Ellaria belum dikonfigurasi.'
      )
    }

    const userId = params.userId ?? 'anonymous'
    const paymentId =
      params.merchantRef ??
      `MANUAL-${Date.now()}-${userId.slice(0, 8)}`

    return {
      paymentId,
      providerReference: paymentId,
      qrImage,
      metadata: {
        instructions:
          'Gunakan QR resmi Ellaria yang ditampilkan. Pastikan nominal sesuai pesanan, lalu unggah bukti pembayaran. Coins baru ditambahkan setelah admin memverifikasi pembayaran.',
      },
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      success: true,
    }
  }

  async verifyPayment(_providerReference: string) {
    return { status: 'PENDING' as const }
  }

  verifyWebhookSignature(_body: unknown, _signature?: string): boolean {
    return false
  }

  validateCallback(_payload: unknown, _signature?: string): boolean {
    return false
  }
}
