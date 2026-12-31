
'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Music2 } from 'lucide-react'

const TIKTOK_URL = 'https://www.tiktok.com/@itsravynnn'

export default function Footer() {
  const pathname = usePathname()
  const isConversationRoom =
    (pathname.startsWith('/chat/') && pathname !== '/chat/') ||
    pathname === '/community/chat'
  const isReaderRoute = pathname.startsWith('/reader/')
  const isHome = pathname === '/'

  if (isConversationRoom || isReaderRoute) return null

  return (
    <footer className={isHome ? "ellaria-home-footer px-3 pb-[calc(92px+env(safe-area-inset-bottom))] pt-3 sm:px-4 md:pb-3" : "px-3 pb-[calc(92px+env(safe-area-inset-bottom))] pt-3 sm:px-4 md:pb-3"}>
      <div className="liquid-glass mx-auto max-w-7xl rounded-2xl px-4 py-4 text-white/65">
        <div className="mb-4 text-center">
          <p className="text-base font-bold tracking-[0.18em] text-white">ELLARIA</p>
          <p className="mt-0.5 text-[10px] tracking-[0.12em] text-white/50">エラリア</p>
          <p className="mt-1 text-[10px] text-white/45">A place for stories, creators, and community.</p>
        </div>

        <a
          href={TIKTOK_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.06] p-3 transition hover:bg-white/[0.1]"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-[#241d27]/70 text-slate-100">
            <Music2 size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-white">Ikuti Ellaria di TikTok</span>
            <span className="mt-0.5 block text-[10px] text-white/50">Update, pengumuman, dan event terbaru.</span>
            <span className="mt-1 block text-[10px] text-sky-200">@itsravynnn</span>
          </span>
          <span className="rounded-lg border border-sky-200/20 bg-sky-200/10 px-3 py-2 text-[10px] font-semibold text-slate-100">
            Follow
          </span>
        </a>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-white/10 pt-3 text-[10px]">
          <span>© {new Date().getFullYear()} Ellaria</span>
          <Link href="/about" className="transition hover:text-white">Tentang Ellaria</Link>
          <Link href="/panduan" className="transition hover:text-white">Panduan & Bantuan</Link>
          <Link href="/report" className="transition hover:text-white">Pusat Pelaporan</Link>
          <Link href="/copyright" className="transition hover:text-white">Hak Cipta</Link>
          <Link href="/contact" className="transition hover:text-white">Kontak</Link>
        </div>
      </div>
    </footer>
  )
}
    
