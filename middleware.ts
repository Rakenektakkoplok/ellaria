import { withAuth } from 'next-auth/middleware'
import { NextResponse } from 'next/server'

const ALWAYS_AVAILABLE = [
  '/coming-soon',
  '/login',
  '/register',
  '/api/auth',
  '/_next',
  '/favicon.ico',
  '/manifest.json',
  '/robots.txt',
]

export default withAuth(
  function middleware(req) {
    const { pathname } = req.nextUrl
    const token = req.nextauth.token

    if (ALWAYS_AVAILABLE.some((path) => pathname === path || pathname.startsWith(`${path}/`))) {
      return NextResponse.next()
    }

    const roles = Array.isArray(token?.roles)
      ? token.roles.map((role) => String(role))
      : [String(token?.role || 'USER')]
    const hasFullAccess = roles.includes('ADMIN') || roles.includes('FOUNDER')

    // Temporary site-wide maintenance gate. Only Admin and Founder bypass it.
    if (!hasFullAccess) {
      return NextResponse.redirect(new URL('/coming-soon', req.url))
    }

    return NextResponse.next()
  },
  {
    callbacks: {
      // The maintenance page and sign-in flow must remain reachable without a session.
      authorized: () => true,
    },
  }
)

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.json|robots.txt).*)'],
}
