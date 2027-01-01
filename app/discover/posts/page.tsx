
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
    <main className="min-h-screen bg-[#DFE6E9] px-3 pb-24 pt-4 text-[#34496f] sm:px-5">
      <div className="mx-auto max-w-2xl">
        <header className="mb-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <Link
              href="/discover"
              className="mb-2 inline-flex items-center gap-1.5 text-xs text-[#97A7D3]/75 transition hover:text-[#97A7D3]"
            >
              <Compass size={13} />
              Discover
            </Link>

            <h1 className="font-[Cambria,Georgia,serif] text-xl font-bold tracking-tight">
              Posts
            </h1>

            <p className="mt-1 text-xs text-[#64718a]">
              Postingan, foto, video, thread, dan percakapan komunitas Ellaria.
            </p>
          </div>

          <Link
            href="/discover/posts/create"
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[#97A7D3] px-3 text-xs font-semibold text-[#DFE6E9] transition hover:bg-[#97A7D3]"
          >
            <Plus size={16} />
            Buat
          </Link>
        </header>

        <section className="mb-4 rounded-xl border border-[#97A7D3]/10 bg-[#FFFFFF]/80 p-1.5 backdrop-blur-md">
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
                      ? 'border border-[#97A7D3]/20 bg-[#97A7D3]/15 text-[#97A7D3]'
                      : 'text-[#64718a] hover:bg-[#E7ECF5] hover:text-[#53668e]'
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
                className="rounded-xl border border-[#97A7D3]/10 bg-[#FFFFFF] p-4"
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-[#E7ECF5]" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-28 rounded bg-[#E7ECF5]" />
                    <div className="h-2.5 w-20 rounded bg-[#F7F9FC]" />
                  </div>
                </div>
                <div className="mt-5 h-3 w-full rounded bg-[#E7ECF5]" />
                <div className="mt-2 h-3 w-3/4 rounded bg-[#E7ECF5]" />
                <div className="mt-5 h-28 rounded-xl bg-[#F7F9FC]" />
              </div>
            ))}
          </div>
        ) : posts.length === 0 ? (
          <div className="rounded-xl border border-[#97A7D3]/10 bg-[#FFFFFF]/80 px-5 py-16 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-xl border border-[#97A7D3]/10 bg-[#97A7D3]/[0.07]">
              <ImageIcon size={25} className="text-[#97A7D3]/70" />
            </div>

            <h2 className="font-semibold">Belum ada postingan</h2>

            <p className="mx-auto mt-2 max-w-xs text-xs leading-5 text-[#64718a]">
              Belum ada aktivitas di bagian ini. Kamu bisa memulai
              percakapan pertama di komunitas Ellaria.
            </p>

            <Link
              href="/discover/posts/create"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#97A7D3] px-4 py-2.5 text-xs font-semibold text-[#DFE6E9] transition hover:bg-[#97A7D3]"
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
                  className="overflow-hidden rounded-xl border border-[#97A7D3]/10 bg-[#FFFFFF]/95 shadow-[0_8px_25px_rgba(0,0,0,0.12)]"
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
                          className="h-10 w-10 rounded-full border border-[#97A7D3]/30 object-cover"
                        />
                      ) : (
                        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#97A7D3]/10 bg-[#97A7D3]/[0.09] font-semibold text-[#97A7D3]">
                          {(post.user.displayName || post.user.username)
                            .charAt(0)
                            .toUpperCase()}
                        </div>
                      )}
                    </Link>

                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/profile/${post.user.username}`}
                        className="block truncate text-sm font-semibold transition hover:text-[#97A7D3]"
                      >
                        {post.user.displayName || post.user.username}
                      </Link>

                      <p className="mt-0.5 truncate text-[11px] text-[#748198]">
                        @{post.user.username}
                        {formatDate(post.createdAt) && (
                          <> · {formatDate(post.createdAt)}</>
                        )}
                      </p>
                    </div>
                  </div>

                  {isGiveaway && (
                    <div className="mx-4 mb-4 flex items-center justify-between gap-3 rounded-xl border border-[#97A7D3]/15 bg-[#97A7D3]/[0.055] p-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#97A7D3]/[0.1] text-[#97A7D3]">
                          <Gift size={18} />
                        </div>

                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#97A7D3]">
                            Sharing Giveaway
                          </p>
                          <p className="mt-0.5 text-[10px] text-[#64718a]">
                            Item dibagikan melalui sistem klaim Ellaria.
                          </p>
                        </div>
                      </div>

                      <Link
                        href="/discover/sharing"
                        className="shrink-0 rounded-lg border border-[#97A7D3]/15 bg-[#97A7D3]/[0.08] px-2.5 py-2 text-[10px] font-semibold text-[#97A7D3] transition hover:bg-[#97A7D3]/[0.14]"
                      >
                        Lihat
                      </Link>
                    </div>
                  )}

                  {post.content && (
                    <p className="whitespace-pre-wrap break-words px-4 pb-4 text-sm leading-7 text-[#34496f]/85">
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
                          className={`w-full bg-[#E7ECF5] object-contain ${
                            post.mediaUrls.length === 1
                              ? 'max-h-[520px]'
                              : 'aspect-square max-h-64'
                          }`}
                        />
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-[#97A7D3]/25 px-4 py-3.5">
                    <button
                      type="button"
                      disabled={busyId === post.id}
                      onClick={() => toggleLike(post.id, post.isLiked)}
                      aria-label={post.isLiked ? 'Batalkan suka' : 'Sukai postingan'}
                      className={`flex items-center gap-2 text-xs transition disabled:opacity-40 ${
                        post.isLiked
                          ? 'text-sky-300'
                          : 'text-[#64718a] hover:text-sky-200'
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
                      className="flex items-center gap-2 text-xs text-[#64718a] transition hover:text-[#97A7D3]"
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
                          ? 'text-[#97A7D3]'
                          : 'text-[#64718a] hover:text-[#97A7D3]'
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
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#97A7D3]/15 bg-[#FFFFFF]/80 px-6 py-3 text-xs font-semibold text-[#53668e] transition hover:border-[#97A7D3]/30 hover:bg-[#FFFFFF] disabled:opacity-50"
              >
                {loadingMore ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <ChevronDown size={15} />
                )}
                {loadingMore ? 'Memuat postingan...' : 'Muat postingan lainnya'}
              </button>
            ) : (
              <p className="text-[11px] text-[#8793A7]">
                Kamu sudah melihat semua postingan.
              </p>
            )}

            <button
              type="button"
              onClick={() => loadPosts(false)}
              disabled={loadingMore}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-[11px] text-[#748198] transition hover:text-[#97A7D3] disabled:opacity-40"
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
    
