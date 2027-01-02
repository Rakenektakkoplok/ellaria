import type { PrismaClient } from '@prisma/client'
import type {
  PaymentProvider,
  CreatePaymentParams,
  PaymentResult,
} from './PaymentProvider'

function secureRandomInt(min: number, max: number) {
  const range = max - min
  if (!Number.isSafeInteger(range) || range <= 0) throw new Error('Invalid random integer range')
  const ceiling = Math.floor(0x1_0000_0000 / range) * range
  const value = new Uint32Array(1)
  do { crypto.getRandomValues(value) } while (value[0] >= ceiling)
  return min + (value[0] % range)
}

export class ManualQRISProvider implements PaymentProvider {
  name = 'manual'
  private readonly db: PrismaClient

  constructor(db: PrismaClient) {
    this.db = db
  }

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

    const paymentRecordId = params.paymentRecordId
    if (!paymentRecordId) {
      throw new Error('ID pembayaran tidak tersedia untuk reservasi nominal unik.')
    }

    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000)
    let totalAmount = Math.round(params.amount)
    let uniqueAmountFound = false

    for (let attempt = 0; attempt < 30; attempt += 1) {
      const candidate = Math.round(params.amount) + secureRandomInt(100, 1000)

      try {
        const reserved = await this.db.$transaction(async (tx) => {
          const existing = await tx.payment.findFirst({
            where: {
              provider: 'manual',
              status: 'PENDING',
              amount: candidate,
              OR: [
                { expiresAt: null },
                { expiresAt: { gt: new Date() } },
              ],
            },
            select: { id: true },
          })

          if (existing) return false

          const updated = await tx.payment.updateMany({
            where: {
              id: paymentRecordId,
              provider: 'manual',
              status: 'PENDING',
              amount: Math.round(params.amount),
            },
            data: {
              amount: candidate,
              expiresAt,
            },
          })

          return updated.count === 1
        }, { isolationLevel: 'Serializable' })

        if (reserved) {
          totalAmount = candidate
          uniqueAmountFound = true
          break
        }
      } catch (error) {
        const code =
          typeof error === 'object' && error !== null && 'code' in error
            ? error.code
            : undefined
        if (code !== 'P2034') throw error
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
      expiresAt,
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
