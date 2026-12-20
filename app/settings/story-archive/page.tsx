
'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import {
  ArrowLeft,
  Archive,
  Clock,
  Eye,
  Bookmark,
  Loader2,
  AlertCircle,
  Image as ImageIcon,
  Video,
  RefreshCw,
  Trash2,
  RotateCw,
  CheckCircle2,
  Plus,
  ShieldCheck,
} from 'lucide-react'

type ArchivedStory = {
  id: string
  mediaUrl: string
  mediaType: 'IMAGE' | 'VIDEO'
  caption: string | null
  visibility: 'PUBLIC' | 'FOLLOWERS' | 'PRIVATE'
  createdAt: string
  expiresAt: string
  _count?: {
    views: number
    saves: number
  }
}

export default function StoryArchivePage() {
  const router = useRouter()
  const { status } = useSession()

  const [stories, setStories] = useState<ArchivedStory[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [totalStories, setTotalStories] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [enabled, setEnabled] = useState(true)
  const [savingSetting, setSavingSetting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [publishingId, setPublishingId] = useState<string | null>(null)

  const loadArchive = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const response = await fetch('/api/stories/archive?limit=30', {
        cache: 'no-store',
      })
      const result = await response.json()

      if (response.status === 401) {
        router.replace('/login')
        return
      }

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal memuat arsip Story.')
      }

      setEnabled(result.enabled === true)
      setStories(Array.isArray(result.stories) ? result.stories : [])
      setHasMore(result.hasMore === true)
      setNextCursor(typeof result.nextCursor === 'string' ? result.nextCursor : null)
      setTotalStories(Number.isFinite(result.total) ? result.total : (result.stories?.length || 0))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan.')
    } finally {
      setLoading(false)
    }
  }, [router])

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login')
      return
    }

    if (status === 'authenticated') {
      void loadArchive()
    }
  }, [status, router, loadArchive])

  async function updateArchiveSetting(nextEnabled: boolean) {
    if (savingSetting || nextEnabled === enabled) return
    setSavingSetting(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/users/story-archive', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: nextEnabled }),
      })
      const result = await response.json()
      if (response.status === 401) { router.replace('/login'); return }
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal memperbarui pengaturan arsip.')
      setEnabled(result.enabled === true)
      setNotice(result.message || 'Pengaturan arsip berhasil diperbarui.')
      if (!nextEnabled) {
        setStories([])
        setHasMore(false)
        setNextCursor(null)
        setTotalStories(0)
      } else {
        await loadArchive()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui pengaturan arsip.')
    } finally {
      setSavingSetting(false)
    }
  }

  async function republishStory(story: ArchivedStory) {
    if (!window.confirm(
      'Terbitkan ulang Story ini? Story baru akan tayang selama 24 jam.'
    )) return

    setPublishingId(story.id)
    setError('')
    setNotice('')

    try {
      const response = await fetch(
        `/api/stories/${encodeURIComponent(story.id)}/archive`,
        { method: 'POST' }
      )
      const result = await response.json()

      if (response.status === 401) {
        router.replace('/login')
        return
      }

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal menerbitkan ulang Story.')
      }

      setNotice('Story berhasil diterbitkan ulang dan akan tayang selama 24 jam.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menerbitkan ulang Story.')
    } finally {
      setPublishingId(null)
    }
  }

  async function deleteStory(story: ArchivedStory) {
    if (!window.confirm(
      'Hapus Story ini secara permanen? Tindakan ini tidak dapat dibatalkan.'
    )) return

    setDeletingId(story.id)
    setError('')
    setNotice('')

    try {
      const response = await fetch(
        `/api/stories/${encodeURIComponent(story.id)}/archive`,
        { method: 'DELETE' }
      )
      const result = await response.json()

      if (response.status === 401) {
        router.replace('/login')
        return
      }

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal menghapus Story.')
      }

      setStories(current => current.filter(item => item.id !== story.id))
      setTotalStories(current => Math.max(0, current - 1))
      setNotice('Story berhasil dihapus dari arsip.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus Story.')
    } finally {
      setDeletingId(null)
    }
  }

  async function loadMoreStories() {
    if (!nextCursor || loadingMore) return
    setLoadingMore(true)
    setError('')
    try {
      const query = new URLSearchParams({ limit: '30', cursor: nextCursor })
      const response = await fetch('/api/stories/archive?' + query.toString(), { cache: 'no-store' })
      const result = await response.json()
      if (response.status === 401) { router.replace('/login'); return }
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal memuat Story berikutnya.')
      setStories(current => {
        const known = new Set(current.map(item => item.id))
        const incoming = Array.isArray(result.stories) ? result.stories : []
        return [...current, ...incoming.filter((item: ArchivedStory) => !known.has(item.id))]
      })
      setHasMore(result.hasMore === true)
      setNextCursor(typeof result.nextCursor === 'string' ? result.nextCursor : null)
      if (Number.isFinite(result.total)) setTotalStories(result.total)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat Story berikutnya.')
    } finally {
      setLoadingMore(false)
    }
  }

  function formatDate(value: string) {
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return 'Tanggal tidak tersedia'

    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date)
  }

  function visibilityLabel(visibility: ArchivedStory['visibility']) {
    if (visibility === 'PRIVATE') return 'Pribadi'
    if (visibility === 'FOLLOWERS') return 'Pengikut'
    return 'Publik'
  }

  const isBusy = deletingId !== null || publishingId !== null

  if (status === 'loading' || loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#192838] text-white">
        <div className="flex items-center gap-3 text-sm text-white/60">
          <Loader2 className="h-5 w-5 animate-spin text-[#A8C9EE]" />
          Memuat arsip Story...
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#192838] px-4 pb-28 pt-20 text-[#F5F7FB] sm:px-6">
      <div className="mx-auto max-w-5xl">
        <div className="mb-6 flex items-center justify-between gap-3">
          <Link
            href="/settings"
            className="inline-flex items-center gap-2 rounded-xl border border-[#A8C9EE]/15 bg-[#22364B]/80 px-3 py-2.5 text-xs text-[#C5DDF0] transition hover:bg-[#29415A]"
          >
            <ArrowLeft size={15} />
            Pengaturan
          </Link>

          <button
            type="button"
            onClick={() => void loadArchive()}
            disabled={loading || isBusy}
            className="inline-flex items-center gap-2 rounded-xl border border-[#A8C9EE]/15 bg-[#22364B]/80 px-3 py-2.5 text-xs text-[#C5DDF0] transition hover:bg-[#29415A] disabled:opacity-40"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Muat ulang
          </button>
        </div>

        <header className="relative mb-6 overflow-hidden rounded-3xl border border-[#A8C9EE]/15 bg-gradient-to-br from-[#2B4560] via-[#22364B] to-[#1D3043] p-5 shadow-xl shadow-black/10 sm:p-7">
          <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-[#A8C9EE]/10 blur-3xl" />

          <div className="relative flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#A8C9EE]/20 bg-[#A8C9EE]/10 text-[#C5DDF0]">
              <Archive size={23} />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#A8C9EE]">
                Your memories
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight">
                Arsip Story
              </h1>
              <p className="mt-2 max-w-xl text-xs leading-6 text-[#C0CCDA]/75">
                Simpan kenangan Story yang sudah melewati masa tayang 24 jam.
                Arsip ini hanya bisa dilihat oleh pemilik akun.
              </p>
            </div>
          </div>

          <div className="relative mt-5 flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-[#A8C9EE]/20 bg-[#A8C9EE]/10 px-3 py-1.5 text-[10px] font-medium text-[#DCE9F7]">
              {totalStories} Story tersimpan
            </span>
            <span className={`rounded-full px-3 py-1.5 text-[10px] font-medium ${
              enabled
                ? 'border border-emerald-200/15 bg-emerald-200/[0.07] text-emerald-100'
                : 'border border-amber-200/15 bg-amber-200/[0.07] text-amber-100'
            }`}>
              {enabled ? 'Arsip aktif' : 'Arsip nonaktif'}
            </span>
          </div>
        </header>

        <section className="mb-5 rounded-2xl border border-[#A8C9EE]/15 bg-[#22364B]/75 p-4 shadow-lg shadow-black/10 backdrop-blur-xl sm:p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white/90">Penyimpanan arsip otomatis</h2>
              <p className="mt-1 max-w-xl text-xs leading-5 text-white/50">
                {enabled
                  ? 'Story yang melewati masa tayang 24 jam akan dikumpulkan di arsip pribadimu.'
                  : 'Arsip otomatis sedang nonaktif. Story yang sudah tersimpan tidak dihapus dan tetap menjadi milikmu.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-label="Aktifkan arsip Story otomatis"
              disabled={savingSetting || loading || isBusy}
              onClick={() => void updateArchiveSetting(!enabled)}
              className={`relative mt-1 h-7 w-12 shrink-0 rounded-full border transition disabled:opacity-50 ${enabled ? 'border-[#A8C9EE]/60 bg-[#A8C9EE]/35' : 'border-white/15 bg-[#152332]'}`}
            >
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-[#DCE9F7] shadow transition-all ${enabled ? 'left-[25px]' : 'left-0.5'}`} />
            </button>
          </div>
          {savingSetting && <p className="mt-3 text-[10px] text-[#A8C9EE]">Menyimpan pengaturan...</p>}
        </section>

        <div className="mb-5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-[#A8C9EE]/10 bg-[#22364B]/75 p-4 backdrop-blur-xl">
            <div className="flex items-center gap-2 text-[#A8C9EE]">
              <Archive size={16} />
              <span className="text-[10px]">Total Story</span>
            </div>
            <p className="mt-2 text-2xl font-bold tabular-nums">{totalStories}</p>
            <p className="mt-1 text-[10px] text-white/40">Koleksi arsipmu</p>
          </div>

          <div className="rounded-2xl border border-[#A8C9EE]/10 bg-[#22364B]/75 p-4 backdrop-blur-xl">
            <div className="flex items-center gap-2 text-[#A8C9EE]">
              <ShieldCheck size={16} />
              <span className="text-[10px]">Privasi</span>
            </div>
            <p className="mt-2 text-sm font-semibold">Hanya kamu</p>
            <p className="mt-1 text-[10px] text-white/40">Tidak tampil di feed publik</p>
          </div>
        </div>

        {notice && (
          <div className="mb-4 flex items-start gap-3 rounded-2xl border border-[#A8C9EE]/20 bg-[#A8C9EE]/[0.07] p-4 text-xs text-[#DCE9F7]">
            <CheckCircle2 size={17} className="shrink-0 text-[#A8C9EE]" />
            {notice}
          </div>
        )}

        {error && (
          <div className="mb-4 flex items-start gap-3 rounded-2xl border border-red-300/20 bg-red-300/[0.06] p-4 text-xs text-red-200">
            <AlertCircle size={17} className="shrink-0" />
            <div className="min-w-0 flex-1">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => void loadArchive()}
                className="mt-2 font-semibold underline underline-offset-4"
              >
                Coba lagi
              </button>
            </div>
          </div>
        )}

        {!enabled && (
          <section className="mb-5 rounded-2xl border border-amber-200/15 bg-[#22364B]/80 p-5">
            <h2 className="text-sm font-semibold text-amber-100">
              Arsip Story sedang nonaktif
            </h2>
            <p className="mt-2 text-xs leading-6 text-white/50">
              Story yang kedaluwarsa tidak akan dikumpulkan selama fitur arsip dinonaktifkan.
            </p>
            <Link
              href="/settings/profile"
              className="mt-4 inline-flex text-xs font-semibold text-[#A8C9EE] hover:text-white"
            >
              Buka pengaturan profil
            </Link>
          </section>
        )}

        {enabled && !error && stories.length === 0 && (
          <section className="flex min-h-72 flex-col items-center justify-center rounded-3xl border border-dashed border-[#A8C9EE]/20 bg-[#22364B]/45 px-5 text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#A8C9EE]/15 bg-[#A8C9EE]/[0.07] text-[#A8C9EE]">
              <Archive size={27} />
            </div>
            <h2 className="text-base font-semibold">Belum ada Story di arsip</h2>
            <p className="mt-2 max-w-xs text-xs leading-6 text-white/45">
              Story akan otomatis masuk ke sini setelah melewati masa tayang 24 jam.
            </p>
            <Link
              href="/discover/stories/create"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#A8C9EE] px-4 py-2.5 text-xs font-semibold text-[#192838] transition hover:bg-[#C5DDF0]"
            >
              <Plus size={15} />
              Buat Story
            </Link>
          </section>
        )}

        {enabled && stories.length > 0 && (
          <section>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold">Koleksi Story</h2>
                <p className="mt-1 text-[10px] text-white/40">Story terbaru ditampilkan lebih dahulu.</p>
              </div>
              <span className="text-[10px] text-white/35">{stories.length} dari {totalStories} item</span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {stories.map(story => {
                const isDeleting = deletingId === story.id
                const isPublishing = publishingId === story.id

                return (
                  <article
                    key={story.id}
                    className="overflow-hidden rounded-2xl border border-[#A8C9EE]/10 bg-[#22364B]/80 shadow-lg shadow-black/10 backdrop-blur-xl"
                  >
                    <div className="relative aspect-[3/4] overflow-hidden bg-[#152332]">
                      {story.mediaType === 'VIDEO' ? (
                        <video
                          src={story.mediaUrl}
                          controls
                          playsInline
                          preload="metadata"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <img
                          src={story.mediaUrl}
                          alt={story.caption || 'Story arsip'}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      )}

                      <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#152332]/85 px-2 py-1 text-[9px] text-white/85 backdrop-blur">
                        {story.mediaType === 'VIDEO' ? <Video size={11} /> : <ImageIcon size={11} />}
                        {story.mediaType === 'VIDEO' ? 'Video' : 'Foto'}
                      </span>
                    </div>

                    <div className="space-y-3 p-3">
                      {story.caption && (
                        <p className="line-clamp-2 min-h-8 text-[11px] leading-4 text-white/75">
                          {story.caption}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-3 text-[10px] text-white/45">
                        <span className="inline-flex items-center gap-1">
                          <Eye size={12} /> {story._count?.views ?? 0}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Bookmark size={12} /> {story._count?.saves ?? 0}
                        </span>
                      </div>

                      <div className="border-t border-[#A8C9EE]/10 pt-2">
                        <p className="text-[10px] text-[#A8C9EE]">
                          {visibilityLabel(story.visibility)}
                        </p>
                        <p className="mt-1 inline-flex items-start gap-1 text-[9px] leading-4 text-white/40">
                          <Clock size={11} className="mt-0.5 shrink-0" />
                          {formatDate(story.createdAt)}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => void republishStory(story)}
                        disabled={isBusy}
                        className="flex min-h-9 w-full items-center justify-center gap-2 rounded-xl border border-[#A8C9EE]/20 bg-[#A8C9EE]/[0.08] px-2 py-2 text-[10px] font-semibold text-[#C5DDF0] transition hover:bg-[#A8C9EE]/15 disabled:opacity-40"
                      >
                        {isPublishing
                          ? <Loader2 size={13} className="animate-spin" />
                          : <RotateCw size={13} />}
                        {isPublishing ? 'Menerbitkan...' : 'Terbitkan ulang'}
                      </button>

                      <button
                        type="button"
                        onClick={() => void deleteStory(story)}
                        disabled={isBusy}
                        className="flex min-h-9 w-full items-center justify-center gap-2 rounded-xl border border-red-300/15 bg-red-300/[0.04] px-2 py-2 text-[10px] font-semibold text-red-200 transition hover:bg-red-300/[0.09] disabled:opacity-40"
                      >
                        {isDeleting
                          ? <Loader2 size={13} className="animate-spin" />
                          : <Trash2 size={13} />}
                        {isDeleting ? 'Menghapus...' : 'Hapus permanen'}
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
            {hasMore && (
              <div className="mt-5 flex justify-center">
                <button type="button" onClick={() => void loadMoreStories()} disabled={loadingMore || isBusy} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#A8C9EE]/20 bg-[#A8C9EE]/[0.08] px-5 py-3 text-xs font-semibold text-[#C5DDF0] transition hover:bg-[#A8C9EE]/15 disabled:opacity-40">
                  {loadingMore ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                  {loadingMore ? 'Memuat...' : 'Muat Story lainnya'}
                </button>
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  )
}
    
