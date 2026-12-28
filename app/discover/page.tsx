'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight, BookOpen, Compass, Gift, Image as ImageIcon,
  Search, Sparkles, TrendingUp, Users, Clock3, PenSquare,
  Heart, MessageCircle, RefreshCw, Plus, Loader2,
} from 'lucide-react'

type Story = {
  id: string
  caption: string | null
  mediaUrl: string
  user: {
    id: string
    username: string
    displayName: string | null
    avatar: string | null
  }
  hasViewed: boolean
}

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

const exploreItems = [
  { title: 'Comics', description: 'Jelajahi manga, manhwa, dan berbagai series.', href: '/search?type=series', icon: BookOpen },
  { title: 'People', description: 'Temukan creator dan pengguna Ellaria.', href: '/search?type=user', icon: Users },
  { title: 'Trending', description: 'Lihat komik dan komunitas yang sedang ramai.', href: '/trending', icon: TrendingUp },
  { title: 'New Updates', description: 'Ikuti chapter terbaru dari series favorit.', href: '/new-update', icon: Clock3 },
]

export default function DiscoverPage() {
  const [stories, setStories] = useState<Story[]>([])
  const [posts, setPosts] = useState<Post[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const requestIdRef = useRef(0)

  const loadHighlights = useCallback(async () => {
    const requestId = ++requestIdRef.current
    setLoading(true)
    setError('')
    try {
      const [storyResponse, postResponse] = await Promise.all([
        fetch('/api/stories?limit=12', { cache: 'no-store' }),
        fetch('/api/posts?feed=popular&limit=3&skip=0', { cache: 'no-store' }),
      ])
      const [storyData, postData] = await Promise.all([
        storyResponse.json(),
        postResponse.json(),
      ])
      if (!storyResponse.ok || !storyData.success) {
        throw new Error(storyData.message || 'Gagal memuat Story.')
      }
      if (!postResponse.ok || !postData.success) {
        throw new Error(postData.message || 'Gagal memuat postingan.')
      }
      if (requestId !== requestIdRef.current) return
      setStories(Array.isArray(storyData.stories) ? storyData.stories : [])
      setPosts(Array.isArray(postData.posts) ? postData.posts : [])
    } catch (cause) {
      if (requestId === requestIdRef.current) setError(cause instanceof Error ? cause.message : 'Gagal memuat Discover.')
    } finally {
      if (requestId === requestIdRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadHighlights()
  }, [loadHighlights])

  return (
    <main className="min-h-screen bg-[#241d27] text-[#F5F7FB]">
      <div className="mx-auto w-full max-w-5xl space-y-4 px-3 pb-28 pt-4 sm:px-5 sm:pt-6">
        <section className="relative overflow-hidden rounded-2xl border border-[#e7a9c6]/15 bg-gradient-to-br from-[#4b3947]/80 via-[#382c39]/85 to-[#302331]/90 p-4 shadow-md shadow-black/10 sm:p-5">
          <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-[#e7a9c6]/10 blur-3xl" />
          <div className="relative">
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#e7a9c6]">Explore Ellaria</p>
            <h1 className="font-ellaria-title mt-2 text-2xl tracking-tight sm:text-3xl">Discover</h1>
            <p className="mt-1.5 max-w-lg text-xs leading-5 text-[#c9aebb]">Temukan cerita baru, kenali creator, dan ikut meramaikan komunitas Ellaria.</p>
            <form action="/search" method="GET" className="relative mt-3 max-w-2xl">
              <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#bda9ba]" />
              <input type="search" name="q" placeholder="Cari komik, creator, atau pengguna..." className="h-10 w-full rounded-xl border border-white/10 bg-[#211923]/70 pl-11 pr-4 text-sm text-white outline-none transition placeholder:text-[#a995a5] focus:border-[#e7a9c6]/60" />
            </form>
          </div>
        </section>

        <section className="overflow-hidden rounded-xl border border-[#e7a9c6]/15 bg-[rgba(56,44,57,0.55)] p-3 sm:p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-ellaria-title text-lg">Stories</h2>
              <p className="mt-1 text-xs text-[#c9aebb]">Cerita komunitas yang tayang selama 24 jam.</p>
            </div>
            <Link href="/discover/stories" className="inline-flex items-center gap-1 text-xs font-semibold text-[#e7a9c6]">Semua <ArrowRight size={14} /></Link>
          </div>
          {loading ? (
            <div className="flex items-center gap-2 py-5 text-xs text-[#c9aebb]"><Loader2 size={16} className="animate-spin" /> Memuat Stories...</div>
          ) : stories.length ? (
            <div className="flex gap-3 overflow-x-auto pb-1">
              <Link href="/discover/stories/create" className="flex w-[72px] shrink-0 flex-col items-center gap-2">
                <span className="flex h-[58px] w-[58px] items-center justify-center rounded-full border border-dashed border-[#e7a9c6]/50 bg-[#241d27] text-[#e7a9c6]"><Plus size={24} /></span>
                <span className="w-full truncate text-center text-[11px] text-[#e3d5df]">Story kamu</span>
              </Link>
              {stories.map(story => (
                <Link key={story.id} href={`/discover/stories?story=${encodeURIComponent(story.id)}`} className="flex w-[72px] shrink-0 flex-col items-center gap-2">
                  <span className={`flex h-[58px] w-[58px] items-center justify-center rounded-full p-[3px] ${story.hasViewed ? 'bg-white/20' : 'bg-gradient-to-br from-[#f3c1d7] via-[#d98eae] to-[#8d5d77]'}`}>
                    <span className="h-full w-full overflow-hidden rounded-full border-2 border-[#382c39] bg-[#241d27]">
                      {story.user.avatar ? <img src={story.user.avatar} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center text-lg font-semibold text-[#e7a9c6]">{(story.user.displayName || story.user.username).slice(0, 1).toUpperCase()}</span>}
                    </span>
                  </span>
                  <span className="w-full truncate text-center text-[11px] text-[#e3d5df]">{story.user.displayName || story.user.username}</span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-[#241d27]/60 p-3">
              <p className="text-xs text-[#c9aebb]">Belum ada Story baru. Jadilah yang pertama berbagi.</p>
              <Link href="/discover/stories/create" className="shrink-0 rounded-lg bg-[#e7a9c6] px-3 py-2 text-xs font-semibold text-[#241d27]">Buat Story</Link>
            </div>
          )}
        </section>

        <section className="grid gap-2.5 sm:grid-cols-2">
          <Link href="/discover/posts" className="group rounded-xl border border-[#e7a9c6]/15 bg-[rgba(55,78,104,0.42)] p-3 transition hover:border-[#e7a9c6]/35 hover:bg-[#4b3947]/80 sm:p-4">
            <div className="flex items-center justify-between">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#e7a9c6]/10 text-[#e7a9c6]"><Compass size={20} /></span>
              <ArrowRight size={17} className="text-[#a995a5] transition group-hover:translate-x-1 group-hover:text-[#e7a9c6]" />
            </div>
            <h2 className="mt-3 text-sm font-semibold">Community Feed</h2>
            <p className="mt-1 text-[11px] leading-4 text-[#c9aebb]">Posts, ilustrasi, diskusi, dan aktivitas pengguna Ellaria.</p>
            <span className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-[#e7a9c6]"><PenSquare size={14} /> Buka Feed</span>
          </Link>
          <Link href="/discover/sharing" className="group rounded-xl border border-[#e7a9c6]/15 bg-[rgba(55,78,104,0.42)] p-3 transition hover:border-[#e7a9c6]/35 hover:bg-[#4b3947]/80 sm:p-4">
            <div className="flex items-center justify-between">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#e7a9c6]/10 text-[#e7a9c6]"><Gift size={20} /></span>
              <ArrowRight size={17} className="text-[#a995a5] transition group-hover:translate-x-1 group-hover:text-[#e7a9c6]" />
            </div>
            <h2 className="mt-3 text-sm font-semibold">Sharing Community</h2>
            <p className="mt-1 text-[11px] leading-4 text-[#c9aebb]">Temukan giveaway dan kesempatan berbagi dari komunitas.</p>
            <span className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-[#e7a9c6]"><Gift size={14} /> Jelajahi Sharing</span>
          </Link>
        </section>

        <section className="space-y-2.5">
          <div className="flex items-end justify-between gap-3">
            <div><h2 className="font-ellaria-title text-lg">Popular in Community</h2><p className="mt-1 text-xs text-[#c9aebb]">Postingan yang sedang mendapat perhatian.</p></div>
            <Link href="/discover/posts" className="shrink-0 text-xs font-semibold text-[#e7a9c6]">Lihat feed</Link>
          </div>
          {error && <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-300/15 bg-rose-300/5 p-3 text-xs text-rose-100"><span>{error}</span><button onClick={() => void loadHighlights()} className="inline-flex shrink-0 items-center gap-1 text-[#e7a9c6]"><RefreshCw size={13} /> Coba lagi</button></div>}
          {loading ? <div className="h-28 animate-pulse rounded-2xl border border-white/10 bg-white/[0.04]" /> : posts.length ? (
            <div className="grid gap-2.5 sm:grid-cols-3">
              {posts.map(post => (
                <Link key={post.id} href={`/discover/posts/${encodeURIComponent(post.id)}`} className="rounded-xl border border-[#e7a9c6]/12 bg-[rgba(55,78,104,0.42)] p-3 transition hover:border-[#e7a9c6]/30 hover:bg-[#4b3947]/80">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#e7a9c6]/10 text-xs font-semibold text-[#e7a9c6]">{post.user.avatar ? <img src={post.user.avatar} alt="" className="h-full w-full object-cover" /> : (post.user.displayName || post.user.username).slice(0, 1).toUpperCase()}</span>
                    <span className="min-w-0 truncate text-xs font-medium text-[#f3dce8]">{post.user.displayName || post.user.username}</span>
                  </div>
                  <p className="mt-3 line-clamp-3 min-h-[54px] text-sm leading-5 text-[#d9ccd6]">{post.content || (post.mediaUrls.length ? 'Membagikan gambar' : 'Postingan komunitas')}</p>
                  <div className="mt-3 flex items-center gap-4 text-[11px] text-[#bda9ba]"><span className="inline-flex items-center gap-1"><Heart size={13} /> {post._count.likes}</span><span className="inline-flex items-center gap-1"><MessageCircle size={13} /> {post._count.comments}</span></div>
                </Link>
              ))}
            </div>
          ) : <div className="rounded-2xl border border-[#e7a9c6]/10 bg-[#382c39]/60 p-5 text-center text-xs text-[#c9aebb]">Belum ada postingan populer.</div>}
        </section>

        <section className="space-y-2.5">
          <div><h2 className="font-ellaria-title text-lg">Explore Ellaria</h2><p className="mt-1 text-xs text-[#c9aebb]">Temukan lebih banyak hal menarik.</p></div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {exploreItems.map(item => {
              const Icon = item.icon
              return <Link key={item.title} href={item.href} className="group flex items-center gap-3 rounded-xl border border-[#e7a9c6]/15 bg-[#382c39] p-4 transition hover:border-[#e7a9c6]/35 hover:bg-[#4b3947]">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e7a9c6]/10 text-[#e7a9c6]"><Icon size={20} /></div>
                <div className="min-w-0 flex-1"><h3 className="text-sm font-semibold">{item.title}</h3><p className="mt-1 text-xs leading-relaxed text-[#c9aebb]">{item.description}</p></div>
                <ArrowRight size={16} className="shrink-0 text-[#a995a5] transition group-hover:translate-x-1 group-hover:text-[#e7a9c6]" />
              </Link>
            })}
          </div>
        </section>
      </div>
    </main>
  )
}
