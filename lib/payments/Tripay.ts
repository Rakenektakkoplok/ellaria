import crypto from 'crypto'
import type {
  CreatePaymentParams,
  PaymentProvider,
  PaymentResult,
} from './PaymentProvider'

const TRIPAY_BASE_URL =
  process.env.TRIPAY_BASE_URL ||
  (process.env.NODE_ENV === 'production'
    ? 'https://tripay.co.id/api'
    : 'https://tripay.co.id/api-sandbox')

export class TripayProvider implements PaymentProvider {
  name = 'tripay'

  private apiKey: string
  private privateKey: string
  private merchantCode: string

  constructor() {
    this.apiKey = process.env.TRIPAY_API_KEY || ''
    this.privateKey = process.env.TRIPAY_PRIVATE_KEY || ''
    this.merchantCode = process.env.TRIPAY_MERCHANT_CODE || ''
  }

  private ensureConfigured() {
    if (!this.apiKey || !this.privateKey || !this.merchantCode) {
      throw new Error(
        'Konfigurasi TriPay belum lengkap. Isi TRIPAY_API_KEY, TRIPAY_PRIVATE_KEY, dan TRIPAY_MERCHANT_CODE.'
      )
    }
  }

  async createPayment(
    params: CreatePaymentParams
  ): Promise<PaymentResult> {
    this.ensureConfigured()

    const allowedMethods = new Set([
      'PERMATAVA', 'BNIVA', 'BRIVA', 'MANDIRIVA', 'BCASVA', 'JATIMVA',
      'ALFAMART', 'INDOMARET', 'ALFAMIDI',
      'OVO', 'DANA', 'SHOPEEPAY',
      'QRIS', 'QRISC', 'QRIS2', 'QRIS_SHOPEEPAY',
    ])
    const requestedMethod = params.method?.trim().toUpperCase()
    const configuredMethod =
      process.env.TRIPAY_PAYMENT_METHOD?.trim().toUpperCase() || 'QRIS'
    const method =
      !requestedMethod || requestedMethod === 'BANK_TRANSFER'
        ? configuredMethod
        : requestedMethod

    if (!allowedMethods.has(method)) {
      throw new Error('Metode pembayaran TriPay tidak didukung Ellaria.')
    }

    const signature = crypto
      .createHmac('sha256', this.privateKey)
      .update(
        this.merchantCode +
          params.merchantRef +
          params.amount
      )
      .digest('hex')

    const payload = {
      method,
      merchant_ref: params.merchantRef,
      amount: params.amount,
      customer_name: params.customerName,
      customer_email: params.customerEmail,
      customer_phone: params.customerPhone || '',
      order_items: [
        {
          sku: params.merchantRef,
          name: params.itemName,
          price: params.amount,
          quantity: 1,
        },
      ],
      callback_url:
        params.callbackUrl ||
        process.env.TRIPAY_CALLBACK_URL,
      return_url:
        params.returnUrl ||
        process.env.TRIPAY_RETURN_URL,
      expired_time:
        Math.floor(Date.now() / 1000) + 60 * 60,
      signature,
    }

    const response = await fetch(
      `${TRIPAY_BASE_URL}/transaction/create`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    )

    const data = await response.json()

    if (!response.ok || !data.success) {
      throw new Error(
        data?.message ||
          'Gagal membuat transaksi TriPay'
      )
    }

    const result = data.data

    return {
      success: true,
      providerReference: result.reference,
      paymentId: result.merchant_ref,
      amount: result.amount,
      status: result.status,
      paymentUrl: result.checkout_url,
      qrImage:
        result.qr_url ||
        result.qr_url_image,
      metadata: result,
      expiresAt: result.expired_time
        ? new Date(result.expired_time * 1000)
        : undefined,
    }
  }

  async getPaymentStatus(
    reference: string
  ): Promise<{
    status: string
    metadata?: unknown
  }> {
    this.ensureConfigured()

    const response = await fetch(
      `${TRIPAY_BASE_URL}/transaction/detail?reference=${encodeURIComponent(
        reference
      )}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
        },
        cache: 'no-store',
      }
    )

    const data = await response.json()

    if (!response.ok || !data.success) {
      throw new Error(
        data?.message ||
          'Gagal mengambil status pembayaran'
      )
    }

    const result = data.data

    return {
      status: result.status,
      metadata: result,
    }
  }

  validateCallback(
    rawBody: string,
    signature: string
  ): boolean {
    if (!signature || !this.privateKey) {
      return false
    }

    const expectedSignature = crypto
      .createHmac('sha256', this.privateKey)
      .update(rawBody)
      .digest('hex')

    if (
      expectedSignature.length !==
      signature.length
    ) {
      return false
    }

    return crypto.timingSafeEqual(
      Buffer.from(expectedSignature),
      Buffer.from(signature)
    )
  }
}

// Jangan instantiate TripayProvider saat build.
// Instance hanya dibuat ketika memang dibutuhkan.
export const tripayProvider = new TripayProvider()
