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
    this.baseUrl = process.env.NODE_ENV === 'production' ? 'https://api.duitku.com' : 'https://sandbox.duitku.com'
  }

  async createPayment(params: CreatePaymentParams): Promise<PaymentResult> {
    const userId = params.userId ?? 'anonymous'
    const merchantOrderId = params.merchantRef || `ELLARIA-${Date.now()}-${userId.slice(0, 6)}`
    // Duitku's current API requires HMAC-SHA256. Signature version 1
    // signs merchantCode + merchantOrderId + paymentAmount.
    const signature = crypto
      .createHmac('sha256', this.apiKey)
      .update(`${this.merchantCode}${merchantOrderId}${params.amount}`)
      .digest('hex')

    const payload = {
      merchantCode: this.merchantCode,
      merchantOrderId: merchantOrderId,
      paymentAmount: params.amount,
      paymentMethod: 'QRIS',
      signatureVersion: '1',
      customerName: params.customerName || 'User',
      customerEmail: params.customerEmail || 'user@ellaria.com',
      customerPhone: params.customerPhone || '',
      returnUrl: params.returnUrl || `${process.env.NEXT_PUBLIC_APP_URL}/payment/success`,
      cancelUrl: params.returnUrl || `${process.env.NEXT_PUBLIC_APP_URL}/payment/cancel`,
      callbackUrl: params.callbackUrl || process.env.PAYMENT_CALLBACK_URL || (process.env.NEXT_PUBLIC_APP_URL ? `${process.env.NEXT_PUBLIC_APP_URL.replace(/\\/$/, '')}/api/webhooks/duitku` : undefined),
      signature: signature,
      expiryPeriod: 60, // menit
    }

    const response = await fetch(`${this.baseUrl}/api/v2/transaction`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: this.apiKey,
      } as Record<string, string>,
      body: JSON.stringify(payload),
    })

    const data = await response.json()

    if (!response.ok) {
      throw new Error(`Duitku error: ${data.Message || 'Unknown error'}`)
    }

    return {
      paymentId: merchantOrderId,
      providerReference: (data.Reference as string) || merchantOrderId,
      paymentUrl: data.PaymentUrl,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      metadata: data,
      success: true,
    }
  }

  async verifyPayment(providerReference: string) {
    const response = await fetch(
      `${this.baseUrl}/api/merchant/transactionStatus?merchantCode=${this.merchantCode}&reference=${providerReference}`,
      {
        headers: {
          apikey: this.apiKey,
        },
      }
    )

    const data = await response.json()

    if (!response.ok) {
      return { status: 'FAILED' }
    }

    const statusMap: Record<string, string> = {
      '00': 'PAID',
      '01': 'PENDING',
      '02': 'EXPIRED',
      '03': 'REJECTED',
    }

    const statusCode =
      typeof data.statusCode === 'string'
        ? data.statusCode
        : typeof data.StatusCode === 'string'
          ? data.StatusCode
          : ''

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
    const reference = payload.reference
    const paymentCode = payload.paymentCode
    const resultCode = payload.resultCode
    const publisherOrderId = payload.publisherOrderId

    if (
      typeof merchantOrderId !== 'string' ||
      (typeof amount !== 'string' && typeof amount !== 'number') ||
      payload.merchantCode !== this.merchantCode ||
      !this.merchantCode ||
      !this.apiKey
    ) {
      return false
    }

    // V2 callbacks include publisherOrderId and must use the extended signature.
    // Otherwise use the V1 HMAC-SHA256 signature documented by Duitku.
    let stringToSign: string
    if (
      typeof reference === 'string' &&
      typeof paymentCode === 'string' &&
      typeof resultCode === 'string' &&
      typeof publisherOrderId === 'string'
    ) {
      stringToSign = `${this.merchantCode}${amount}${merchantOrderId}${reference}${paymentCode}${resultCode}${publisherOrderId}`
    } else {
      stringToSign = `${this.merchantCode}${amount}${merchantOrderId}`
    }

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
