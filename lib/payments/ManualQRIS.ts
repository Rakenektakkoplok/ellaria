import { randomInt } from 'node:crypto'
import { prisma } from '@/lib/db/prisma'
import type {
  PaymentProvider,
  CreatePaymentParams,
  PaymentResult,
} from './PaymentProvider'

export class ManualQRISProvider implements PaymentProvider {
  name = 'manual'

  async createPayment(params: CreatePaymentParams): Promise<PaymentResult> {
    const qrImage = process.env.QRIS_IMAGE_URL?.trim()
    const bankName = process.env.MANUAL_BANK_NAME?.trim()
    const bankAccount = process.env.MANUAL_BANK_ACCOUNT?.trim()
    const bankHolder = process.env.MANUAL_BANK_HOLDER?.trim()
    const hasBankDetails = Boolean(bankName && bankAccount)
    const hasQr = Boolean(qrImage && /^https:\/\//i.test(qrImage))
    // Prefer the official Ellaria QRIS image when configured.
    // A configured bank or e-wallet account is the fallback.
    const useQr = hasQr
    const useBank = !useQr && hasBankDetails
    const isEWallet = /^(DANA|OVO|GOPAY|GOJEK|SHOPEEPAY|LINKAJA)$/i.test(bankName || '')

    if (!useBank && !useQr) {
      throw new Error('Top up belum tersedia. Pengelola perlu mengatur rekening transfer resmi atau QRIS Ellaria terlebih dahulu.')
    }

    let totalAmount = Math.round(params.amount)
    let uniqueAmountFound = false

    for (let attempt = 0; attempt < 30; attempt += 1) {
      const candidate = Math.round(params.amount) + randomInt(100, 1000)
      const existing = await prisma.payment.findFirst({
        where: {
          provider: 'manual',
          status: 'PENDING',
          amount: candidate,
          expiresAt: { gt: new Date() },
        },
        select: { id: true },
      })
      if (!existing) {
        totalAmount = candidate
        uniqueAmountFound = true
        break
      }
    }

    if (!uniqueAmountFound) {
      throw new Error('Nominal unik sedang penuh. Silakan coba beberapa saat lagi.')
    }

    const paymentId = params.merchantRef || `MANUAL-${Date.now()}-${(params.userId || 'user').slice(0, 8)}`
    const instructions = useBank
      ? [
          'Pembayaran manual Ellaria',
          isEWallet ? `Metode pembayaran: ${bankName}` : `Bank tujuan: ${bankName}`,
          isEWallet ? `Nomor akun: ${bankAccount}` : `Nomor rekening: ${bankAccount}`,
          ...(bankHolder ? [`Nama penerima: ${bankHolder}`] : []),
          `Nominal tepat: Rp${totalAmount.toLocaleString('id-ID')}`,
          'Transfer sesuai nominal tepat termasuk tiga angka unik. Setelah membayar, unggah bukti pembayaran. Coins ditambahkan setelah admin memverifikasi dana masuk.',
        ].join('\n')
      : [
          'Pembayaran manual Ellaria',
          `Nominal tepat: Rp${totalAmount.toLocaleString('id-ID')}`,
          'Pindai QRIS resmi Ellaria dan pastikan nominal tepat. Setelah membayar, unggah bukti pembayaran. Coins ditambahkan setelah admin memverifikasi dana masuk.',
        ].join('\n')

    return {
      paymentId,
      providerReference: paymentId,
      amount: totalAmount,
      qrImage: useQr ? qrImage : undefined,
      metadata: { instructions, bankName: bankName || null, bankAccount: bankAccount || null, bankHolder: bankHolder || null },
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
