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

    // Moderators may use the shared dashboard and report workspace only.
    // All administrative APIs and other admin pages remain Admin/Founder-only.
    const isModeratorWorkspace =
      pathname === '/admin' ||
      pathname === '/admin/dashboard' ||
      pathname === '/admin/reports'

    const isAdminApi = pathname.startsWith('/api/admin')
    const isAdminPage = pathname.startsWith('/admin') && !isAdminApi

    if (isAdminApi && !hasAnyRole('ADMIN', 'FOUNDER')) {
      return NextResponse.redirect(new URL('/', req.url))
    }

    if (
      isAdminPage &&
      !hasAnyRole('ADMIN', 'FOUNDER') &&
      !(isModeratorWorkspace && hasAnyRole('MODERATOR'))
    ) {
      return NextResponse.redirect(new URL('/', req.url))
    }

    if (
      pathname.startsWith('/creator') ||
      pathname.startsWith('/api/creator')
    ) {
      if (!hasAnyRole('CREATOR', 'ADMIN', 'FOUNDER')) {
        return NextResponse.redirect(new URL('/', req.url))
      }
    }

    // Translator access is verified against the current database role by
    // /api/translator handlers. Do not trust a potentially stale JWT role list
    // here: Founder/Admin may have received a role while already signed in.
    // The page itself only renders task data returned by those protected APIs.
    if (
      pathname.startsWith('/translator') ||
      pathname.startsWith('/api/translator')
    ) {
      return NextResponse.next()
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
