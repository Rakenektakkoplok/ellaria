import { withAuth } from 'next-auth/middleware'
import { NextResponse } from 'next/server'

const PUBLIC_PATHS = [
  '/',
  '/login',
  '/register',
  '/search',
  '/series',
  '/api/auth',
  '/api/public',
  '/api/admin/setup-founder',
]

export default withAuth(
  function middleware(req) {
    const { pathname } = req.nextUrl
    const token = req.nextauth.token

    if (
      PUBLIC_PATHS.some(
        (path) => pathname === path || pathname.startsWith(`${path}/`)
      )
    ) {
      return NextResponse.next()
    }

    if (!token) {
      return NextResponse.redirect(new URL('/login', req.url))
    }

    // Support multi-role tokens and fall back to the legacy role.
    const roles = Array.isArray(token.roles)
      ? token.roles.map((role) => String(role))
      : [String(token.role || 'USER')]

    const hasAnyRole = (...allowed: string[]) =>
      allowed.some((role) => roles.includes(role))

    // Admin routes are restricted to Admin and Founder.
    // Moderators use the dedicated /moderator workspace and /api/moderator.
    if (
      pathname.startsWith('/admin') ||
      pathname.startsWith('/api/admin')
    ) {
      if (!hasAnyRole('ADMIN', 'FOUNDER')) {
        return NextResponse.redirect(new URL('/', req.url))
      }
    }

    if (
      pathname.startsWith('/creator') ||
      pathname.startsWith('/api/creator')
    ) {
      if (!hasAnyRole('CREATOR', 'ADMIN', 'FOUNDER')) {
        return NextResponse.redirect(new URL('/', req.url))
      }
    }

    if (
      pathname.startsWith('/translator') ||
      pathname.startsWith('/api/translator')
    ) {
      if (!hasAnyRole('TRANSLATOR', 'ADMIN', 'FOUNDER')) {
        return NextResponse.redirect(new URL('/', req.url))
      }
    }

    return NextResponse.next()
  },
  {
    callbacks: {
      // Allow the one-time Founder setup endpoint without an existing session.
      authorized: ({ req, token }) =>
        req.nextUrl.pathname === '/api/admin/setup-founder' || !!token,
    },
  }
)

export const config = {
  matcher: [
    '/admin/:path*',
    '/api/admin/:path*',

    '/creator/:path*',
    '/api/creator/:path*',

    '/translator/:path*',
    '/api/translator/:path*',

    '/bookmark/:path*',
    '/api/bookmarks/:path*',

    '/history/:path*',
    '/api/history/:path*',

    '/notifications/:path*',
    '/api/notifications/:path*',

    '/profile/:path*/edit',

    '/api/reader/:path*',
    '/api/coins/:path*',
    '/api/payments/:path*',
    '/api/vip/:path*',
    '/api/missions/:path*',
    '/api/daily-reward/:path*',
    '/api/follow/:path*',
    '/api/community/:path*',
    '/api/comments/:path*',
    '/api/upload/:path*',
  ],
}
