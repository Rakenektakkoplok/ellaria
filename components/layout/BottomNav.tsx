
'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  Home,
  Compass,
  Plus,
  MessageCircle,
  User,
} from 'lucide-react'
import { ROUTES } from '@/lib/routes'

const navItems = [
  {
    label: 'Home',
    href: ROUTES.home,
    icon: Home,
  },
  {
    label: 'Discover',
    href: ROUTES.discover,
    icon: Compass,
  },
  {
    label: 'Create',
    href: ROUTES.create,
    icon: Plus,
  },
  {
    label: 'Chat',
    href: ROUTES.chat,
    icon: MessageCircle,
  },
  {
    label: 'Profile',
    href: ROUTES.profile,
    icon: User,
  },
]

export function BottomNav() {
  const pathname = usePathname()

  const isActive = (href: string) => {
    if (href === ROUTES.home) {
      return pathname === ROUTES.home
    }

    if (href === ROUTES.chat) {
      return (
        pathname === ROUTES.chat ||
        pathname.startsWith(`${ROUTES.chat}/`)
      )
    }

    return (
      pathname === href ||
      pathname.startsWith(`${href}/`)
    )
  }

  const isConversationRoom =
    (pathname.startsWith('/chat/') && pathname !== '/chat/') ||
    pathname === '/community/chat'

  const hiddenRoutes = [
    '/reader/',
    '/login',
    '/register',
  ]

  const shouldHide = hiddenRoutes.some((route) =>
    pathname.startsWith(route)
  )

  if (shouldHide || isConversationRoom) return null

  return (
    <>
      <div
        aria-hidden="true"
        className="h-[calc(86px+env(safe-area-inset-bottom))] md:hidden"
      />
      <nav
      aria-label="Navigasi utama"
      className="liquid-glass ellaria-nav-glass ellaria-bottom-nav-glass fixed bottom-[calc(10px+env(safe-area-inset-bottom))] left-1/2 z-[90] w-[calc(100%-24px)] max-w-md -translate-x-1/2 overflow-hidden rounded-2xl border border-[rgba(223,230,233,0.24)] bg-[rgba(39,48,70,0.86)] shadow-[0_8px_28px_rgba(20,27,45,0.26)] md:hidden"
    >
      <div className="flex h-[66px] items-center justify-around px-1">
        {navItems.map((item) => {
          const Icon = item.icon
          const active = isActive(item.href)
          const isCreate = item.label === 'Create'

          return (
            <Link
              key={item.label}
              href={item.href}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              className={`relative flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-1 ${
                active ? 'text-[#DFE6E9]' : 'text-[#DFE6E9]/60'
              }`}
            >
              <span
                className={`flex h-8 w-10 items-center justify-center rounded-xl ${
                  active
                    ? 'bg-[#97A7D3]/15'
                    : isCreate
                      ? 'bg-[#97A7D3]/10'
                      : ''
                }`}
              >
                <Icon
                  size={20}
                  strokeWidth={active ? 2.3 : 1.7}
                />
              </span>

              <span className="text-[10px] font-medium">
                {item.label}
              </span>

              {active && (
                <span className="absolute bottom-0 h-[2px] w-6 rounded-full bg-[#97A7D3]" />
              )}
            </Link>
          )
        })}
      </div>
      </nav>
    </>
  )
}
      
