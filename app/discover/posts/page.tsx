
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  Heart,
  MessageCircle,
  Bookmark,
  RefreshCw,
  Plus,
  Image as ImageIcon,
  Compass,
  Users,
  TrendingUp,
  Gift,
  Loader2,
  ChevronDown,
} from 'lucide-react'
import ShareButton from './share-button'

type Post = {
  id: string
  content: string | null
  mediaUrls: string[]
  type: string
  createdAt: string
  isLiked: boolean
  isBookmarked: boolean
  user: {
    id: string
    username: string
    displayName: string | null
    avatar: string | null
  }
  _count: {
    likes: number
    comments: number
  }
  sharingGiveaway?: {
    id: string
    status: string
  } | null
}

const PAGE_SIZE = 20

const tabs = [
  { id: 'for-you', label: 'For You', icon: Compass },
  { id: 'following', label: 'Following', icon: Users },
  { id: 'popular', label: 'Popular', icon: TrendingUp },
]

function formatDate(value: string) {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return ''

  return date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export default function PostsPage() {
  const [feed, setFeed] = useState('for-you')
  const [posts, setPosts] = useState<Post[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')
  const feedRequestRef = useRef(0)
  const lastFocusRefreshRef = useRef(0)

  const loadPosts = useCallback(async (append = false) => {
    if (append && (loadingMore || !hasMore)) return
    const requestId = ++feedRequestRef.current

    if (append) {
      setLoadingMore(true)
    } else {
      setLoading(true)
      setLoadingMore(false)
      setError('')
      setHasMore(false)
      setPosts([])
    }

    try {
      const skip = append ? posts.length : 0
      const params = new URLSearchParams({
        feed,
        limit: String(PAGE_SIZE),
        skip: String(skip),
      })

      const response = await fetch(`/api/posts?${params}`, {
        cache: 'no-store',
      })

      const data = await response.json()
      if (requestId !== feedRequestRef.current) return

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal memuat postingan')
      }

      const incoming: Post[] = data.posts || []

      if (append) {
        setPosts((current) => {
          const existingIds = new Set(current.map((post) => post.id))
          const uniqueIncoming = incoming.filter(
            (post) => !existingIds.has(post.id)
          )
          return [...current, ...uniqueIncoming]
        })
      } else {
        setPosts(incoming)
      }

      setHasMore(Boolean(data.hasMore))
    } catch (err) {
      if (requestId === feedRequestRef.current) {
        setError(
          err instanceof Error ? err.message : 'Terjadi kesalahan'
        )
      }
    } finally {
      if (requestId === feedRequestRef.current) {
        setLoading(false)
        setLoadingMore(false)
      }
    }
  }, [feed, posts.length, loadingMore, hasMore])

  useEffect(() => {
    void loadPosts(false)
  }, [feed])

  useEffect(() => {
    const refreshWhenActive = () => {
      if (document.visibilityState !== 'visible') return
      const now = Date.now()
      if (now - lastFocusRefreshRef.current < 15000) return
      lastFocusRefreshRef.current = now
      void loadPosts(false)
    }

    window.addEventListener('focus', refreshWhenActive)
    document.addEventListener('visibilitychange', refreshWhenActive)
    return () => {
      window.removeEventListener('focus', refreshWhenActive)
      document.removeEventListener('visibilitychange', refreshWhenActive)
    }
  }, [loadPosts])

  async function toggleLike(postId: string, liked: boolean) {
    if (busyId) return

    setBusyId(postId)

    try {
      const response = await fetch(`/api/posts/${postId}/like`, {
        method: liked ? 'DELETE' : 'POST',
      })

      const data = await response.json().catch(() => null)

      if (!response.ok || data?.success === false) {
        throw new Error(data?.message || 'Gagal memperbarui suka')
      }

      setPosts((current) =>
        current.map((post) =>
          post.id === postId
            ? {
                ...post,
                isLiked: !liked,
                _count: {
                  ...post._count,
                  likes: Math.max(
                    0,
                    post._count.likes + (liked ? -1 : 1)
                  ),
                },
              }
            : post
        )
      )
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Terjadi kesalahan'
      )
    } finally {
      setBusyId('')
    }
  }

  async function toggleBookmark(postId: string, bookmarked: boolean) {
    if (busyId) return

    setBusyId(postId)

    try {
      const response = await fetch(
        `/api/posts/${postId}/bookmark`,
        { method: bookmarked ? 'DELETE' : 'POST' }
      )

      const data = await response.json().catch(() => null)

      if (!response.ok || data?.success === false) {
        throw new Error(data?.message || 'Gagal memperbarui bookmark')
      }

      setPosts((current) =>
        current.map((post) =>
          post.id === postId
            ? { ...post, isBookmarked: !bookmarked }
            : post
        )
      )
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Terjadi kesalahan'
      )
    } finally {
      setBusyId('')
    }
  }

  return (
    <main className="min-h-screen bg-[#192838] px-3 pb-28 pt-24 text-[#F5F7FB] sm:px-6">
      <div className="mx-auto max-w-2xl">
        <header className="mb-6 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <Link
              href="/discover"
              className="mb-2 inline-flex items-center gap-1.5 text-xs text-[#A8C9EE]/75 transition hover:text-[#A8C9EE]"
            >
              <Compass size={13} />
              Discover
            </Link>

            <h1 className="text-2xl font-bold tracking-tight">
              Posts
            </h1>

            <p className="mt-1 text-xs text-white/50">
              Cerita dan aktivitas komunitas Ellaria.
            </p>
          </div>

          <Link
            href="/discover/posts/create"
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[#A8C9EE] px-3 text-xs font-semibold text-[#192838] transition hover:bg-[#C0D8F3]"
          >
            <Plus size={16} />
            Buat
          </Link>
        </header>

        <section className="mb-5 rounded-2xl border border-[#A8C9EE]/10 bg-[#22364B]/80 p-1.5 backdrop-blur-xl">
          <nav className="grid grid-cols-3 gap-1">
            {tabs.map((tab) => {
              const Icon = tab.icon
              const active = feed === tab.id

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFeed(tab.id)}
                  aria-pressed={active}
                  className={`flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-semibold transition ${
                    active
                      ? 'border border-[#A8C9EE]/20 bg-[#A8C9EE]/15 text-[#A8C9EE]'
                      : 'text-white/50 hover:bg-white/[0.045] hover:text-white/80'
                  }`}
                >
                  <Icon size={14} />
                  {tab.label}
                </button>
              )
            })}
          </nav>
        </section>

        {error && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-300/15 bg-red-300/[0.07] p-3 text-xs text-red-200">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => loadPosts(false)}
              className="shrink-0 underline underline-offset-2"
            >
              Coba lagi
            </button>
          </div>
        )}

        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="rounded-2xl border border-[#A8C9EE]/10 bg-[#22364B] p-4"
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-white/[0.07]" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-28 rounded bg-white/[0.07]" />
                    <div className="h-2.5 w-20 rounded bg-white/[0.05]" />
                  </div>
                </div>
                <div className="mt-5 h-3 w-full rounded bg-white/[0.06]" />
                <div className="mt-2 h-3 w-3/4 rounded bg-white/[0.06]" />
                <div className="mt-5 h-28 rounded-xl bg-white/[0.04]" />
              </div>
            ))}
          </div>
        ) : posts.length === 0 ? (
          <div className="rounded-2xl border border-[#A8C9EE]/10 bg-[#22364B]/80 px-5 py-16 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#A8C9EE]/10 bg-[#A8C9EE]/[0.07]">
              <ImageIcon size={25} className="text-[#A8C9EE]/70" />
            </div>

            <h2 className="font-semibold">Belum ada postingan</h2>

            <p className="mx-auto mt-2 max-w-xs text-xs leading-5 text-white/50">
              Belum ada aktivitas di bagian ini. Kamu bisa memulai
              percakapan pertama di komunitas Ellaria.
            </p>

            <Link
              href="/discover/posts/create"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#A8C9EE] px-4 py-2.5 text-xs font-semibold text-[#192838] transition hover:bg-[#C0D8F3]"
            >
              <Plus size={15} />
              Buat postingan
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {posts.map((post) => {
              const isGiveaway = post.type === 'SHOP_SHARE'

              return (
                <article
                  key={post.id}
                  className="overflow-hidden rounded-2xl border border-[#A8C9EE]/10 bg-[#22364B]/95 shadow-[0_8px_25px_rgba(0,0,0,0.12)]"
                >
                  <div className="flex items-center gap-3 p-4">
                    <Link
                      href={`/profile/${post.user.username}`}
                      className="shrink-0"
                      aria-label={`Profil ${post.user.username}`}
                    >
                      {post.user.avatar ? (
                        <img
                          src={post.user.avatar}
                          alt=""
                          loading="lazy"
                          className="h-10 w-10 rounded-full border border-white/10 object-cover"
                        />
                      ) : (
                        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#A8C9EE]/10 bg-[#A8C9EE]/[0.09] font-semibold text-[#A8C9EE]">
                          {(post.user.displayName || post.user.username)
                            .charAt(0)
                            .toUpperCase()}
                        </div>
                      )}
                    </Link>

                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/profile/${post.user.username}`}
                        className="block truncate text-sm font-semibold transition hover:text-[#A8C9EE]"
                      >
                        {post.user.displayName || post.user.username}
                      </Link>

                      <p className="mt-0.5 truncate text-[11px] text-white/45">
                        @{post.user.username}
                        {formatDate(post.createdAt) && (
                          <> · {formatDate(post.createdAt)}</>
                        )}
                      </p>
                    </div>
                  </div>

                  {isGiveaway && (
                    <div className="mx-4 mb-4 flex items-center justify-between gap-3 rounded-xl border border-[#A8C9EE]/15 bg-[#A8C9EE]/[0.055] p-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#A8C9EE]/[0.1] text-[#A8C9EE]">
                          <Gift size={18} />
                        </div>

                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#A8C9EE]">
                            Sharing Giveaway
                          </p>
                          <p className="mt-0.5 text-[10px] text-white/50">
                            Item dibagikan melalui sistem klaim Ellaria.
                          </p>
                        </div>
                      </div>

                      <Link
                        href="/discover/sharing"
                        className="shrink-0 rounded-lg border border-[#A8C9EE]/15 bg-[#A8C9EE]/[0.08] px-2.5 py-2 text-[10px] font-semibold text-[#A8C9EE] transition hover:bg-[#A8C9EE]/[0.14]"
                      >
                        Lihat
                      </Link>
                    </div>
                  )}

                  {post.content && (
                    <p className="whitespace-pre-wrap break-words px-4 pb-4 text-sm leading-7 text-white/85">
                      {post.content}
                    </p>
                  )}

                  {post.mediaUrls.length > 0 && (
                    <div
                      className={`grid gap-1 overflow-hidden ${
                        post.mediaUrls.length > 1
                          ? 'grid-cols-2'
                          : 'grid-cols-1'
                      }`}
                    >
                      {post.mediaUrls.map((url, index) => (
                        <img
                          key={`${post.id}-${index}`}
                          src={url}
                          alt={`Media postingan ${index + 1}`}
                          loading="lazy"
                          className={`w-full bg-black/20 object-contain ${
                            post.mediaUrls.length === 1
                              ? 'max-h-[520px]'
                              : 'aspect-square max-h-64'
                          }`}
                        />
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-white/[0.07] px-4 py-3.5">
                    <button
                      type="button"
                      disabled={busyId === post.id}
                      onClick={() => toggleLike(post.id, post.isLiked)}
                      aria-label={post.isLiked ? 'Batalkan suka' : 'Sukai postingan'}
                      className={`flex items-center gap-2 text-xs transition disabled:opacity-40 ${
                        post.isLiked
                          ? 'text-pink-300'
                          : 'text-white/60 hover:text-pink-200'
                      }`}
                    >
                      <Heart
                        size={18}
                        fill={post.isLiked ? 'currentColor' : 'none'}
                      />
                      {post._count.likes}
                    </button>

                    <Link
                      href={`/discover/posts/${post.id}`}
                      className="flex items-center gap-2 text-xs text-white/60 transition hover:text-[#A8C9EE]"
                    >
                      <MessageCircle size={18} />
                      {post._count.comments}
                    </Link>

                    <ShareButton
                      postId={post.id}
                      postContent={post.content}
                    />

                    <button
                      type="button"
                      disabled={busyId === post.id}
                      onClick={() =>
                        toggleBookmark(post.id, post.isBookmarked)
                      }
                      aria-label={post.isBookmarked ? 'Hapus bookmark' : 'Simpan postingan'}
                      className={`ml-auto transition disabled:opacity-40 ${
                        post.isBookmarked
                          ? 'text-[#A8C9EE]'
                          : 'text-white/60 hover:text-[#A8C9EE]'
                      }`}
                    >
                      <Bookmark
                        size={18}
                        fill={post.isBookmarked ? 'currentColor' : 'none'}
                      />
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        )}

        {!loading && posts.length > 0 && (
          <div className="mt-6 flex flex-col items-center gap-3">
            {hasMore ? (
              <button
                type="button"
                onClick={() => loadPosts(true)}
                disabled={loadingMore}
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#A8C9EE]/15 bg-[#22364B]/80 px-6 py-3 text-xs font-semibold text-[#C5DDF0] transition hover:border-[#A8C9EE]/30 hover:bg-[#2a425b] disabled:opacity-50"
              >
                {loadingMore ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <ChevronDown size={15} />
                )}
                {loadingMore ? 'Memuat postingan...' : 'Muat postingan lainnya'}
              </button>
            ) : (
              <p className="text-[11px] text-white/30">
                Kamu sudah melihat semua postingan.
              </p>
            )}

            <button
              type="button"
              onClick={() => loadPosts(false)}
              disabled={loadingMore}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-[11px] text-white/40 transition hover:text-[#A8C9EE] disabled:opacity-40"
            >
              <RefreshCw size={13} />
              Muat ulang feed
            </button>
          </div>
        )}
      </div>
    </main>
  )
}
    
