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
    <main className="min-h-screen bg-[#192838] text-[#F5F7FB]">
      <div className="mx-auto w-full max-w-5xl space-y-4 px-3 pb-28 pt-4 sm:px-5 sm:pt-6">
        <section className="relative overflow-hidden rounded-2xl border border-[#A8C9EE]/15 bg-gradient-to-br from-[#29445F]/80 via-[#22364B]/85 to-[#1B2B3D]/90 p-4 shadow-md shadow-black/10 sm:p-5">
          <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-[#A8C9EE]/10 blur-3xl" />
          <div className="relative">
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#A8C9EE]">Explore Ellaria</p>
            <h1 className="font-ellaria-title mt-2 text-2xl tracking-tight sm:text-3xl">Discover</h1>
            <p className="mt-1.5 max-w-lg text-xs leading-5 text-[#C1D0DF]">Temukan cerita baru, kenali creator, dan ikut meramaikan komunitas Ellaria.</p>
            <form action="/search" method="GET" className="relative mt-3 max-w-2xl">
              <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#91A8C1]" />
              <input type="search" name="q" placeholder="Cari komik, creator, atau pengguna..." className="h-10 w-full rounded-xl border border-white/10 bg-[#142334]/70 pl-11 pr-4 text-sm text-white outline-none transition placeholder:text-[#91A2B5] focus:border-[#A8C9EE]/60" />
            </form>
          </div>
        </section>

        <section className="overflow-hidden rounded-xl border border-[#A8C9EE]/15 bg-[rgba(55,78,104,0.55)] p-3 sm:p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-ellaria-title text-lg">Stories</h2>
              <p className="mt-1 text-xs text-[#AAB9C9]">Cerita komunitas yang tayang selama 24 jam.</p>
            </div>
            <Link href="/discover/stories" className="inline-flex items-center gap-1 text-xs font-semibold text-[#A8C9EE]">Semua <ArrowRight size={14} /></Link>
          </div>
          {loading ? (
            <div className="flex items-center gap-2 py-5 text-xs text-[#AAB9C9]"><Loader2 size={16} className="animate-spin" /> Memuat Stories...</div>
          ) : stories.length ? (
            <div className="flex gap-3 overflow-x-auto pb-1">
              <Link href="/discover/stories/create" className="flex w-[72px] shrink-0 flex-col items-center gap-2">
                <span className="flex h-[58px] w-[58px] items-center justify-center rounded-full border border-dashed border-[#A8C9EE]/50 bg-[#192838] text-[#A8C9EE]"><Plus size={24} /></span>
                <span className="w-full truncate text-center text-[11px] text-[#C7D5E3]">Story kamu</span>
              </Link>
              {stories.map(story => (
                <Link key={story.id} href={`/discover/stories?story=${encodeURIComponent(story.id)}`} className="flex w-[72px] shrink-0 flex-col items-center gap-2">
                  <span className={`flex h-[58px] w-[58px] items-center justify-center rounded-full p-[3px] ${story.hasViewed ? 'bg-white/20' : 'bg-gradient-to-br from-[#B8D8F8] via-[#7EAAD6] to-[#45698D]'}`}>
                    <span className="h-full w-full overflow-hidden rounded-full border-2 border-[#22364B] bg-[#192838]">
                      {story.user.avatar ? <img src={story.user.avatar} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center text-lg font-semibold text-[#A8C9EE]">{(story.user.displayName || story.user.username).slice(0, 1).toUpperCase()}</span>}
                    </span>
                  </span>
                  <span className="w-full truncate text-center text-[11px] text-[#C7D5E3]">{story.user.displayName || story.user.username}</span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-[#192838]/60 p-3">
              <p className="text-xs text-[#AAB9C9]">Belum ada Story baru. Jadilah yang pertama berbagi.</p>
              <Link href="/discover/stories/create" className="shrink-0 rounded-lg bg-[#A8C9EE] px-3 py-2 text-xs font-semibold text-[#192838]">Buat Story</Link>
            </div>
          )}
        </section>

        <section className="grid gap-2.5 sm:grid-cols-2">
          <Link href="/discover/posts" className="group rounded-xl border border-[#A8C9EE]/15 bg-[rgba(55,78,104,0.42)] p-3 transition hover:border-[#A8C9EE]/35 hover:bg-[#29415A]/80 sm:p-4">
            <div className="flex items-center justify-between">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#A8C9EE]/10 text-[#A8C9EE]"><Compass size={20} /></span>
              <ArrowRight size={17} className="text-[#829BB5] transition group-hover:translate-x-1 group-hover:text-[#A8C9EE]" />
            </div>
            <h2 className="mt-3 text-sm font-semibold">Community Feed</h2>
            <p className="mt-1 text-[11px] leading-4 text-[#AAB9C9]">Posts, ilustrasi, diskusi, dan aktivitas pengguna Ellaria.</p>
            <span className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-[#A8C9EE]"><PenSquare size={14} /> Buka Feed</span>
          </Link>
          <Link href="/discover/sharing" className="group rounded-xl border border-[#A8C9EE]/15 bg-[rgba(55,78,104,0.42)] p-3 transition hover:border-[#A8C9EE]/35 hover:bg-[#29415A]/80 sm:p-4">
            <div className="flex items-center justify-between">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#A8C9EE]/10 text-[#A8C9EE]"><Gift size={20} /></span>
              <ArrowRight size={17} className="text-[#829BB5] transition group-hover:translate-x-1 group-hover:text-[#A8C9EE]" />
            </div>
            <h2 className="mt-3 text-sm font-semibold">Sharing Community</h2>
            <p className="mt-1 text-[11px] leading-4 text-[#AAB9C9]">Temukan giveaway dan kesempatan berbagi dari komunitas.</p>
            <span className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-[#A8C9EE]"><Gift size={14} /> Jelajahi Sharing</span>
          </Link>
        </section>

        <section className="space-y-2.5">
          <div className="flex items-end justify-between gap-3">
            <div><h2 className="font-ellaria-title text-lg">Popular in Community</h2><p className="mt-1 text-xs text-[#AAB9C9]">Postingan yang sedang mendapat perhatian.</p></div>
            <Link href="/discover/posts" className="shrink-0 text-xs font-semibold text-[#A8C9EE]">Lihat feed</Link>
          </div>
          {error && <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-300/15 bg-rose-300/5 p-3 text-xs text-rose-100"><span>{error}</span><button onClick={() => void loadHighlights()} className="inline-flex shrink-0 items-center gap-1 text-[#A8C9EE]"><RefreshCw size={13} /> Coba lagi</button></div>}
          {loading ? <div className="h-28 animate-pulse rounded-2xl border border-white/10 bg-white/[0.04]" /> : posts.length ? (
            <div className="grid gap-2.5 sm:grid-cols-3">
              {posts.map(post => (
                <Link key={post.id} href={`/discover/posts/${encodeURIComponent(post.id)}`} className="rounded-xl border border-[#A8C9EE]/12 bg-[rgba(55,78,104,0.42)] p-3 transition hover:border-[#A8C9EE]/30 hover:bg-[#29415A]/80">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#A8C9EE]/10 text-xs font-semibold text-[#A8C9EE]">{post.user.avatar ? <img src={post.user.avatar} alt="" className="h-full w-full object-cover" /> : (post.user.displayName || post.user.username).slice(0, 1).toUpperCase()}</span>
                    <span className="min-w-0 truncate text-xs font-medium text-[#DCE9F7]">{post.user.displayName || post.user.username}</span>
                  </div>
                  <p className="mt-3 line-clamp-3 min-h-[54px] text-sm leading-5 text-[#C3D0DE]">{post.content || (post.mediaUrls.length ? 'Membagikan gambar' : 'Postingan komunitas')}</p>
                  <div className="mt-3 flex items-center gap-4 text-[11px] text-[#91A8C1]"><span className="inline-flex items-center gap-1"><Heart size={13} /> {post._count.likes}</span><span className="inline-flex items-center gap-1"><MessageCircle size={13} /> {post._count.comments}</span></div>
                </Link>
              ))}
            </div>
          ) : <div className="rounded-2xl border border-[#A8C9EE]/10 bg-[#22364B]/60 p-5 text-center text-xs text-[#AAB9C9]">Belum ada postingan populer.</div>}
        </section>

        <section className="space-y-2.5">
          <div><h2 className="font-ellaria-title text-lg">Explore Ellaria</h2><p className="mt-1 text-xs text-[#AAB9C9]">Temukan lebih banyak hal menarik.</p></div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {exploreItems.map(item => {
              const Icon = item.icon
              return <Link key={item.title} href={item.href} className="group flex items-center gap-3 rounded-xl border border-[#A8C9EE]/15 bg-[#22364B] p-4 transition hover:border-[#A8C9EE]/35 hover:bg-[#29415A]">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#A8C9EE]/10 text-[#A8C9EE]"><Icon size={20} /></div>
                <div className="min-w-0 flex-1"><h3 className="text-sm font-semibold">{item.title}</h3><p className="mt-1 text-xs leading-relaxed text-[#AAB9C9]">{item.description}</p></div>
                <ArrowRight size={16} className="shrink-0 text-[#829BB5] transition group-hover:translate-x-1 group-hover:text-[#A8C9EE]" />
              </Link>
            })}
          </div>
        </section>
      </div>
    </main>
  )
}
