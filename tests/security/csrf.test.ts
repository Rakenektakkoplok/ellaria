import { describe, expect, it } from 'vitest'
import { CSRFProtection } from '@/lib/security/csrf'

describe('CSRF protection', () => {
  it('generates a 32-byte hexadecimal token', () => {
    const token = CSRFProtection.generateToken()

    expect(token).toMatch(/^[a-f0-9]{64}$/)
  })

  it('accepts matching tokens', () => {
    expect(CSRFProtection.verifyToken('same-token', 'same-token')).toBe(true)
  })

  it('rejects mismatched tokens', () => {
    expect(CSRFProtection.verifyToken('token-one', 'token-two')).toBe(false)
  })

  it('rejects missing or different-length tokens safely', () => {
    expect(CSRFProtection.verifyToken('', 'token')).toBe(false)
    expect(CSRFProtection.verifyToken('short', 'a-much-longer-token')).toBe(false)
  })
})
