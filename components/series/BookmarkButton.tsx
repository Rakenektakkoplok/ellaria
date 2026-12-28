
'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { Bookmark, Loader2 } from 'lucide-react'

type BookmarkButtonProps = {
  seriesId: string
}

type BookmarkItem = {
  id?: string
  seriesId?: string
  series?: {
    id?: string
  } | null
}

type BookmarksResponse = {
  success?: boolean
  data?: unknown
}

export default function BookmarkButton({ seriesId }: BookmarkButtonProps) {
  const [isBookmarked, setIsBookmarked] = useState(false)
  const [isChecking, setIsChecking] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)

  const checkBookmarkStatus = useCallback(
    async (signal?: AbortSignal) => {
      if (!seriesId) {
        setIsChecking(false)
        return
      }

      setIsChecking(true)

      try {
        const response = await fetch('/api/bookmarks', {
          method: 'GET',
          cache: 'no-store',
          signal,
        })

        if (signal?.aborted) return

        if (response.status === 401) {
          setIsBookmarked(false)
          return
        }

        if (!response.ok) return

        const payload: BookmarksResponse | null = await response
          .json()
          .catch(() => null)

        if (signal?.aborted) return

        const list = Array.isArray(payload?.data) ? payload.data : []

        const matched = list.some((entry) => {
          if (!entry || typeof entry !== 'object') return false

          const item = entry as BookmarkItem

          return (
            item.seriesId === seriesId ||
            item.series?.id === seriesId
          )
        })

        setIsBookmarked(matched)
      } catch (error) {
        if ((error as { name?: string })?.name === 'AbortError') return
      } finally {
        if (!signal?.aborted) {
          setIsChecking(false)
        }
      }
    },
    [seriesId]
  )

  useEffect(() => {
    const controller = new AbortController()

    checkBookmarkStatus(controller.signal)

    return () => controller.abort()
  }, [checkBookmarkStatus])

  async function handleToggleBookmark() {
    if (isChecking || isSubmitting || !seriesId) return

    setIsSubmitting(true)
    setFeedback(null)

    try {
      const targetBookmarked = !isBookmarked

      const response = targetBookmarked
        ? await fetch('/api/bookmarks', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ seriesId }),
          })
        : await fetch(
            `/api/bookmarks?seriesId=${encodeURIComponent(seriesId)}`,
            {
              method: 'DELETE',
            }
          )

      let payload: { message?: string; created?: boolean; deleted?: number } | null = null

      try {
        payload = await response.json()
      } catch {
        payload = null
      }

      if (response.status === 401) {
        setFeedback({
          type: 'error',
          message:
            payload?.message ||
            'Silakan login terlebih dahulu untuk menyimpan atau menghapus bookmark.',
        })
        return
      }

      if (!response.ok) {
        setFeedback({
          type: 'error',
          message:
            payload?.message ||
            (targetBookmarked
              ? 'Gagal menambahkan bookmark.'
              : 'Gagal menghapus bookmark.'),
        })
        return
      }

      setIsBookmarked(targetBookmarked)
      const countDelta = targetBookmarked
        ? (payload?.created ? 1 : 0)
        : -Math.max(0, payload?.deleted ?? 0)
      if (countDelta !== 0) {
        window.dispatchEvent(new CustomEvent('ellaria:bookmark-change', {
          detail: { seriesId, delta: countDelta },
        }))
      }

      setFeedback({
        type: 'success',
        message:
          payload?.message ||
          (targetBookmarked
            ? 'Karya berhasil ditambahkan ke bookmark.'
            : 'Karya berhasil dihapus dari bookmark.'),
      })
    } catch {
      setFeedback({
        type: 'error',
        message: 'Terjadi kesalahan jaringan saat memperbarui bookmark.',
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const isBusy = isChecking || isSubmitting

  return (
    <div className="w-full">
      <button
        type="button"
        onClick={handleToggleBookmark}
        disabled={isBusy}
        aria-pressed={isBookmarked}
        aria-busy={isBusy}
        className={`flex h-10 w-full items-center justify-center gap-2 rounded-xl border px-4 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e7a9c6] disabled:cursor-not-allowed disabled:opacity-60 ${
          isBookmarked
            ? 'border-[#e7a9c6]/50 bg-[#e7a9c6]/15 text-[#fff0f5] hover:bg-[#e7a9c6]/20'
            : 'border-[#c9aab8]/15 bg-[#382c39]/65 text-[#e0cbd5] hover:border-[#e7a9c6]/40 hover:bg-[#493b49]/80 hover:text-white'
        }`}
      >
        {isBusy ? (
          <Loader2
            className="h-4 w-4 animate-spin text-[#e7a9c6]"
            aria-hidden="true"
          />
        ) : (
          <Bookmark
            className={`h-4 w-4 ${
              isBookmarked ? 'fill-current text-[#e7a9c6]' : ''
            }`}
            aria-hidden="true"
          />
        )}

        <span>
          {isChecking
            ? 'Memeriksa...'
            : isSubmitting
              ? 'Menyimpan...'
              : isBookmarked
                ? 'Hapus Bookmark'
                : 'Bookmark'}
        </span>
      </button>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`mt-2 rounded-xl border px-3 py-2 text-xs leading-5 ${
            feedback.type === 'success'
              ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
              : 'border-red-400/30 bg-red-500/10 text-red-200'
          }`}
        >
          {feedback.message}
        </div>
      )}
    </div>
  )
}
    
