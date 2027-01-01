
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  Plus,
  Eye,
  Bookmark,
  X,
  Loader2,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Check,
  Users,
  Clock,
  Flag,
  Archive,
} from 'lucide-react'
import StoryReply from '@/components/stories/StoryReply'

type Story = {
  id: string
  mediaUrl: string
  mediaType: 'IMAGE' | 'VIDEO'
  caption: string | null
  visibility: string
  allowSave: boolean
  createdAt: string
  expiresAt: string
  hasViewed: boolean
  isSaved: boolean
  user: {
    id: string
    username: string
    displayName: string | null
    avatar: string | null
    frames?: Array<{ frame: { image?: string | null; name?: string } }>
    role?: string
    userRoles?: { role: string }[]
  }
  _count: { views: number; saves: number }
}

type StoryViewer = {
  id: string
  createdAt: string
  user: {
    id: string
    username: string
    displayName: string | null
    avatar: string | null
    frames?: Array<{ frame: { image?: string | null; name?: string } }>
  }
}

export default function StoriesPage() {
  const { data: session, status } = useSession()
  const router = useRouter()

  const [stories, setStories] = useState<Story[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMoreStories, setLoadingMoreStories] = useState(false)
  const [storiesHasMore, setStoriesHasMore] = useState(false)
  const [storiesCursor, setStoriesCursor] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [activeId, setActiveId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [showReportDialog, setShowReportDialog] = useState(false)
  const [reportReason, setReportReason] = useState('SPAM')
  const [reportDetails, setReportDetails] = useState('')
  const [notice, setNotice] = useState('')

  const [showViewers, setShowViewers] = useState(false)
  const [viewers, setViewers] = useState<StoryViewer[]>([])
  const [viewersLoading, setViewersLoading] = useState(false)
  const [viewersError, setViewersError] = useState('')
  const [viewerTotal, setViewerTotal] = useState(0)
  const [viewerHasMore, setViewerHasMore] = useState(false)
  const [viewerCursor, setViewerCursor] = useState<string | null>(null)
  const [viewersLoadingMore, setViewersLoadingMore] = useState(false)
  const viewersRequestRef = useRef(0)

  const orderedStories = useMemo(() => stories, [stories])

  const activeIndex = orderedStories.findIndex(
    story => story.id === activeId
  )

  const active = activeIndex >= 0
    ? orderedStories[activeIndex]
    : null

  const isOwner = Boolean(
    active && session?.user?.id === active.user.id
  )

  const groups = useMemo(() => {
    const map = new Map<string, Story[]>()

    for (const story of stories) {
      const list = map.get(story.user.id) || []
      list.push(story)
      map.set(story.user.id, list)
    }

    return Array.from(map.entries())
  }, [stories])

  const loadStories = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const response = await fetch('/api/stories?limit=60', {
        cache: 'no-store',
      })

      const data = await response.json()

      if (response.status === 401) {
        router.replace('/login')
        return
      }

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal memuat Story.')
      }

      setStories(data.stories || [])
      setStoriesHasMore(Boolean(data.hasMore))
      setStoriesCursor(typeof data.nextCursor === 'string' ? data.nextCursor : null)
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Terjadi kesalahan.'
      )
    } finally {
      setLoading(false)
    }
  }, [router])

  const loadMoreStories = useCallback(async () => {
    if (!storiesCursor || !storiesHasMore || loadingMoreStories) return
    setLoadingMoreStories(true)
    setError('')
    try {
      const params = new URLSearchParams({ limit: '60', cursor: storiesCursor })
      const response = await fetch('/api/stories?' + params.toString(), { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok || !data.success) throw new Error(data.message || 'Gagal memuat Story berikutnya.')
      setStories(current => {
        const known = new Set(current.map(item => item.id))
        return [...current, ...(Array.isArray(data.stories) ? data.stories.filter((item: Story) => !known.has(item.id)) : [])]
      })
      setStoriesHasMore(Boolean(data.hasMore))
      setStoriesCursor(typeof data.nextCursor === 'string' ? data.nextCursor : null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat Story berikutnya.')
    } finally {
      setLoadingMoreStories(false)
    }
  }, [storiesCursor, storiesHasMore, loadingMoreStories])

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login')
    }

    if (status === 'authenticated') {
      void loadStories()
    }
  }, [status, router, loadStories])

  const markViewed = useCallback(async (story: Story) => {
    try {
      const response = await fetch(
        `/api/stories/${encodeURIComponent(story.id)}/view`,
        { method: 'POST' }
      )

      const data = await response.json()

      if (response.ok && data.success) {
        setStories(current =>
          current.map(item =>
            item.id === story.id
              ? {
                  ...item,
                  hasViewed: true,
                  _count: {
                    ...item._count,
                    views: data.viewCount ?? item._count.views,
                  },
                }
              : item
          )
        )
      }
    } catch {
      // Story tetap bisa dibuka jika pencatatan tayangan gagal.
    }
  }, [])

  useEffect(() => {
    if (activeId || stories.length === 0) return

    const requestedStoryId = new URLSearchParams(window.location.search).get('story')
    if (!requestedStoryId) return

    const requestedStory = stories.find(story => story.id === requestedStoryId)
    if (requestedStory) {
      setActiveId(requestedStory.id)
      void markViewed(requestedStory)
    }
  }, [stories, activeId, markViewed])

  const resetViewers = useCallback(() => {
    viewersRequestRef.current += 1
    setShowViewers(false)
    setViewers([])
    setViewersLoading(false)
    setViewersLoadingMore(false)
    setViewerTotal(0)
    setViewerHasMore(false)
    setViewerCursor(null)
    setViewersError('')
  }, [])

  const openStory = useCallback((story: Story) => {
    setActiveId(story.id)
    setNotice('')
    resetViewers()
    void markViewed(story)
  }, [markViewed, resetViewers])

  const closeStory = useCallback(() => {
    setActiveId(null)
    setNotice('')
    resetViewers()
  }, [resetViewers])

  const goToStory = useCallback((nextIndex: number) => {
    if (
      nextIndex < 0 ||
      nextIndex >= orderedStories.length
    ) {
      closeStory()
      return
    }

    const nextStory = orderedStories[nextIndex]

    setActiveId(nextStory.id)
    setNotice('')
    resetViewers()
    void markViewed(nextStory)
  }, [orderedStories, closeStory, resetViewers, markViewed])

  const nextStory = useCallback(() => {
    if (activeIndex >= 0) {
      goToStory(activeIndex + 1)
    }
  }, [activeIndex, goToStory])

  const previousStory = useCallback(() => {
    if (activeIndex > 0) {
      goToStory(activeIndex - 1)
    }
  }, [activeIndex, goToStory])

  useEffect(() => {
    if (!active) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') closeStory()
      if (event.key === 'ArrowRight') nextStory()
      if (event.key === 'ArrowLeft') previousStory()
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [active, closeStory, nextStory, previousStory])

  const loadViewers = useCallback(async () => {
    if (!active || !isOwner) return

    const requestId = ++viewersRequestRef.current
    const storyId = active.id
    setViewersLoading(true)
    setViewersError('')
    setShowViewers(true)

    try {
      const response = await fetch(
        `/api/stories/${encodeURIComponent(storyId)}/viewers?limit=30`,
        { cache: 'no-store' }
      )
      const data = await response.json()

      if (requestId !== viewersRequestRef.current) return
      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal memuat penonton.')
      }

      setViewers(Array.isArray(data.viewers) ? data.viewers : [])
      setViewerTotal(Number(data.total) || 0)
      setViewerHasMore(Boolean(data.hasMore))
      setViewerCursor(typeof data.nextCursor === 'string' ? data.nextCursor : null)
    } catch (e) {
      if (requestId === viewersRequestRef.current) {
        setViewersError(
          e instanceof Error ? e.message : 'Terjadi kesalahan.'
        )
      }
    } finally {
      if (requestId === viewersRequestRef.current) {
        setViewersLoading(false)
      }
    }
  }, [active, isOwner])

  const loadMoreViewers = useCallback(async () => {
    if (!active || !isOwner || !viewerCursor || viewersLoadingMore) return

    const requestId = viewersRequestRef.current
    const storyId = active.id
    setViewersLoadingMore(true)
    setViewersError('')

    try {
      const query = new URLSearchParams({
        limit: '30',
        cursor: viewerCursor,
      })
      const response = await fetch(
        `/api/stories/${encodeURIComponent(storyId)}/viewers?${query.toString()}`,
        { cache: 'no-store' }
      )
      const data = await response.json()

      if (requestId !== viewersRequestRef.current) return
      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal memuat penonton berikutnya.')
      }

      setViewers(current => {
        const known = new Set(current.map(item => item.id))
        return [
          ...current,
          ...(Array.isArray(data.viewers)
            ? data.viewers.filter((item: StoryViewer) => !known.has(item.id))
            : []),
        ]
      })
      setViewerHasMore(Boolean(data.hasMore))
      setViewerCursor(typeof data.nextCursor === 'string' ? data.nextCursor : null)
    } catch (e) {
      if (requestId === viewersRequestRef.current) {
        setViewersError(
          e instanceof Error ? e.message : 'Gagal memuat penonton berikutnya.'
        )
      }
    } finally {
      if (requestId === viewersRequestRef.current) {
        setViewersLoadingMore(false)
      }
    }
  }, [active, isOwner, viewerCursor, viewersLoadingMore])

  async function archiveActiveStory() {
    if (!active || !isOwner || archiving) return
    if (!window.confirm('Arsipkan Story ini sekarang? Story akan hilang dari feed dan tersimpan di arsip pribadimu.')) return

    setArchiving(true)
    setNotice('')
    try {
      const response = await fetch(
        `/api/stories/${encodeURIComponent(active.id)}/archive`,
        { method: 'PATCH' }
      )
      const data = await response.json()
      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal mengarsipkan Story.')
      }
      setStories(current => current.filter(item => item.id !== active.id))
      closeStory()
      setNotice('Story berhasil diarsipkan.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Gagal mengarsipkan Story.')
    } finally {
      setArchiving(false)
    }
  }

  async function toggleSave() {
    if (!active || saving) return

    setSaving(true)
    setNotice('')

    try {
      const response = await fetch(
        `/api/stories/${encodeURIComponent(active.id)}/save`,
        {
          method: active.isSaved ? 'DELETE' : 'POST',
        }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Gagal memperbarui simpanan.'
        )
      }

      const isSaved = !active.isSaved

      setStories(current =>
        current.map(item =>
          item.id === active.id
            ? {
                ...item,
                isSaved,
                _count: {
                  ...item._count,
                  saves: Math.max(
                    0,
                    item._count.saves + (isSaved ? 1 : -1)
                  ),
                },
              }
            : item
        )
      )

      setNotice(
        isSaved ? 'Story disimpan.' : 'Story dihapus dari simpanan.'
      )
    } catch (e) {
      setNotice(
        e instanceof Error
          ? e.message
          : 'Gagal memperbarui simpanan.'
      )
    } finally {
      setSaving(false)
    }
  }


  async function reportActiveStory() {
    if (!active || isOwner || reporting) return

    setReporting(true)
    setNotice('')

    try {
      const response = await fetch(
        `/api/stories/${encodeURIComponent(active.id)}/report`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reason: reportReason,
            details: reportDetails.trim() || undefined,
          }),
        }
      )
      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal mengirim laporan.')
      }

      setShowReportDialog(false)
      setReportDetails('')
      setNotice('Laporan terkirim. Tim moderasi akan meninjaunya.')
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : 'Gagal mengirim laporan.'
      )
    } finally {
      setReporting(false)
    }
  }

  function formatDate(value: string) {
    return new Date(value).toLocaleString('id-ID', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  function formatTime(value: string) {
    return new Date(value).toLocaleString('id-ID', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  return (
    <main className="min-h-screen bg-[#DFE6E9] px-3 pb-24 pt-4 text-[#fff7fa] sm:px-5">
      <div className="mx-auto max-w-4xl">
        <header className="mb-4 flex items-center justify-between gap-3">
          <div>
            <Link
              href="/discover"
              className="mb-2 inline-flex items-center gap-2 text-xs text-[#97A7D3]/70 hover:text-[#34496f]"
            >
              <ArrowLeft size={14} />
              Discover
            </Link>

            <h1 className="font-[Cambria,Georgia,serif] text-xl font-bold">Stories</h1>

            <p className="mt-1 text-xs text-[#748198]">
              Cerita komunitas yang tayang selama 24 jam.
            </p>
          </div>

          <Link
            href="/discover/stories/create"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#97A7D3] px-3 text-xs font-semibold text-[#DFE6E9] transition hover:bg-[#DCE7F2]"
          >
            <Plus size={16} />
            Buat Story
          </Link>
        </header>

        <section className="mb-4 rounded-xl border border-[#97A7D3]/10 bg-gradient-to-br from-[#FFFFFF]/90 to-[#DFE6E9]/90 p-3 shadow-sm shadow-black/10 backdrop-blur-md">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold">Story terbaru</h2>
              <p className="mt-1 text-xs text-[#748198]">
                Story akan hilang dari feed setelah 24 jam.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void loadStories()}
              disabled={loading}
              className="rounded-xl border border-[#97A7D3]/30 bg-white/5 p-2.5 text-[#97A7D3] transition hover:bg-white/10 disabled:opacity-40"
              aria-label="Muat ulang"
            >
              <RefreshCw size={17} />
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-4">
            <Link
              href="/settings/story-privacy"
              className="text-xs text-[#97A7D3] hover:text-[#34496f]"
            >
              Atur privasi Story
            </Link>

            <Link
              href="/settings/story-archive"
              className="text-xs text-[#97A7D3] hover:text-[#34496f]"
            >
              Buka arsip Story
            </Link>
          </div>
        </section>

        {error && (
          <div className="mb-4 rounded-xl border border-red-300/20 bg-red-300/[0.06] p-3 text-xs text-red-200">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-20 text-[#97A7D3]">
            <Loader2 className="animate-spin" />
          </div>
        ) : groups.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#97A7D3]/20 bg-[#FFFFFF]/50 px-5 py-16 text-center">
            <div className="text-sm font-semibold">Belum ada Story</div>
            <p className="mt-2 text-xs text-[#748198]">
              Jadilah yang pertama membagikan cerita.
            </p>
            <Link
              href="/discover/stories/create"
              className="mt-5 inline-flex rounded-xl bg-[#97A7D3] px-4 py-2.5 text-xs font-semibold text-[#DFE6E9]"
            >
              Buat Story pertama
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {groups.map(([userId, items]) => {
              const first = items[0]
              const allViewed = items.every(item => item.hasViewed)

              return (
                <section
                  key={userId}
                  className="rounded-xl border border-[#97A7D3]/10 bg-gradient-to-br from-[#FFFFFF]/80 to-[#DFE6E9]/80 p-3 shadow-lg shadow-black/10 backdrop-blur-md"
                >
                  <button
                    type="button"
                    onClick={() => openStory(first)}
                    className="w-full text-left"
                  >
                    <div
                      className={`relative mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full border-2 p-1 ${
                        allViewed ? 'border-white/20' : 'border-[#97A7D3]'
                      }`}
                    >
                      {first.user.avatar ? (
                        <img
                          src={first.user.avatar}
                          alt=""
                          className="h-full w-full rounded-full object-cover"
                        />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center rounded-full bg-[#FFFFFF] text-lg font-semibold">
                          {(first.user.displayName || first.user.username)
                            .charAt(0).toUpperCase()}
                        </span>
                      )}
                      {first.user.frames?.[0]?.frame?.image && <img src={first.user.frames[0].frame.image} alt={first.user.frames[0].frame.name || 'Avatar frame'} className="pointer-events-none absolute inset-0 h-full w-full object-contain" />}
                    </div>

                    <p className="truncate text-center text-xs font-semibold">
                      {first.user.displayName || first.user.username}
                    </p>

                    <p className="mt-1 text-center text-[10px] text-[#748198]">
                      {items.length} Story
                    </p>
                  </button>

                  <div className="mt-3 grid grid-cols-3 gap-1">
                    {items.slice(0, 3).map(item => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => openStory(item)}
                        aria-label={`Buka Story ${item.user.username}`}
                        className="aspect-[3/4] overflow-hidden rounded-lg bg-[#DFE6E9]"
                      >
                        {item.mediaType === 'VIDEO' ? (
                          <video
                            src={item.mediaUrl}
                            muted
                            playsInline
                            preload="metadata"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <img
                            src={item.mediaUrl}
                            alt=""
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        )}
                      </button>
                    ))}
                  </div>

                  {items.length > 3 && (
                    <p className="mt-2 text-center text-[10px] text-[#748198]">
                      +{items.length - 3} Story lainnya
                    </p>
                  )}
                </section>
              )
            })}
          </div>
        )}
        {!loading && stories.length > 0 && storiesHasMore && (
          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={() => void loadMoreStories()}
              disabled={loadingMoreStories}
              className="inline-flex items-center gap-2 rounded-xl border border-[#97A7D3]/20 bg-[#97A7D3]/[0.08] px-5 py-3 text-xs font-semibold text-[#DCE7F2] transition hover:bg-[#97A7D3]/[0.14] disabled:opacity-50"
            >
              {loadingMoreStories && <Loader2 size={14} className="animate-spin" />}
              {loadingMoreStories ? 'Memuat...' : 'Muat Story lainnya'}
            </button>
          </div>
        )}
      </div>

      {active && (
        <div
          className="fixed inset-0 z-[150] flex items-center justify-center bg-black/95 p-2 backdrop-blur-sm sm:p-4"
          onClick={closeStory}
        >
          <section
            className="relative flex h-[min(94dvh,850px)] w-full max-w-md flex-col overflow-hidden rounded-xl border border-[#97A7D3]/15 bg-[#DFE6E9] shadow-2xl shadow-black/50"
            onClick={event => event.stopPropagation()}
          >
            <div className="absolute left-0 right-0 top-0 z-20 bg-gradient-to-b from-black/75 to-transparent p-3">
              <div className="mb-3 flex gap-1">
                {orderedStories.map((story, index) => (
                  <div
                    key={story.id}
                    className="h-1 flex-1 overflow-hidden rounded-full bg-white/25"
                  >
                    <div
                      className={`h-full rounded-full transition-all ${
                        index <= activeIndex ? 'w-full bg-white' : 'w-0'
                      }`}
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="relative h-9 w-9 shrink-0">
                    <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-white/20 bg-[#FFFFFF] text-sm font-semibold">
                      {active.user.avatar ? <img src={active.user.avatar} alt="" className="h-full w-full object-cover" /> : (active.user.displayName || active.user.username).charAt(0).toUpperCase()}
                    </div>
                    {active.user.frames?.[0]?.frame?.image && <img src={active.user.frames[0].frame.image} alt={active.user.frames[0].frame.name || 'Avatar frame'} className="pointer-events-none absolute inset-0 h-full w-full object-contain" />}
                  </div>

                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold">
                      {active.user.displayName || active.user.username}
                    </p>
                    {Array.from(new Set([
                      active.user.role,
                      ...(active.user.userRoles ?? []).map(item => item.role),
                    ].filter((role): role is string => Boolean(role) && role !== 'USER'))).length > 0 && (
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {Array.from(new Set([
                          active.user.role,
                          ...(active.user.userRoles ?? []).map(item => item.role),
                        ].filter((role): role is string => Boolean(role) && role !== 'USER'))).map(role => (
                          <span key={role} className="rounded border border-slate-100/15 bg-slate-100/[0.06] px-1.5 py-0.5 text-[9px] font-medium text-slate-100/80">
                            {role}
                          </span>
                        ))}
                      </div>
                    )}
                    <p className="text-[10px] text-[#64718a]">
                      {formatDate(active.createdAt)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={closeStory}
                  aria-label="Tutup Story"
                  className="rounded-full bg-black/35 p-2 text-[#34496f] transition hover:bg-white/15"
                >
                  <X size={19} />
                </button>
              </div>
            </div>

            <div className="relative flex min-h-0 flex-1 items-center justify-center bg-black">
              {active.mediaType === 'VIDEO' ? (
                <video
                  key={active.id}
                  src={active.mediaUrl}
                  controls
                  autoPlay
                  playsInline
                  onEnded={nextStory}
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <img
                  key={active.id}
                  src={active.mediaUrl}
                  alt={active.caption || 'Story'}
                  className="max-h-full max-w-full object-contain"
                />
              )}

              <button
                type="button"
                onClick={previousStory}
                disabled={activeIndex <= 0}
                aria-label="Story sebelumnya"
                className="absolute bottom-0 left-0 top-16 z-10 flex w-[22%] items-center justify-start pl-2 text-[#34496f]/0 transition hover:text-[#64718a] disabled:pointer-events-none"
              >
                <ChevronLeft size={25} />
              </button>

              <button
                type="button"
                onClick={nextStory}
                aria-label="Story berikutnya"
                className="absolute bottom-0 right-0 top-16 z-10 flex w-[22%] items-center justify-end pr-2 text-[#34496f]/0 transition hover:text-[#64718a]"
              >
                <ChevronRight size={25} />
              </button>
            </div>

            {active.caption && (
              <p className="bg-[#DFE6E9] px-4 py-3 text-sm leading-6 text-[#34496f]/85">
                {active.caption}
              </p>
            )}

            {!isOwner && (
              <StoryReply storyId={active.id} />
            )}

            <div className="flex items-center justify-between border-t border-[#97A7D3]/30 px-4 py-3">
              <span className="inline-flex items-center gap-2 text-xs text-[#64718a]">
                <Eye size={15} />
                {active._count.views} tayangan
              </span>

              <div className="flex items-center gap-2">
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => void archiveActiveStory()}
                    disabled={archiving}
                    className="inline-flex items-center gap-2 rounded-lg border border-amber-200/15 bg-amber-200/[0.06] px-3 py-2 text-xs text-amber-100 transition hover:bg-amber-200/[0.12] disabled:opacity-40"
                  >
                    {archiving ? <Loader2 size={14} className="animate-spin" /> : <Archive size={14} />}
                    {archiving ? 'Mengarsipkan...' : 'Arsipkan'}
                  </button>
                )}
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => void loadViewers()}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#97A7D3]/20 bg-[#97A7D3]/10 px-3 py-2 text-xs text-[#DCE7F2] transition hover:bg-[#97A7D3]/20"
                  >
                    <Users size={14} />
                    Penonton
                  </button>
                )}

                {!isOwner && (
                  <button
                    type="button"
                    onClick={() => {
                      setReportReason('SPAM')
                      setReportDetails('')
                      setShowReportDialog(true)
                    }}
                    disabled={reporting}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#97A7D3]/30 px-3 py-2 text-xs text-[#34496f]/65 transition hover:bg-white/5 disabled:opacity-40"
                  >
                    {reporting ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Flag size={14} />
                    )}
                    Laporkan
                  </button>
                )}

                {active.allowSave && !isOwner && (
                  <button
                    type="button"
                    onClick={() => void toggleSave()}
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#97A7D3]/30 px-3 py-2 text-xs text-[#DCE7F2] transition hover:bg-white/5 disabled:opacity-40"
                  >
                    {saving ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : active.isSaved ? (
                      <Check size={14} />
                    ) : (
                      <Bookmark size={14} />
                    )}
                    {active.isSaved ? 'Tersimpan' : 'Simpan'}
                  </button>
                )}
              </div>
            </div>

            {notice && (
              <div className="border-t border-[#97A7D3]/30 bg-[#FFFFFF] px-4 py-2 text-center text-xs text-[#DCE7F2]">
                {notice}
              </div>
            )}

            {showReportDialog && active && !isOwner && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
                <section
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="story-report-title"
                  className="w-full max-w-md rounded-xl border border-[#97A7D3]/20 bg-[#FFFFFF] p-4 shadow-2xl sm:p-5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <h3 id="story-report-title" className="text-sm font-semibold">
                      Laporkan Story
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowReportDialog(false)}
                      aria-label="Tutup formulir laporan"
                      className="rounded-lg p-2 text-[#64718a] hover:bg-white/10 hover:text-[#34496f]"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-[#64718a]">
                    Pilih alasan yang paling sesuai. Laporan akan ditinjau oleh tim moderasi.
                  </p>
                  <label className="mt-4 block text-xs font-medium text-[#53668e]">
                    Alasan laporan
                  </label>
                  <select
                    value={reportReason}
                    onChange={event => setReportReason(event.target.value)}
                    className="mt-2 h-11 w-full rounded-xl border border-[#97A7D3]/30 bg-[#DFE6E9] px-3 text-sm text-[#34496f] outline-none focus:border-[#97A7D3]/50"
                  >
                    <option value="SPAM">Spam atau penipuan</option>
                    <option value="HARASSMENT">Pelecehan atau perundungan</option>
                    <option value="HATE">Ujaran kebencian</option>
                    <option value="INAPPROPRIATE">Konten tidak pantas</option>
                    <option value="COPYRIGHT">Pelanggaran hak cipta</option>
                    <option value="MISINFORMATION">Informasi menyesatkan</option>
                    <option value="OTHER">Lainnya</option>
                  </select>
                  <label className="mt-4 block text-xs font-medium text-[#53668e]">
                    Keterangan tambahan (opsional)
                  </label>
                  <textarea
                    value={reportDetails}
                    onChange={event => setReportDetails(event.target.value.slice(0, 1000))}
                    rows={3}
                    placeholder="Jelaskan masalahnya..."
                    className="mt-2 w-full resize-none rounded-xl border border-[#97A7D3]/30 bg-[#DFE6E9] p-3 text-xs text-[#34496f] outline-none placeholder:text-[#8793A7] focus:border-[#97A7D3]/50"
                  />
                  <p className="mt-1 text-right text-[10px] text-[#8793A7]">
                    {reportDetails.length}/1000
                  </p>
                  <div className="mt-4 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setShowReportDialog(false)}
                      disabled={reporting}
                      className="h-10 flex-1 rounded-xl border border-[#97A7D3]/30 text-xs text-[#34496f]/65 hover:bg-white/5"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={() => void reportActiveStory()}
                      disabled={reporting}
                      className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[#97A7D3] text-xs font-semibold text-[#DFE6E9] hover:bg-[#97A7D3] disabled:opacity-50"
                    >
                      {reporting && <Loader2 size={14} className="animate-spin" />}
                      {reporting ? 'Mengirim...' : 'Kirim laporan'}
                    </button>
                  </div>
                </section>
              </div>
            )}

            {showViewers && isOwner && (
              <div className="max-h-[42%] min-h-0 border-t border-[#97A7D3]/15 bg-gradient-to-b from-[#FFFFFF] to-[#DFE6E9]">
                <div className="flex items-center justify-between border-b border-[#97A7D3]/30 px-4 py-3">
                  <div>
                    <h3 className="text-sm font-semibold">Penonton Story</h3>
                    <p className="mt-0.5 text-[10px] text-[#748198]">
                      {viewerTotal} akun telah melihat
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={resetViewers}
                    aria-label="Tutup daftar penonton"
                    className="rounded-lg p-2 text-[#64718a] hover:bg-white/10 hover:text-[#34496f]"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="max-h-48 overflow-y-auto px-4 py-2">
                  {viewersLoading ? (
                    <div className="flex justify-center py-6 text-[#97A7D3]">
                      <Loader2 size={19} className="animate-spin" />
                    </div>
                  ) : viewersError ? (
                    <div className="py-5 text-center text-xs text-red-200">
                      {viewersError}
                      <button
                        type="button"
                        onClick={() => void loadViewers()}
                        className="ml-2 text-[#97A7D3] underline"
                      >
                        Coba lagi
                      </button>
                    </div>
                  ) : viewers.length === 0 ? (
                    <div className="py-6 text-center text-xs text-[#748198]">
                      Belum ada yang melihat Story ini.
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {viewers.map(viewer => (
                        <Link
                          key={viewer.id}
                          href={`/profile/${encodeURIComponent(viewer.user.username)}`}
                          className="flex items-center gap-3 rounded-xl px-2 py-2 transition hover:bg-white/5"
                        >
                          <div className="relative h-9 w-9 shrink-0">
                            <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-[#97A7D3]/30 bg-[#FFFFFF] text-xs font-semibold">
                              {viewer.user.avatar ? <img src={viewer.user.avatar} alt="" className="h-full w-full object-cover" /> : (viewer.user.displayName || viewer.user.username).charAt(0).toUpperCase()}
                            </div>
                            {viewer.user.frames?.[0]?.frame?.image && <img src={viewer.user.frames[0].frame.image} alt={viewer.user.frames[0].frame.name || 'Avatar frame'} className="pointer-events-none absolute inset-0 h-full w-full object-contain" />}
                          </div>

                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-[#34496f]">
                              {viewer.user.displayName || viewer.user.username}
                            </p>
                            <p className="truncate text-[10px] text-[#748198]">
                              @{viewer.user.username}
                            </p>
                          </div>

                          <span className="inline-flex shrink-0 items-center gap-1 text-[10px] text-[#748198]">
                            <Clock size={11} />
                            {formatTime(viewer.createdAt)}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}

                  {viewerHasMore && (
                    <button
                      type="button"
                      onClick={() => void loadMoreViewers()}
                      disabled={viewersLoadingMore || !viewerCursor}
                      className="mt-2 flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-[#97A7D3]/15 bg-[#97A7D3]/[0.07] px-3 py-2 text-xs font-medium text-[#DCE7F2] transition hover:bg-[#97A7D3]/15 disabled:opacity-50"
                    >
                      {viewersLoadingMore && <Loader2 size={14} className="animate-spin" />}
                      {viewersLoadingMore ? 'Memuat penonton...' : 'Muat penonton lainnya'}
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-white/5 px-4 py-2">
              <button
                type="button"
                onClick={previousStory}
                disabled={activeIndex <= 0}
                className="inline-flex items-center gap-1 text-[11px] text-[#64718a] transition hover:text-[#34496f] disabled:opacity-25"
              >
                <ChevronLeft size={14} />
                Sebelumnya
              </button>

              <span className="text-[10px] text-[#8793A7]">
                {activeIndex + 1} / {orderedStories.length}
              </span>

              <button
                type="button"
                onClick={nextStory}
                className="inline-flex items-center gap-1 text-[11px] text-[#64718a] transition hover:text-[#34496f]"
              >
                Berikutnya
                <ChevronRight size={14} />
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  )
}
    
