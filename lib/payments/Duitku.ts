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
    const datetime = new Date().toISOString().slice(0, 19).replace(/[^0-9]/g, '')

    const signature = crypto
      .createHash('md5')
      .update(`${this.merchantCode}${merchantOrderId}${params.amount}${datetime}${this.apiKey}`)
      .digest('hex')

    const payload = {
      merchantCode: this.merchantCode,
      merchantOrderId: merchantOrderId,
      paymentAmount: params.amount,
      paymentMethod: 'QRIS',
      customerName: params.customerName || 'User',
      customerEmail: params.customerEmail || 'user@ellaria.com',
      customerPhone: params.customerPhone || '',
      returnUrl: params.returnUrl || `${process.env.NEXT_PUBLIC_APP_URL}/payment/success`,
      cancelUrl: params.returnUrl || `${process.env.NEXT_PUBLIC_APP_URL}/payment/cancel`,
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

    return {
      status: statusMap[data.StatusCode] || 'PENDING',
      metadata: data,
    }
  }

  verifyWebhookSignature(body: unknown, signature: string): boolean {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return false

    const payload = body as Record<string, unknown>
    const merchantOrderId = payload.merchantOrderId
    const paymentAmount = payload.paymentAmount
    if (
      typeof merchantOrderId !== 'string' ||
      (typeof paymentAmount !== 'string' && typeof paymentAmount !== 'number')
    ) return false

    const expectedSignature = crypto
      .createHash('md5')
      .update(`${this.merchantCode}${merchantOrderId}${paymentAmount}${this.apiKey}`)
      .digest('hex')

    return signature === expectedSignature
  }
}
