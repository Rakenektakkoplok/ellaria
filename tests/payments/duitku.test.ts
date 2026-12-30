import crypto from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DuitkuProvider } from '@/lib/payments/Duitku'

describe('Duitku payment integration', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('creates a transaction with the documented HMAC-SHA256 V1 signature', async () => {
    const apiKey = 'duitku-test-api-key'
    const merchantCode = 'DTEST'
    vi.stubEnv('DUITKU_API_KEY', apiKey)
    vi.stubEnv('DUITKU_MERCHANT_CODE', merchantCode)
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('DUITKU_PAYMENT_METHOD', 'SP')

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        responseCode: '00',
        paymentUrl: 'https://sandbox.duitku.com/pay/ORDER-1',
        reference: 'DUITKU-REF-1',
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const provider = new DuitkuProvider()
    const result = await provider.createPayment({
      merchantRef: 'ORDER-1',
      amount: 25000,
      itemName: 'Ellaria Coins',
      customerName: 'Ellaria User',
      customerEmail: 'user@example.com',
      callbackUrl: 'https://ellaria.example/api/webhooks/duitku',
      returnUrl: 'https://ellaria.example/coins',
    })

    const [, request] = fetchMock.mock.calls[0]
    const payload = JSON.parse(String(request.body))
    const expectedSignature = crypto
      .createHmac('sha256', apiKey)
      .update(`${merchantCode}ORDER-125000`)
      .digest('hex')

    expect(payload.signatureVersion).toBe('1')
    expect(payload.signature).toBe(expectedSignature)
    expect(payload.paymentMethod).toBe('SP')
    expect(result.providerReference).toBe('ORDER-1')
    expect(result.paymentUrl).toBe('https://sandbox.duitku.com/pay/ORDER-1')
  })

  it('rejects callback signatures when merchant, amount, or signature is invalid', () => {
    const apiKey = 'duitku-test-api-key'
    vi.stubEnv('DUITKU_API_KEY', apiKey)
    vi.stubEnv('DUITKU_MERCHANT_CODE', 'DTEST')

    const provider = new DuitkuProvider()
    const payload = {
      merchantCode: 'DTEST',
      merchantOrderId: 'ORDER-1',
      amount: '25000',
    }
    const signature = crypto
      .createHmac('sha256', apiKey)
      .update('DTEST25000ORDER-1')
      .digest('hex')

    expect(provider.verifyWebhookSignature(payload, signature)).toBe(true)
    expect(provider.verifyWebhookSignature({ ...payload, amount: '25001' }, signature)).toBe(false)
    expect(provider.verifyWebhookSignature({ ...payload, merchantCode: 'OTHER' }, signature)).toBe(false)
    expect(provider.verifyWebhookSignature(payload, 'invalid')).toBe(false)
  })

  it('maps a canceled transaction status to CANCELLED', async () => {
    vi.stubEnv('DUITKU_API_KEY', 'duitku-test-api-key')
    vi.stubEnv('DUITKU_MERCHANT_CODE', 'DTEST')
    vi.stubEnv('NODE_ENV', 'development')

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        merchantOrderId: 'ORDER-1',
        amount: '25000',
        statusCode: '02',
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const provider = new DuitkuProvider()
    const result = await provider.verifyPayment('ORDER-1')

    expect(result.status).toBe('CANCELLED')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://sandbox.duitku.com/webapi/api/merchant/transactionStatus',
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('rejects Duitku amounts below the provider minimum', async () => {
    vi.stubEnv('DUITKU_API_KEY', 'duitku-test-api-key')
    vi.stubEnv('DUITKU_MERCHANT_CODE', 'DTEST')

    const provider = new DuitkuProvider()
    await expect(provider.createPayment({
      merchantRef: 'ORDER-LOW',
      amount: 9000,
      callbackUrl: 'https://ellaria.example/api/webhooks/duitku',
      returnUrl: 'https://ellaria.example/coins',
    })).rejects.toThrow('minimal Rp10.000')
  })
})
