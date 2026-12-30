'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Trash2 } from 'lucide-react'

type HistorySeries = {
  id: string
  title: string
  slug: string
  cover?: string | null
  type?: string | null
  status?: string | null
  label?: string | null
}

type HistoryChapter = {
  id: string
  chapterNumber: number | string
  title?: string | null
  contentType?: string | null
}

type ReadingHistoryItem = {
  id: string
  userId?: string
  seriesId: string
  chapterId: string
  progress?: number | null
  lastReadAt: string | Date
  series: HistorySeries
  chapter: HistoryChapter
}

type HistoryApiResponse = {
  success?: boolean
  message?: string
  data?: unknown
}

function normalizeHistory(payload: unknown): ReadingHistoryItem[] {
  const rawList: unknown[] = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object'
      ? Array.isArray((payload as HistoryApiResponse).data)
        ? ((payload as HistoryApiResponse).data as unknown[])
        : []
      : []

  const items: ReadingHistoryItem[] = []

  for (const entry of rawList) {
    if (!entry || typeof entry !== 'object') continue
    const record = entry as Partial<ReadingHistoryItem>

    if (
      typeof record.id !== 'string' ||
      typeof record.chapterId !== 'string' ||
      !record.series ||
      typeof record.series !== 'object' ||
      typeof record.series.slug !== 'string' ||
      typeof record.series.title !== 'string' ||
      !record.chapter ||
      typeof record.chapter !== 'object' ||
      record.chapter.chapterNumber === undefined ||
      !record.lastReadAt
    ) {
      continue
    }

    items.push({
      id: record.id,
      userId: typeof record.userId === 'string' ? record.userId : undefined,
      seriesId:
        typeof record.seriesId === 'string'
          ? record.seriesId
          : record.series.id || '',
      chapterId: record.chapterId,
      progress:
        typeof record.progress === 'number' && Number.isFinite(record.progress)
          ? record.progress
          : null,
      lastReadAt: record.lastReadAt,
      series: {
        id: record.series.id || '',
        title: record.series.title,
        slug: record.series.slug,
        cover:
          typeof record.series.cover === 'string' ? record.series.cover : null,
        type: typeof record.series.type === 'string' ? record.series.type : null,
        status:
          typeof record.series.status === 'string'
            ? record.series.status
            : null,
        label:
          typeof record.series.label === 'string' ? record.series.label : null,
      },
      chapter: {
        id: record.chapter.id || record.chapterId,
        chapterNumber: record.chapter.chapterNumber,
        title:
          typeof record.chapter.title === 'string'
            ? record.chapter.title
            : null,
        contentType:
          typeof record.chapter.contentType === 'string'
            ? record.chapter.contentType
            : null,
      },
    })
  }

  return items
}

function clampProgress(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)))
}

export default function HistoryPage() {
  const [history, setHistory] = useState<ReadingHistoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [clearingAll, setClearingAll] = useState(false)

  const loadHistory = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    setErrorMessage(null)

    try {
      const response = await fetch('/api/history', {
        method: 'GET',
        cache: 'no-store',
        signal,
      })

      if (signal?.aborted) return

      let payload: HistoryApiResponse | null = null
      try {
        payload = (await response.json()) as HistoryApiResponse
      } catch {
        payload = null
      }

      if (!response.ok || payload?.success === false) {
        setErrorMessage(
          payload?.message || 'Gagal memuat riwayat membaca.'
        )
        return
      }

      setHistory(normalizeHistory(payload))
    } catch (error) {
      if ((error as { name?: string })?.name === 'AbortError') return
      setErrorMessage('Terjadi kesalahan jaringan saat memuat riwayat membaca.')
    } finally {
      if (!signal?.aborted) {
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    loadHistory(controller.signal)

    return () => {
      controller.abort()
    }
  }, [loadHistory])

  const isAnyDeleting = clearingAll || deletingId !== null

  const clearHistory = async () => {
    if (isAnyDeleting) return
    if (!confirm('Hapus semua riwayat?')) return

    setClearingAll(true)
    setFeedback(null)

    try {
      const response = await fetch('/api/history?all=true', {
        method: 'DELETE',
      })

      let payload: { success?: boolean; message?: string } | null = null
      try {
        payload = (await response.json()) as {
          success?: boolean
          message?: string
        }
      } catch {
        payload = null
      }

      if (!response.ok || payload?.success === false) {
        setFeedback({
          type: 'error',
          message: payload?.message || 'Gagal menghapus semua riwayat.',
        })
        return
      }

      setHistory([])
      setFeedback({
        type: 'success',
        message: payload?.message || 'Seluruh riwayat berhasil dihapus.',
      })
    } catch {
      setFeedback({
        type: 'error',
        message: 'Terjadi kesalahan jaringan saat menghapus riwayat.',
      })
    } finally {
      setClearingAll(false)
    }
  }

  const removeItem = async (id: string) => {
    if (!id || isAnyDeleting) return

    setDeletingId(id)
    setFeedback(null)

    try {
      const response = await fetch(
        `/api/history?id=${encodeURIComponent(id)}`,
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

      if (!response.ok || payload?.success === false) {
        setFeedback({
          type: 'error',
          message: payload?.message || 'Gagal menghapus item riwayat.',
        })
        return
      }

      setHistory((prev) => prev.filter((h) => h.id !== id))
      setFeedback({
        type: 'success',
        message: payload?.message || 'Riwayat berhasil dihapus.',
      })
    } catch {
      setFeedback({
        type: 'error',
        message: 'Terjadi kesalahan jaringan saat menghapus riwayat.',
      })
    } finally {
      setDeletingId(null)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#211923] px-3 py-5 text-white sm:px-5">
        <div className="flex justify-center py-12">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-rose-200/20 border-t-rose-200" />
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#211923] px-3 py-5 text-white sm:px-5">
      <div className="mx-auto mb-4 flex max-w-5xl items-center justify-between gap-3">
        <h1 className="font-[Cambria,Georgia,serif] text-xl font-bold tracking-tight sm:text-2xl">Riwayat Membaca</h1>
        {history.length > 0 && (
          <button
            type="button"
            onClick={clearHistory}
            disabled={isAnyDeleting}
            className="rounded-xl border border-red-300/20 bg-red-400/10 px-3 py-2 text-xs font-semibold text-red-200 transition hover:bg-red-400/15 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {clearingAll ? 'Menghapus...' : 'Hapus Semua'}
          </button>
        )}
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`mx-auto mb-4 max-w-5xl rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
              : 'border-red-400/30 bg-red-500/10 text-red-200'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {errorMessage ? (
        <div className="mx-auto max-w-5xl rounded-xl border border-rose-100/10 bg-white/[0.04] p-6 text-center backdrop-blur-md">
          <p className="text-red-300 text-sm mb-4">{errorMessage}</p>
          <button
            type="button"
            onClick={() => loadHistory()}
            className="rounded-xl border border-rose-100/15 bg-white/[0.06] px-4 py-2 text-sm text-rose-100 transition hover:bg-white/10"
          >
            Coba Lagi
          </button>
        </div>
      ) : history.length === 0 ? (
        <div className="mx-auto max-w-5xl rounded-2xl border border-rose-100/10 bg-white/[0.03] py-8 text-center">
          <p className="text-white/45">Belum ada riwayat membaca</p>
        </div>
      ) : (
        <div className="mx-auto max-w-5xl space-y-3">
          {history.map((item) => {
            const isDeletingThis = deletingId === item.id
            const hasProgress =
              typeof item.progress === 'number' && Number.isFinite(item.progress)
            const displayProgress = hasProgress
              ? clampProgress(item.progress as number)
              : null

            return (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-rose-100/10 bg-white/[0.04] p-3 shadow-sm shadow-black/10 backdrop-blur-md sm:p-3"
              >
                <Link
                  href={`/reader/${item.series.slug}/${item.chapterId}`}
                  className="flex-1 flex items-center space-x-4 min-w-0"
                >
                  <div className="w-16 h-20 rounded-lg overflow-hidden shrink-0">
                    <img
                      src={item.series.cover || '/images/placeholder-cover.jpg'}
                      alt={item.series.title}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-medium truncate">{item.series.title}</h3>
                    <p className="text-sm text-white/45 truncate">
                      Chapter {item.chapter.chapterNumber}
                      {item.chapter.title && ` - ${item.chapter.title}`}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1">
                      <p className="text-xs text-white/35">
                        {new Date(item.lastReadAt).toLocaleDateString()}
                      </p>
                      {displayProgress !== null && (
                        <div className="flex min-w-24 items-center gap-2">
                          <div
                            role="progressbar"
                            aria-label={`Progres membaca ${item.series.title}`}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={displayProgress}
                            className="h-1.5 w-14 overflow-hidden rounded-full bg-rose-100/10"
                          >
                            <div
                              className="h-full rounded-full bg-rose-200"
                              style={{ width: `${displayProgress}%` }}
                            />
                          </div>
                          <span className="text-xs font-medium tabular-nums text-rose-200">
                            {displayProgress}%
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </Link>
                <button
                  type="button"
                  onClick={() => removeItem(item.id)}
                  disabled={isAnyDeleting}
                  aria-label={`Hapus riwayat ${item.series.title}`}
                  className="ml-2 shrink-0 rounded-xl p-2 text-white/45 transition-colors hover:bg-red-400/10 hover:text-red-200 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
