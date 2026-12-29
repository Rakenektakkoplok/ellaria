import crypto, { timingSafeEqual } from 'crypto'
import type { NextRequest } from 'next/server'

export class CSRFProtection {
  static generateToken(): string {
    return crypto.randomBytes(32).toString('hex')
  }

  static verifyToken(token: string, storedToken: string): boolean {
    if (!token || !storedToken) return false

    const provided = Buffer.from(token, 'utf8')
    const expected = Buffer.from(storedToken, 'utf8')

    return provided.length === expected.length && timingSafeEqual(provided, expected)
  }

  static middleware(req: NextRequest): boolean {
    // Skip for GET requests
    if (req.method === 'GET') return true

    const csrfToken = req.headers.get('x-csrf-token')
    const storedToken = req.cookies.get('csrf-token')?.value
    if (!csrfToken || !storedToken) {
      return false
    }

    return this.verifyToken(csrfToken, storedToken)
  }
}
