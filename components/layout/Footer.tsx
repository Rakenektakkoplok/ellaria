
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
      <div className="mx-auto max-w-7xl rounded-2xl border border-[#97A7D3]/55 bg-[linear-gradient(145deg,rgba(248,250,252,.96),rgba(223,230,233,.96))] px-4 py-4 text-[#34496f] shadow-[0_8px_28px_rgba(38,54,83,.10)] backdrop-blur-2xl">
        <div className="mb-4 text-center">
          <p className="text-base font-bold tracking-[0.18em] text-[#263653]">ELLARIA</p>
          <p className="mt-0.5 text-[10px] tracking-[0.12em] text-[#607092]">エラリア</p>
          <p className="mt-1 text-[10px] text-[#607092]">A place for stories, creators, and community.</p>
        </div>

        <a
          href={TIKTOK_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 rounded-xl border border-[#97A7D3]/45 bg-white/65 p-3 transition hover:bg-white/90"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#97A7D3]/45 bg-[#DFE6E9] text-[#34496f]">
            <Music2 size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-[#263653]">Ikuti Ellaria di TikTok</span>
            <span className="mt-0.5 block text-[10px] text-[#607092]">Update, pengumuman, dan event terbaru.</span>
            <span className="mt-1 block text-[10px] text-[#526895]">@itsravynnn</span>
          </span>
          <span className="rounded-lg border border-[#97A7D3]/55 bg-[#97A7D3]/25 px-3 py-2 text-[10px] font-semibold text-[#263653]">
            Follow
          </span>
        </a>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-[#97A7D3]/40 pt-3 text-[10px] text-[#52658b]">
          <span>© {new Date().getFullYear()} Ellaria</span>
          <Link href="/about" className="transition hover:text-[#17243a] font-medium">Tentang Ellaria</Link>
          <Link href="/panduan" className="transition hover:text-white">Panduan & Bantuan</Link>
          <Link href="/report" className="transition hover:text-white">Pusat Pelaporan</Link>
          <Link href="/copyright" className="transition hover:text-white">Hak Cipta</Link>
          <Link href="/contact" className="transition hover:text-white">Kontak</Link>
        </div>
      </div>
    </footer>
  )
}
    
