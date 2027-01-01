'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight, BookOpen, Compass, Gift, Search, TrendingUp, Users,
  Clock3, PenSquare, Heart, MessageCircle, RefreshCw, Sparkles,
  Palette, Loader2,
} from 'lucide-react'

type Post = {
  id: string
  content: string | null
  mediaUrls: string[]
  createdAt: string
  user: {
    username: string
    displayName: string | null
    avatar: string | null
  }
  _count: { likes: number; comments: number }
}

const discoverItems = [
  { title: 'Community Feed', description: 'Bagikan postingan, foto, video, thread, dan diskusi.', href: '/discover/posts', icon: Compass, label: 'Buka Feed' },
  { title: 'Stories', description: 'Lihat cerita singkat dari pengguna Ellaria.', href: '/discover/stories', icon: Sparkles, label: 'Lihat Stories' },
  { title: 'Comics', description: 'Jelajahi manga, manhwa, dan berbagai series.', href: '/search?type=series', icon: BookOpen, label: 'Cari komik' },
  { title: 'Trending', description: 'Temukan series dan topik yang sedang ramai.', href: '/trending', icon: TrendingUp, label: 'Lihat tren' },
  { title: 'New Updates', description: 'Cek chapter terbaru dari berbagai series.', href: '/new-update', icon: Clock3, label: 'Update terbaru' },
  { title: 'Creators & People', description: 'Temukan kreator dan kenali pengguna Ellaria.', href: '/search?type=user', icon: Users, label: 'Cari pengguna' },
  { title: 'Sharing Community', description: 'Temukan giveaway dan kesempatan berbagi.', href: '/discover/sharing', icon: Gift, label: 'Jelajahi Sharing' },
  { title: 'Daftar jadi Kreator', description: 'Ajukan role Creator untuk menerbitkan karya di Ellaria.', href: '/team/apply', icon: Palette, label: 'Ajukan sekarang' },
]

export default function DiscoverPage() {
  const [posts, setPosts] = useState<Post[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const requestIdRef = useRef(0)

  const loadHighlights = useCallback(async () => {
    const requestId = ++requestIdRef.current
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/posts?feed=popular&limit=3&skip=0', { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok || !data.success) throw new Error(data.message || 'Gagal memuat postingan.')
      if (requestId !== requestIdRef.current) return
      setPosts(Array.isArray(data.posts) ? data.posts : [])
    } catch (cause) {
      if (requestId === requestIdRef.current) setError(cause instanceof Error ? cause.message : 'Gagal memuat Discover.')
    } finally {
      if (requestId === requestIdRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadHighlights()
    return () => { requestIdRef.current += 1 }
  }, [loadHighlights])

  return (
    <main className="ellaria-discover-page min-h-screen bg-[#DFE6E9] text-[#26364B]">
      <div className="mx-auto w-full max-w-5xl space-y-5 px-3 pb-28 pt-4 sm:px-5 sm:pt-6">
        <header className="rounded-2xl border border-[#97A7D3]/45 bg-gradient-to-br from-white via-[#F7F9FC] to-[#E7ECF5] p-4 shadow-[0_8px_28px_rgba(73,91,126,0.09)] sm:p-5">
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#7185B8]">Explore Ellaria</p>
          <h1 className="font-ellaria-title mt-1.5 text-2xl tracking-tight text-[#26364B] sm:text-3xl">Discover</h1>
          <p className="mt-1.5 max-w-lg text-xs leading-5 text-[#65738A]">Temukan komik, kreator, cerita, dan komunitas dalam satu tempat.</p>
        </header>

        <section aria-label="Jelajahi Ellaria" className="grid grid-cols-2 gap-2.5 sm:gap-3">
          <form action="/search" method="GET" className="group flex min-h-[142px] flex-col justify-between rounded-2xl border border-[#97A7D3]/50 bg-white p-3 shadow-[0_5px_18px_rgba(73,91,126,0.07)] transition hover:border-[#7185B8] sm:min-h-[156px] sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#97A7D3]/20 text-[#5E73AA]"><Search size={19} /></span>
              <ArrowRight size={16} className="text-[#8A99B8] transition group-focus-within:translate-x-1" />
            </div>
            <div>
              <label htmlFor="discover-search" className="block text-sm font-bold text-[#2D3D56]">Search</label>
              <p className="mb-2 mt-1 text-[11px] leading-4 text-[#748198]">Cari komik, kreator, genre, atau pengguna.</p>
              <input id="discover-search" type="search" name="q" placeholder="Mulai mencari..." className="h-9 min-w-0 w-full appearance-none rounded-none border-0 border-b border-[#D8DFEC] bg-transparent px-0 text-xs text-[#26364B] shadow-none outline-none ring-0 placeholder:text-[#98A3B5] focus:border-[#7185B8] focus:outline-none focus:ring-0" />
            </div>
          </form>

          {discoverItems.map(item => {
            const Icon = item.icon
            const isCreator = item.title === 'Daftar jadi Kreator'
            return (
              <Link key={item.title} href={item.href} className={`group flex min-h-[142px] flex-col justify-between rounded-2xl border p-3 shadow-[0_5px_18px_rgba(73,91,126,0.07)] transition hover:-translate-y-0.5 hover:shadow-[0_9px_24px_rgba(73,91,126,0.12)] sm:min-h-[156px] sm:p-4 ${isCreator ? 'border-[#7185B8]/60 bg-gradient-to-br from-[#E9EDF8] to-white hover:border-[#7185B8]' : 'border-[#97A7D3]/40 bg-white hover:border-[#7185B8]'}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${isCreator ? 'bg-[#7185B8]/15 text-[#536A9F]' : 'bg-[#97A7D3]/20 text-[#5E73AA]'}`}><Icon size={19} /></span>
                  <ArrowRight size={16} className="text-[#8A99B8] transition group-hover:translate-x-1 group-hover:text-[#536A9F]" />
                </div>
                <div>
                  <h2 className="text-sm font-bold leading-5 text-[#2D3D56]">{item.title}</h2>
                  <p className="mt-1 text-[11px] leading-4 text-[#748198]">{item.description}</p>
                  <span className="mt-2 inline-flex items-center gap-1 text-[10px] font-bold text-[#647BAF]">{item.label}<ArrowRight size={11} /></span>
                </div>
              </Link>
            )
          })}
        </section>

        <section className="space-y-2.5">
          <div className="flex items-end justify-between gap-3">
            <div><h2 className="font-ellaria-title text-lg text-[#2D3D56]">Popular in Community</h2><p className="mt-1 text-xs text-[#748198]">Postingan yang sedang mendapat perhatian.</p></div>
            <Link href="/discover/posts" className="shrink-0 text-xs font-bold text-[#647BAF]">Lihat feed</Link>
          </div>
          {error && <div className="flex items-center justify-between gap-3 rounded-xl border border-[#97A7D3]/40 bg-white p-3 text-xs text-[#53627A]"><span>{error}</span><button onClick={() => void loadHighlights()} className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#647BAF]"><RefreshCw size={13} /> Coba lagi</button></div>}
          {loading ? <div className="flex h-28 items-center justify-center gap-2 rounded-2xl border border-[#97A7D3]/30 bg-white text-xs text-[#748198]"><Loader2 size={16} className="animate-spin" /> Memuat postingan...</div> : posts.length ? (
            <div className="grid gap-2.5 sm:grid-cols-3">
              {posts.map(post => (
                <Link key={post.id} href={`/discover/posts/${encodeURIComponent(post.id)}`} className="rounded-xl border border-[#97A7D3]/35 bg-white p-3 transition hover:border-[#7185B8] hover:shadow-[0_6px_20px_rgba(73,91,126,0.08)]">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#E7ECF5] text-xs font-semibold text-[#5E73AA]">{post.user.avatar ? <img src={post.user.avatar} alt="" className="h-full w-full object-cover" /> : (post.user.displayName || post.user.username).slice(0, 1).toUpperCase()}</span>
                    <span className="min-w-0 truncate text-xs font-semibold text-[#3B4B65]">{post.user.displayName || post.user.username}</span>
                  </div>
                  <p className="mt-3 line-clamp-3 min-h-[54px] text-sm leading-5 text-[#58677D]">{post.content || (post.mediaUrls.length ? 'Membagikan gambar' : 'Postingan komunitas')}</p>
                  <div className="mt-3 flex items-center gap-4 text-[11px] text-[#8793A7]"><span className="inline-flex items-center gap-1"><Heart size={13} /> {post._count.likes}</span><span className="inline-flex items-center gap-1"><MessageCircle size={13} /> {post._count.comments}</span></div>
                </Link>
              ))}
            </div>
          ) : <div className="rounded-2xl border border-[#97A7D3]/30 bg-white p-5 text-center text-xs text-[#748198]">Belum ada postingan populer.</div>}
        </section>
      </div>
      <style jsx global>{`
        html:has(.ellaria-discover-page),
        body:has(.ellaria-discover-page) {
          background: #DFE6E9 !important;
          color-scheme: light;
        }
        body:has(.ellaria-discover-page) { color: #26364B !important; }
        main.ellaria-discover-page {
          background:
            radial-gradient(ellipse at 12% 0%, rgba(151,167,211,.28), transparent 34rem),
            radial-gradient(ellipse at 88% 30%, rgba(255,255,255,.72), transparent 30rem),
            linear-gradient(180deg, #DFE6E9 0%, #E9EEF2 55%, #DFE6E9 100%) !important;
          color: #26364B !important;
        }
        main.ellaria-discover-page input[type="search"] {
          appearance: none;
          -webkit-appearance: none;
          border-radius: 0;
          background: transparent !important;
          box-shadow: none !important;
          outline: none;
        }
        main.ellaria-discover-page input[type="search"]::-webkit-search-decoration,
        main.ellaria-discover-page input[type="search"]::-webkit-search-cancel-button,
        main.ellaria-discover-page input[type="search"]::-webkit-search-results-button,
        main.ellaria-discover-page input[type="search"]::-webkit-search-results-decoration {
          display: none;
        }
      `}</style>
    </main>
  )
}
