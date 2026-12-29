
'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSession, signOut } from 'next-auth/react'
import {
  Search,
  Menu,
  X,
  User,
  LogOut,
  Bell,
  BookOpen,
  Trophy,
  Users,
  ShoppingBag,
  Settings,
  Coins,
  Gift,
  Bookmark,
  History,
  Crown,
  TrendingUp,
  Sparkles,
  Package,
  Languages,
  ShieldCheck,
} from 'lucide-react'
import { ROUTES } from '@/lib/routes'

const exploreLinks = [
  { href: ROUTES.trending, label: 'Trending', icon: TrendingUp },
  { href: ROUTES.newSeries, label: 'New Series', icon: Sparkles },
  { href: ROUTES.newUpdate, label: 'New Updates', icon: BookOpen },
  { href: ROUTES.leaderboard, label: 'Leaderboard', icon: Trophy },
]

const libraryLinks = [
  { href: ROUTES.bookmark, label: 'Bookmark', icon: Bookmark },
  { href: ROUTES.history, label: 'Reading History', icon: History },
]

const infoLinks = [
  { href: ROUTES.shop, label: 'Shop', icon: ShoppingBag },
  { href: '/about', label: 'Tentang Ellaria', icon: Users },
  { href: '/panduan', label: 'Panduan & Bantuan', icon: BookOpen },
]

const rewardLinks = [
  { href: ROUTES.coins, label: 'Ellaria Coins', icon: Coins },
  { href: ROUTES.dailyReward, label: 'Daily Reward', icon: Gift },
  { href: ROUTES.vip, label: 'VIP Membership', icon: Crown },
  { href: ROUTES.inventory, label: 'Inventory', icon: Package },
]

export function Navbar() {
  const { data: session } = useSession()
  const pathname = usePathname()
  const sessionRoles = Array.from(new Set([
    session?.user?.role,
    ...(session?.user?.roles ?? []),
  ].filter(Boolean))) as string[]
  const canOpenCreator = sessionRoles.some(role => ['CREATOR', 'ADMIN', 'FOUNDER'].includes(role))
  const canOpenTranslator = sessionRoles.some(role => ['TRANSLATOR', 'ADMIN', 'FOUNDER'].includes(role))
  const canOpenModerator = sessionRoles.some(role => ['MODERATOR', 'ADMIN', 'FOUNDER'].includes(role))


  const [menuOpen, setMenuOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [unreadNotifications, setUnreadNotifications] = useState(0)

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 10)

    window.addEventListener('scroll', handleScroll, { passive: true })
    handleScroll()

    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  useEffect(() => {
    if (!session) {
      setUnreadNotifications(0)
      return
    }

    const controller = new AbortController()

    async function loadNotifications() {
      try {
        const res = await fetch(
          '/api/notifications?unread=true&limit=1',
          {
            cache: 'no-store',
            signal: controller.signal,
          }
        )

        if (!res.ok) return

        const data = await res.json()

        if (data.success) {
          setUnreadNotifications(
            Math.max(0, Number(data.unreadCount) || 0)
          )
        }
      } catch (error) {
        if (
          error instanceof Error &&
          error.name === 'AbortError'
        ) return

        setUnreadNotifications(0)
      }
    }

    void loadNotifications()

    return () => controller.abort()
  }, [session])

  useEffect(() => {
    setMenuOpen(false)
    setProfileOpen(false)
  }, [pathname])

  const isActive = (href: string) =>
    href === ROUTES.home
      ? pathname === href
      : pathname === href || pathname.startsWith(`${href}/`)

  const closeMenus = () => {
    setMenuOpen(false)
    setProfileOpen(false)
  }

  if (pathname.startsWith('/cloud')) return null

  const isConversationRoom =
    (pathname.startsWith('/chat/') && pathname !== '/chat/') ||
    pathname === '/community/chat'
  const isReaderRoute = pathname.startsWith('/reader/')

  // Reader and conversation screens are immersive: keep only their own
  // in-page controls so the global header never covers reading/chat content.
  if (isConversationRoom || isReaderRoute) return null

  const glassButton =
    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-100/15 bg-sky-100/[0.05] text-white/75 transition hover:bg-sky-100/[0.12] hover:text-white'

  return (
    <header
      className={`sticky top-0 z-[100] w-full border-b transition-colors duration-200 ${
        scrolled || menuOpen || profileOpen
          ? 'border-sky-100/15 bg-[rgba(34,54,75,0.88)] shadow-[0_3px_14px_rgba(0,0,0,0.14)] backdrop-blur-md'
          : 'border-sky-100/[0.10] bg-[rgba(34,54,75,0.76)] backdrop-blur-sm'
      }`}
    >
      <div className="mx-auto flex h-[64px] max-w-7xl items-center justify-between gap-3 px-3 sm:px-4">
        <Link
          href={ROUTES.home}
          onClick={closeMenus}
          className="flex min-w-0 shrink-0 items-center gap-2"
          aria-label="Ellaria Home"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-100/20 bg-sky-100/10 text-sky-100">
            <BookOpen size={19} />
          </span>

          <span className="font-semibold tracking-[0.14em] text-white">
            ELLARIA
          </span>
        </Link>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            href={ROUTES.search}
            onClick={closeMenus}
            aria-label="Search"
            className={glassButton}
          >
            <Search size={19} />
          </Link>

          {session && (
            <Link
              href={ROUTES.notifications}
              onClick={closeMenus}
              aria-label="Notifications"
              className={`${glassButton} relative`}
            >
              <Bell size={19} />

              {unreadNotifications > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full border border-[#17283a] bg-sky-200 px-1 text-[9px] font-bold text-[#0c1421]">
                  {unreadNotifications > 9
                    ? '9+'
                    : unreadNotifications}
                </span>
              )}
            </Link>
          )}

          {session ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(!profileOpen)
                  setMenuOpen(false)
                }}
                aria-label="Profile menu"
                aria-expanded={profileOpen}
                className="flex h-10 items-center gap-1.5 rounded-xl border border-sky-100/15 bg-sky-100/[0.05] p-1.5"
              >
                <span className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full border border-sky-100/25 bg-sky-100/10">
                  {session.user?.avatar ? (
                    <img
                      src={session.user.avatar}
                      alt="Avatar"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <User size={16} className="text-sky-100" />
                  )}
                </span>
              </button>

              {profileOpen && (
                <div className="absolute right-0 top-full mt-2 w-60 overflow-hidden rounded-xl border border-sky-100/15 bg-[rgba(30,48,68,0.96)] p-2 shadow-lg backdrop-blur-md">
                  <div className="border-b border-white/10 px-3 py-3">
                    <p className="truncate text-sm font-semibold text-white">
                      {session.user?.username || 'User'}
                    </p>
                    <p className="truncate text-xs text-white/45">
                      {session.user?.email}
                    </p>
                  </div>

                  <DropdownLink
                    href={ROUTES.profile}
                    label="My Profile"
                    icon={<User size={17} />}
                    onClick={closeMenus}
                  />

                  <DropdownLink
                    href={ROUTES.settings}
                    label="Settings"
                    icon={<Settings size={17} />}
                    onClick={closeMenus}
                  />

                  <button
                    type="button"
                    onClick={() => {
                      closeMenus()
                      void signOut()
                    }}
                    className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm text-red-300 hover:bg-red-400/10"
                  >
                    <LogOut size={17} />
                    Logout
                  </button>
                </div>
              )}
            </div>
          ) : (
            <Link
              href="/login"
              className="rounded-xl border border-sky-100/20 bg-sky-100/10 px-3 py-2.5 text-sm font-semibold text-sky-100"
            >
              Login
            </Link>
          )}

          <button
            type="button"
            onClick={() => {
              setMenuOpen(!menuOpen)
              setProfileOpen(false)
            }}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            className={glassButton}
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="max-h-[calc(100dvh-64px)] overflow-y-auto border-t border-sky-100/10 bg-[rgba(28,45,64,0.96)] px-3 py-4 shadow-xl backdrop-blur-md md:px-6 md:py-5">
          <div className="mx-auto grid max-w-7xl gap-5 md:grid-cols-2 xl:grid-cols-3">
            <MenuSection title="Jelajahi">
              {exploreLinks.map((item) => (
                <MenuLink
                  key={item.href}
                  {...item}
                  active={isActive(item.href)}
                  onClick={closeMenus}
                />
              ))}
            </MenuSection>

            <MenuSection title="Ellaria">
              {infoLinks.map((item) => (
                <MenuLink
                  key={item.href}
                  {...item}
                  active={isActive(item.href)}
                  onClick={closeMenus}
                />
              ))}
            </MenuSection>

            {session && (
              <>
                <MenuSection title="Perpustakaan">
                  {libraryLinks.map((item) => (
                    <MenuLink
                      key={item.href}
                      {...item}
                      active={isActive(item.href)}
                      onClick={closeMenus}
                    />
                  ))}
                </MenuSection>

                <MenuSection title="Rewards & Collection">
                  {rewardLinks.map((item) => (
                    <MenuLink
                      key={item.href}
                      {...item}
                      active={isActive(item.href)}
                      onClick={closeMenus}
                    />
                  ))}
                </MenuSection>

                {(canOpenCreator || canOpenTranslator || canOpenModerator) && (
                  <MenuSection title="Workspace">
                    {canOpenCreator && <MenuLink href="/create" label="Creator Studio" icon={BookOpen} active={isActive('/create')} onClick={closeMenus} />}
                    {canOpenTranslator && <MenuLink href="/translator" label="Translator Studio" icon={Languages} active={isActive('/translator')} onClick={closeMenus} />}
                    {canOpenModerator && <MenuLink href="/moderator" label="Moderator Panel" icon={ShieldCheck} active={isActive('/moderator')} onClick={closeMenus} />}
                    {sessionRoles.some(role => ['ADMIN', 'FOUNDER'].includes(role)) && <MenuLink href="/admin/dashboard" label="Admin Dashboard" icon={Settings} active={isActive('/admin/dashboard')} onClick={closeMenus} />}
                    {sessionRoles.includes('FOUNDER') && <MenuLink href="/founder" label="Founder Control" icon={Crown} active={isActive('/founder')} onClick={closeMenus} />}
                  </MenuSection>
                )}

                <MenuSection title="Akun">
                  <MenuLink
                    href={ROUTES.profile}
                    label="My Profile"
                    icon={User}
                    active={isActive(ROUTES.profile)}
                    onClick={closeMenus}
                  />
                  <MenuLink
                    href={ROUTES.settings}
                    label="Settings"
                    icon={Settings}
                    active={isActive(ROUTES.settings)}
                    onClick={closeMenus}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      closeMenus()
                      void signOut({ callbackUrl: '/login' })
                    }}
                    className="flex min-h-11 items-center gap-2.5 rounded-lg border border-transparent px-3 py-2 text-xs text-red-200/80 transition hover:bg-red-300/[0.07]"
                  >
                    <LogOut size={17} />
                    <span>Logout</span>
                  </button>
                </MenuSection>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  )
}

function MenuSection({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section>
      <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-sky-200/60">
        {title}
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        {children}
      </div>
    </section>
  )
}

function MenuLink({
  href,
  label,
  icon: Icon,
  active,
  onClick,
}: {
  href: string
  label: string
  icon: React.ElementType
  active: boolean
  onClick: () => void
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`flex min-h-11 items-center gap-2.5 rounded-lg border px-3 py-2 text-xs transition ${
        active
          ? 'border-sky-100/15 bg-sky-100/10 text-sky-100'
          : 'border-transparent text-white/70 hover:bg-sky-100/[0.06]'
      }`}
    >
      <Icon size={17} />
      <span className="min-w-0">{label}</span>
    </Link>
  )
}

function DropdownLink({
  href,
  label,
  icon,
  onClick,
}: {
  href: string
  label: string
  icon: React.ReactNode
  onClick: () => void
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm text-white/75 transition hover:bg-sky-100/[0.08] hover:text-sky-100"
    >
      {icon}
      {label}
    </Link>
  )
}
      
