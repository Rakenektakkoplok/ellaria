import crypto from 'crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TripayProvider } from '@/lib/payments/Tripay'

describe('Tripay callback signature', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('validates the exact raw request body', () => {
    const privateKey = 'tripay-test-private-key'
    vi.stubEnv('TRIPAY_PRIVATE_KEY', privateKey)

    const provider = new TripayProvider()
    const rawBody = '{ "merchant_ref": "ORDER-1", "status": "PAID" }'
    const signature = crypto
      .createHmac('sha256', privateKey)
      .update(rawBody)
      .digest('hex')

    expect(provider.validateCallback(rawBody, signature)).toBe(true)
    expect(provider.validateCallback(JSON.stringify(JSON.parse(rawBody)), signature)).toBe(false)
  })

  it('rejects missing signatures and malformed signatures', () => {
    vi.stubEnv('TRIPAY_PRIVATE_KEY', 'tripay-test-private-key')
    const provider = new TripayProvider()

    expect(provider.validateCallback('{"status":"PAID"}', '')).toBe(false)
    expect(provider.validateCallback('{"status":"PAID"}', 'not-a-valid-signature')).toBe(false)
  })
})
