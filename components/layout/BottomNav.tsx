
'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  Home,
  Search,
  MessageCircle,
  Bookmark,
  User,
} from 'lucide-react'

const navItems = [
  { label: 'Home', href: '/', icon: Home },
  { label: 'Jelajah', href: '/search', icon: Search },
  { label: 'Komunitas', href: '/community', icon: MessageCircle },
  { label: 'Koleksi', href: '/bookmark', icon: Bookmark },
  { label: 'Profil', href: '/profile', icon: User },
]

export function BottomNav() {
  const pathname = usePathname()

  return (
    <nav
      aria-label="Navigasi utama"
      className="
        fixed
        bottom-[calc(10px+env(safe-area-inset-bottom))]
        left-1/2
        z-50
        w-[calc(100%-24px)]
        max-w-md
        -translate-x-1/2
        md:hidden
        overflow-hidden
        rounded-2xl
        border border-violet-300/20
        bg-[#171024]/75
        shadow-[0_8px_40px_rgba(0,0,0,0.45)]
        backdrop-blur-2xl
        supports-[backdrop-filter]:bg-[#171024]/60
      "
    >
      <div className="flex h-[68px] items-center justify-around px-1">
        {navItems.map((item) => {
          const Icon = item.icon

          const isActive =
            item.href === '/'
              ? pathname === '/'
              : pathname === item.href ||
                pathname.startsWith(`${item.href}/`)

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`
                relative flex h-full min-w-0 flex-1
                flex-col items-center justify-center
                gap-1 rounded-xl transition-all duration-300
                ${
                  isActive
                    ? 'text-violet-200'
                    : 'text-white/50 hover:text-white/90'
                }
              `}
            >
              <span
                className={`
                  flex h-9 w-12 items-center justify-center
                  rounded-xl border transition-all duration-300
                  ${
                    isActive
                      ? 'border-violet-300/20 bg-violet-400/15 shadow-[0_0_18px_rgba(167,139,250,0.18)]'
                      : 'border-transparent bg-transparent'
                  }
                `}
              >
                <Icon
                  size={21}
                  strokeWidth={isActive ? 2.3 : 1.7}
                />
              </span>

              <span
                className={`
                  text-[10px] font-medium tracking-wide
                  ${
                    isActive
                      ? 'text-violet-200'
                      : 'text-white/50'
                  }
                `}
              >
                {item.label}
              </span>

              {isActive && (
                <span className="absolute bottom-0 h-[2px] w-6 rounded-full bg-violet-300 shadow-[0_0_10px_rgba(196,181,253,0.8)]" />
              )}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
