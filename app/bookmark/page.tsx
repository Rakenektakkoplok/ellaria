'use client'

import React, { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import {
  Bookmark,
  BookOpen,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react'

type BookmarkedSeries = {
  id: string
  title: string
  slug: string
  cover?: string | null
  type?: string | null
  status?: string | null
  author?: string | null
}

type BookmarkRecord = {
  id?: string
  seriesId?: string
  createdAt?: string
  series?: BookmarkedSeries | null
}

type BookmarksApiResponse = {
  success?: boolean
  message?: string
  data?: unknown
}

type NormalizedBookmarkItem = {
  bookmarkId: string
  seriesId: string
  title: string
  slug: string
  cover: string | null
  type: string | null
  status: string | null
  author: string | null
}

function normalizeBookmarks(payload: unknown): NormalizedBookmarkItem[] {
  const rawList: unknown[] = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object'
      ? Array.isArray((payload as BookmarksApiResponse).data)
        ? ((payload as BookmarksApiResponse).data as unknown[])
        : []
      : []

  const result: NormalizedBookmarkItem[] = []

  for (let index = 0; index < rawList.length; index++) {
    const entry = rawList[index]
    if (!entry || typeof entry !== 'object') continue

    const record = entry as BookmarkRecord
    const series =
      record.series && typeof record.series === 'object' ? record.series : null

    const seriesId =
      typeof record.seriesId === 'string' && record.seriesId.length > 0
        ? record.seriesId
        : typeof series?.id === 'string' && series.id.length > 0
          ? series.id
          : ''

    const slug = typeof series?.slug === 'string' ? series.slug : ''
    const title =
      typeof series?.title === 'string' && series.title.trim().length > 0
        ? series.title
        : 'Judul Tidak Tersedia'

    if (!seriesId || !slug) continue

    const bookmarkId =
      typeof record.id === 'string' && record.id.length > 0
        ? record.id
        : `${seriesId}-${index}`

    result.push({
      bookmarkId,
      seriesId,
      title,
      slug,
      cover: typeof series?.cover === 'string' ? series.cover : null,
      type: typeof series?.type === 'string' ? series.type : null,
      status: typeof series?.status === 'string' ? series.status : null,
      author: typeof series?.author === 'string' ? series.author : null,
    })
  }

  return result
}

export default function BookmarkPage() {
  const [items, setItems] = useState<NormalizedBookmarkItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isUnauthorized, setIsUnauthorized] = useState(false)
  const [removingSeriesId, setRemovingSeriesId] = useState<string | null>(null)
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)

  const fetchBookmarks = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true)
    setErrorMessage(null)
    setIsUnauthorized(false)

    try {
      const response = await fetch('/api/bookmarks', {
        method: 'GET',
        cache: 'no-store',
        signal,
      })

      if (signal?.aborted) return

      let payload: BookmarksApiResponse | null = null
      try {
        payload = (await response.json()) as BookmarksApiResponse
      } catch {
        payload = null
      }

      if (response.status === 401) {
        setItems([])
        setIsUnauthorized(true)
        setErrorMessage(
          payload?.message ||
            'Silakan login terlebih dahulu untuk melihat daftar bookmark Anda.'
        )
        return
      }

      if (!response.ok || payload?.success === false) {
        setErrorMessage(
          payload?.message || 'Gagal memuat daftar bookmark.'
        )
        return
      }

      setItems(normalizeBookmarks(payload))
    } catch (error) {
      if ((error as { name?: string })?.name === 'AbortError') return
      setErrorMessage('Terjadi kesalahan jaringan saat memuat bookmark.')
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetchBookmarks(controller.signal)

    return () => {
      controller.abort()
    }
  }, [fetchBookmarks])

  async function handleRemove(seriesId: string, title: string) {
    if (!seriesId || removingSeriesId !== null) return

    setRemovingSeriesId(seriesId)
    setActionFeedback(null)

    try {
      const response = await fetch(
        `/api/bookmarks?seriesId=${encodeURIComponent(seriesId)}`,
        {
          method: 'DELETE',
        }
      )

      let payload: { success?: boolean; message?: string } | null = null
      try {
        payload = (await response.json()) as {
          success?: boolean
          message?: string
        }
      } catch {
        payload = null
      }

      if (response.status === 401) {
        setIsUnauthorized(true)
        setActionFeedback({
          type: 'error',
          message:
            payload?.message ||
            'Sesi berakhir atau Anda belum login. Silakan login kembali.',
        })
        return
      }

      if (!response.ok || payload?.success === false) {
        setActionFeedback({
          type: 'error',
          message:
            payload?.message || `Gagal menghapus "${title}" dari bookmark.`,
        })
        return
      }

      setItems((prev) => prev.filter((item) => item.seriesId !== seriesId))
      setActionFeedback({
        type: 'success',
        message:
          payload?.message || `"${title}" berhasil dihapus dari bookmark.`,
      })
    } catch {
      setActionFeedback({
        type: 'error',
        message: 'Terjadi kesalahan jaringan saat menghapus bookmark.',
      })
    } finally {
      setRemovingSeriesId(null)
    }
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#241d27] px-3 py-5 text-white sm:px-6 lg:px-8">
      <div className="pointer-events-none absolute -right-24 top-10 h-64 w-64 rounded-full bg-[#D9C8D8]/10 blur-3xl" />

      <div className="relative z-10 mx-auto max-w-6xl">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#D9C8D8]/80">
              Ellaria Library
            </p>
            <h1 className="font-[Cambria,Georgia,serif] mt-2 flex items-center gap-2.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              <span className="h-7 w-1 rounded-full bg-[#D9C8D8] shadow-[0_0_12px_rgba(168,201,238,0.6)]" />
              Bookmark Saya
            </h1>
            <p className="mt-2 text-sm text-white/50">
              Koleksi karya yang telah Anda simpan untuk dibaca kapan saja.
            </p>
          </div>

          {!isLoading && !errorMessage && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D9C8D8]/25 bg-[#D9C8D8]/10 px-3 py-1 text-xs font-semibold text-[#D9C8D8]">
              <Bookmark className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              {items.length} Karya
            </span>
          )}
        </div>

        {actionFeedback && (
          <div
            role={actionFeedback.type === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            className={`mb-6 rounded-xl border px-4 py-3 text-sm ${
              actionFeedback.type === 'success'
                ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
                : 'border-red-400/30 bg-red-500/10 text-red-200'
            }`}
          >
            {actionFeedback.message}
          </div>
        )}

        {isLoading ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-white/[0.08] bg-[#241d27]/80 px-6 py-16 text-center">
            <Loader2
              className="h-8 w-8 animate-spin text-[#D9C8D8]"
              aria-hidden="true"
            />
            <p className="mt-3 text-sm font-medium text-white/70">
              Memuat daftar bookmark...
            </p>
          </div>
        ) : errorMessage ? (
          <div
            role="alert"
            className="rounded-xl border border-red-400/25 bg-[#241d27]/80 px-6 py-12 text-center shadow-xl"
          >
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-red-400/25 bg-red-500/10 text-red-300">
              <Bookmark className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="text-base font-semibold text-white">
              {isUnauthorized ? 'Akses Terbatas' : 'Gagal Memuat Data'}
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-white/55">
              {errorMessage}
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => fetchBookmarks()}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#D9C8D8] px-4 text-sm font-semibold text-black transition hover:bg-[#D9C8D8]/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9C8D8]"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Coba Lagi
              </button>

              {isUnauthorized && (
                <Link
                  href="/login"
                  className="inline-flex h-10 items-center justify-center rounded-xl border border-white/15 bg-white/[0.05] px-4 text-sm font-medium text-white/85 transition hover:border-[#D9C8D8]/40 hover:bg-white/[0.09]"
                >
                  Masuk Akun
                </Link>
              )}
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-[#241d27]/80 px-6 py-14 text-center shadow-xl">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-[#D9C8D8]/25 bg-[#D9C8D8]/10 text-[#D9C8D8]">
              <BookOpen className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="text-base font-semibold text-white">
              Belum ada karya di bookmark
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-white/50">
              Tambahkan karya favorit Anda dari halaman detail agar mudah ditemukan kembali.
            </p>
            <Link
              href="/"
              className="mt-6 inline-flex h-10 items-center justify-center rounded-xl bg-[#D9C8D8] px-5 text-sm font-semibold text-black transition hover:bg-[#D9C8D8]/90"
            >
              Jelajahi Karya
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => {
              const isRemoving = removingSeriesId === item.seriesId
              const isAnyRemoving = removingSeriesId !== null

              return (
                <article
                  key={item.bookmarkId}
                  className="group flex flex-col justify-between overflow-hidden rounded-xl border border-white/[0.08] bg-[#160f18] p-3.5 transition duration-200 hover:border-[#D9C8D8]/35 hover:bg-[#1b1720]"
                >
                  <div className="flex gap-3.5">
                    <Link
                      href={`/series/${item.slug}`}
                      className="relative h-28 w-20 shrink-0 overflow-hidden rounded-xl border border-white/[0.08] bg-[#211d27]"
                    >
                      <img
                        src={item.cover || '/images/placeholder-cover.jpg'}
                        alt={item.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    </Link>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.type && (
                          <span className="rounded-md border border-[#D9C8D8]/25 bg-[#D9C8D8]/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#D9C8D8]">
                            {item.type.replace('_', ' ')}
                          </span>
                        )}

                        {item.status && (
                          <span className="rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-white/60">
                            {item.status}
                          </span>
                        )}
                      </div>

                      <Link
                        href={`/series/${item.slug}`}
                        className="mt-1.5 block"
                      >
                        <h2 className="line-clamp-2 text-sm font-semibold leading-snug text-white transition-colors group-hover:text-[#D9C8D8] sm:text-base">
                          {item.title}
                        </h2>
                      </Link>

                      {item.author && (
                        <p className="mt-1 truncate text-xs text-white/45">
                          {item.author}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                    <Link
                      href={`/series/${item.slug}`}
                      className="inline-flex h-9 flex-1 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-white/80 transition hover:border-[#D9C8D8]/35 hover:bg-[#D9C8D8]/10 hover:text-white"
                    >
                      Lihat Karya
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleRemove(item.seriesId, item.title)}
                      disabled={isAnyRemoving}
                      aria-busy={isRemoving}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-red-400/25 bg-red-500/10 px-3 text-xs font-medium text-red-200 transition hover:border-red-400/45 hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isRemoving ? (
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin text-red-300"
                          aria-hidden="true"
                        />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{isRemoving ? 'Menghapus...' : 'Hapus'}</span>
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>
    </main>
  )
}
