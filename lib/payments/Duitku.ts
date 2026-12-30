import type { PaymentProvider, CreatePaymentParams, PaymentResult } from './PaymentProvider'
import crypto from 'crypto'

export class DuitkuProvider implements PaymentProvider {
  name = 'duitku'

  private apiKey: string
  private merchantCode: string
  private baseUrl: string

  constructor() {
    this.apiKey = process.env.DUITKU_API_KEY || ''
    this.merchantCode = process.env.DUITKU_MERCHANT_CODE || ''
    this.baseUrl = process.env.NODE_ENV === 'production' ? 'https://passport.duitku.com' : 'https://sandbox.duitku.com'
  }

  async createPayment(params: CreatePaymentParams): Promise<PaymentResult> {
    if (!this.apiKey || !this.merchantCode) {
      throw new Error('Konfigurasi Duitku belum lengkap.')
    }

    if (!Number.isSafeInteger(params.amount) || params.amount < 10000) {
      throw new Error('Nominal transaksi Duitku minimal Rp10.000 dan harus berupa bilangan bulat.')
    }

    const userId = params.userId ?? 'anonymous'
    const merchantOrderId =
      params.merchantRef || `ELLARIA-${Date.now()}-${userId.slice(0, 6)}`

    // Duitku API v2 inquiry uses HMAC-SHA256 V1:
    // merchantCode + merchantOrderId + paymentAmount.
    const signature = crypto
      .createHmac('sha256', this.apiKey)
      .update(`${this.merchantCode}${merchantOrderId}${params.amount}`)
      .digest('hex')

    const callbackUrl =
      params.callbackUrl ||
      process.env.DUITKU_CALLBACK_URL ||
      (process.env.NEXT_PUBLIC_APP_URL
        ? `${process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '')}/api/webhooks/duitku`
        : undefined)

    if (!callbackUrl) {
      throw new Error('URL callback Duitku belum dikonfigurasi.')
    }

    const returnUrl =
      params.returnUrl ||
      (process.env.NEXT_PUBLIC_APP_URL
        ? `${process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '')}/coins`
        : undefined)

    if (!returnUrl) {
      throw new Error('URL kembali pembayaran belum dikonfigurasi.')
    }

    const supportedMethods = new Set([
      'BC', 'M2', 'VA', 'I1', 'B1', 'BT', 'A1', 'AG', 'NC',
      'BR', 'S1', 'DM', 'BV', 'FT', 'IR', 'OV', 'SA', 'LF', 'LA',
      'DA', 'SL', 'OL', 'SP', 'NQ', 'SQ', 'JP', 'T1', 'T2', 'T3',
    ])
    const requestedMethod = params.method?.trim().toUpperCase()
    const configuredMethod = process.env.DUITKU_PAYMENT_METHOD?.trim().toUpperCase()
    const restrictedMethods = new Set(['VC', 'DN', 'AT'])

    if (
      (requestedMethod && restrictedMethods.has(requestedMethod)) ||
      (configuredMethod && restrictedMethods.has(configuredMethod))
    ) {
      throw new Error('Metode pembayaran kredit dan PayLater tidak tersedia di Ellaria.')
    }

    const paymentMethod =
      requestedMethod && supportedMethods.has(requestedMethod)
        ? requestedMethod
        : configuredMethod && supportedMethods.has(configuredMethod)
          ? configuredMethod
          : 'SP'

    const payload = {
      merchantCode: this.merchantCode,
      merchantOrderId,
      paymentAmount: params.amount,
      productDetails: params.itemName || 'Top up Ellaria Coins',
      email: params.customerEmail || 'user@ellaria.com',
      phoneNumber: params.customerPhone || '',
      customerVaName: (params.customerName || 'Ellaria User').slice(0, 20),
      paymentMethod,
      callbackUrl,
      returnUrl,
      signatureVersion: '1',
      signature,
      expiryPeriod: 60,
    }

    const response = await fetch(
      `${this.baseUrl}/webapi/api/merchant/v2/inquiry`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        cache: 'no-store',
      }
    )

    const data = await response.json().catch(() => ({}))
    if (!response.ok || !['00', 0].includes(data.responseCode)) {
      throw new Error(
        `Duitku error: ${data.responseMessage || data.Message || 'Unknown error'}`
      )
    }

    const paymentUrl =
      typeof data.paymentUrl === 'string'
        ? data.paymentUrl
        : typeof data.PaymentUrl === 'string'
          ? data.PaymentUrl
          : ''

    if (!paymentUrl) {
      throw new Error('Duitku tidak mengembalikan URL pembayaran.')
    }

    return {
      paymentId: merchantOrderId,
      // Keep the merchant order ID as the canonical local lookup key.
      // Duitku's separate reference remains available in metadata.
      providerReference: merchantOrderId,
      paymentUrl,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      metadata: data,
      success: true,
    }
  }

  async verifyPayment(merchantOrderId: string) {
    if (!this.apiKey || !this.merchantCode || !merchantOrderId) {
      return { status: 'PENDING' }
    }

    const signature = crypto
      .createHmac('sha256', this.apiKey)
      .update(`${this.merchantCode}${merchantOrderId}`)
      .digest('hex')

    const response = await fetch(
      `${this.baseUrl}/webapi/api/merchant/transactionStatus`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          merchantCode: this.merchantCode,
          merchantOrderId,
          signature,
        }),
        cache: 'no-store',
      }
    )

    const data = await response.json().catch(() => ({}))
    if (!response.ok) return { status: 'PENDING' }

    const statusCode =
      typeof data.statusCode === 'string'
        ? data.statusCode
        : typeof data.StatusCode === 'string'
          ? data.StatusCode
          : ''

    const statusMap: Record<string, string> = {
      '00': 'PAID',
      '01': 'PENDING',
      '02': 'CANCELLED',
    }

    return {
      status: statusMap[statusCode] || 'PENDING',
      metadata: data,
    }
  }

  verifyWebhookSignature(body: unknown, signature?: string): boolean {
    if (!body || typeof body !== 'object' || Array.isArray(body) || typeof signature !== 'string') {
      return false
    }

    const payload = body as Record<string, unknown>
    const merchantOrderId = payload.merchantOrderId
    const amount = payload.amount

    if (
      typeof merchantOrderId !== 'string' ||
      !merchantOrderId.trim() ||
      (typeof amount !== 'string' && typeof amount !== 'number') ||
      !/^\d+$/.test(String(amount).trim()) ||
      !/^[a-f0-9]{64}$/i.test(signature) ||
      payload.merchantCode !== this.merchantCode ||
      !this.merchantCode ||
      !this.apiKey
    ) {
      return false
    }

    // The create request explicitly sends signatureVersion: '1'.
    // Duitku includes V2-only fields in callback payloads even for V1, so
    // field presence must not be used to infer the signature version.
    const stringToSign = `${this.merchantCode}${amount}${merchantOrderId}`
    const expected = crypto
      .createHmac('sha256', this.apiKey)
      .update(stringToSign)
      .digest('hex')
    const received = Buffer.from(signature.toLowerCase(), 'utf8')
    const expectedBuffer = Buffer.from(expected, 'utf8')
    return received.length === expectedBuffer.length &&
      crypto.timingSafeEqual(received, expectedBuffer)
  }
}
