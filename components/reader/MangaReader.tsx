'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Sun, BookOpen, ArrowUpDown, ChevronLeft, ChevronRight, List, Settings2, Flag, Maximize2, Play, Pause, X } from 'lucide-react'

type MangaReaderProps = {
  seriesId: string
  chapterId: string
  title?: string
  images?: Array<{ url: string; width?: number | null; height?: number | null }>
  coinPrice?: number
  backHref?: string
  previousChapterHref?: string | null
  nextChapterHref?: string | null
}

type ChapterRequestState = {
  isInFlight: boolean
  isKeepaliveInFlight: boolean
  isExiting: boolean
  queued: {
    progress: number
    force: boolean
  } | null
  maxProgress: number
  lastConfirmedProgress: number | null
}

function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, Math.round(value)))
}

function makeChapterKey(sId: string, cId: string): string {
  return `${sId}::${cId}`
}

function ReaderPageImage({
  src,
  alt,
  width,
  height,
  loading = 'lazy',
  fetchPriority = 'auto',
  brightness = 100,
  pageIndex,
  paged = false,
}: {
  src: string
  alt: string
  width?: number | null
  height?: number | null
  loading?: 'eager' | 'lazy'
  fetchPriority?: 'high' | 'low' | 'auto'
  brightness?: number
  pageIndex?: number
  paged?: boolean
}) {
  const [failed, setFailed] = useState(false)
  const [retryKey, setRetryKey] = useState(0)
  const ratio = width && height ? `${width} / ${height}` : undefined

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={`${alt} — gambar tidak dapat dimuat`}
        data-reader-page-index={pageIndex}
        style={ratio ? { aspectRatio: ratio } : undefined}
        className="mx-auto flex min-h-40 w-full flex-col items-center justify-center gap-3 border-y border-slate-100/10 bg-[#34496f] px-4 text-center text-xs text-slate-100/55"
      >
        <span>Halaman ini gagal dimuat.</span>
        <button
          type="button"
          onClick={() => {
            setFailed(false)
            setRetryKey((value) => value + 1)
          }}
          className="rounded-lg border border-slate-100/20 px-3 py-2 text-slate-100 transition hover:bg-slate-100/10"
        >
          Coba muat ulang gambar
        </button>
      </div>
    )
  }

  return (
    <img
      key={retryKey}
      src={src}
      alt={alt}
      loading={loading}
      fetchPriority={fetchPriority}
      decoding="async"
      data-reader-page-index={pageIndex}
      width={width ?? undefined}
      height={height ?? undefined}
      onError={() => setFailed(true)}
      style={{
        ...(ratio ? { aspectRatio: ratio } : {}),
        filter: `brightness(${brightness}%)`,
      }}
      className={'mx-auto block h-auto w-full max-w-full object-contain ' + (paged ? 'max-h-[calc(100dvh-140px)] max-w-4xl' : '')}
    />
  )
}

export default function MangaReader({
  seriesId,
  chapterId,
  title = 'Chapter',
  images = [],
  coinPrice = 0,
  backHref = '/discover',
  previousChapterHref = null,
  nextChapterHref = null,
}: MangaReaderProps) {
  const [brightness, setBrightness] = useState(100)
  const [viewMode, setViewMode] = useState<'scroll' | 'paged'>(
    'scroll'
  )
  const [currentPage, setCurrentPage] = useState(0)
  const [loading, setLoading] = useState(true)
  const [controlsVisible, setControlsVisible] = useState(true)
  const [activePanel, setActivePanel] = useState<'brightness' | 'mode' | 'scroll' | 'chapters' | 'more' | null>(null)
  const [autoScroll, setAutoScroll] = useState(false)
  const [autoScrollSpeed, setAutoScrollSpeed] = useState(1)

  const scrollContentRef = useRef<HTMLDivElement | null>(null)
  const restoredChapterRef = useRef<string | null>(null)
  const touchStartXRef = useRef<number | null>(null)
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  )
  const activeSeriesIdRef = useRef<string>(seriesId)
  const activeChapterIdRef = useRef<string>(chapterId)
  const isPageExitingRef = useRef<boolean>(false)
  const chapterStatesRef = useRef<Map<string, ChapterRequestState>>(
  new Map()
)
  const dispatchSaveRef = useRef<
    (
      targetSeriesId: string,
      targetChapterId: string,
      progressValue: number,
      force: boolean
    ) => void
  >(() => {})

  const getOrCreateChapterState = useCallback(
    (key: string): ChapterRequestState => {
      let state = chapterStatesRef.current.get(key)
      if (!state) {
        state = {
          isInFlight: false,
          isKeepaliveInFlight: false,
          isExiting: false,
          queued: null,
          maxProgress: 0,
          lastConfirmedProgress: null,
        }
        chapterStatesRef.current.set(key, state)
      }
      return state
    },
    []
  )

  const clearPendingTimer = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
  }, [])

  const fireKeepaliveFetch = useCallback(
    (
      targetSeriesId: string,
      targetChapterId: string,
      progressToSend: number,
      state: ChapterRequestState
    ) => {
      if (!targetSeriesId || !targetChapterId) return

      const clampedProgress = Math.max(
        state.maxProgress,
        clampProgress(progressToSend)
      )
      state.maxProgress = clampedProgress

      if (state.isInFlight || state.isKeepaliveInFlight) {
        state.queued = {
          progress: Math.max(state.queued?.progress ?? 0, clampedProgress),
          force: true,
        }
        return
      }

      if (
        state.lastConfirmedProgress !== null &&
        state.lastConfirmedProgress >= clampedProgress &&
        !state.queued
      ) {
        return
      }

      state.isKeepaliveInFlight = true
      let didSucceed = false

      const drainQueuedAfterKeepalive = () => {
        const next = state.queued
        if (!next || state.isInFlight || state.isKeepaliveInFlight) return

        const queuedProgress = Math.max(state.maxProgress, next.progress)
        state.maxProgress = queuedProgress
        state.queued = null

        if (
          queuedProgress <= 0 &&
          state.lastConfirmedProgress === null &&
          !next.force
        ) {
          return
        }

        if (
          state.lastConfirmedProgress !== null &&
          queuedProgress < state.lastConfirmedProgress &&
          !next.force
        ) {
          return
        }

        if (
          !next.force &&
          state.lastConfirmedProgress !== null &&
          state.lastConfirmedProgress >= queuedProgress
        ) {
          return
        }

        if (state.isExiting) {
  if (didSucceed && queuedProgress <= clampedProgress) {
    return
  }
}
dispatchSaveRef.current(
  targetSeriesId,
  targetChapterId,
  queuedProgress,
  next.force
)
      }

      try {
        fetch('/api/history', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            seriesId: targetSeriesId,
            chapterId: targetChapterId,
            progress: clampedProgress,
          }),
          keepalive: true,
        })
          .then((res: Response) => {
            if (res.ok) {
              didSucceed = true
              state.lastConfirmedProgress = Math.max(
                state.lastConfirmedProgress ?? 0,
                clampedProgress
              )
            }
          })
          .catch(() => {
            // Abaikan kegagalan pencatatan riwayat agar tidak mengganggu pembacaan
          })
          .finally(() => {
            state.isKeepaliveInFlight = false
            drainQueuedAfterKeepalive()
          })
      } catch {
        state.isKeepaliveInFlight = false
        drainQueuedAfterKeepalive()
      }
    },
    []
  )

  const dispatchSave = useCallback(
    function runDispatch(
      targetSeriesId: string,
      targetChapterId: string,
      progressValue: number,
      force: boolean
    ) {
      if (!targetSeriesId || !targetChapterId) return

      const key = makeChapterKey(targetSeriesId, targetChapterId)
      const state = getOrCreateChapterState(key)

      const effectiveProgress = Math.max(
        state.maxProgress,
        clampProgress(progressValue)
      )
      state.maxProgress = effectiveProgress

      if (state.isInFlight || state.isKeepaliveInFlight) {
        const existing = state.queued
        state.queued = {
          progress: existing
            ? Math.max(existing.progress, effectiveProgress)
            : effectiveProgress,
          force: Boolean(existing?.force || force),
        }
        return
      }

      if (
        effectiveProgress <= 0 &&
        state.lastConfirmedProgress === null &&
        !force
      ) {
        if (state.queued) {
          const next = state.queued
          state.queued = null
          runDispatch(targetSeriesId, targetChapterId, next.progress, next.force)
        }
        return
      }

      if (
        state.lastConfirmedProgress !== null &&
        effectiveProgress < state.lastConfirmedProgress &&
        !force
      ) {
        if (state.queued) {
          const next = state.queued
          state.queued = null
          runDispatch(targetSeriesId, targetChapterId, next.progress, next.force)
        }
        return
      }

      if (!force && state.lastConfirmedProgress === effectiveProgress) {
        if (state.queued) {
          const next = state.queued
          state.queued = null
          runDispatch(targetSeriesId, targetChapterId, next.progress, next.force)
        }
        return
      }

      if (state.isExiting) {
        fireKeepaliveFetch(
          targetSeriesId,
          targetChapterId,
          effectiveProgress,
          state
        )
        return
      }

      state.isInFlight = true

      fetch('/api/history', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          seriesId: targetSeriesId,
          chapterId: targetChapterId,
          progress: effectiveProgress,
        }),
      })
        .then((res: Response) => {
          if (res.ok) {
            state.lastConfirmedProgress = Math.max(
              state.lastConfirmedProgress ?? 0,
              effectiveProgress
            )
          }
        })
        .catch(() => {
          // Abaikan kegagalan pencatatan riwayat
        })
        .finally(() => {
          state.isInFlight = false

          const next = state.queued
          if (next && !state.isKeepaliveInFlight) {
            state.queued = null
            if (state.isExiting) {
              fireKeepaliveFetch(
                targetSeriesId,
                targetChapterId,
                next.progress,
                state
              )
            } else {
              runDispatch(
                targetSeriesId,
                targetChapterId,
                next.progress,
                next.force
              )
            }
          }
        })
    },
    [getOrCreateChapterState, fireKeepaliveFetch]
  )

  useEffect(() => {
    dispatchSaveRef.current = dispatchSave
  }, [dispatchSave])

  const sendProgress = useCallback(
    (
      progressValue: number,
      options?: { keepalive?: boolean; force?: boolean },
      explicitTarget?: { seriesId: string; chapterId: string }
    ) => {
      const targetSeriesId = explicitTarget?.seriesId ?? seriesId
      const targetChapterId = explicitTarget?.chapterId ?? chapterId

      if (!targetSeriesId || !targetChapterId) return
      if (
        activeSeriesIdRef.current !== targetSeriesId ||
        activeChapterIdRef.current !== targetChapterId
      ) {
        return
      }

      const key = makeChapterKey(targetSeriesId, targetChapterId)
      const state = getOrCreateChapterState(key)

      const effectiveProgress = Math.max(
        state.maxProgress,
        clampProgress(progressValue)
      )
      state.maxProgress = effectiveProgress

      if (
        effectiveProgress <= 0 &&
        state.lastConfirmedProgress === null &&
        !options?.force &&
        !options?.keepalive &&
        !isPageExitingRef.current
      ) {
        return
      }

      if (
        state.lastConfirmedProgress !== null &&
        effectiveProgress < state.lastConfirmedProgress &&
        !options?.force &&
        !options?.keepalive &&
        !isPageExitingRef.current
      ) {
        return
      }

      if (options?.keepalive || isPageExitingRef.current) {
        if (
          !options?.force &&
          !isPageExitingRef.current &&
          state.lastConfirmedProgress === effectiveProgress
        ) {
          return
        }

        if (state.isInFlight || state.isKeepaliveInFlight) {
          state.queued = {
            progress: Math.max(state.queued?.progress ?? 0, effectiveProgress),
            force: Boolean(
              state.queued?.force || options?.force || isPageExitingRef.current
            ),
          }
          return
        }

        fireKeepaliveFetch(
          targetSeriesId,
          targetChapterId,
          effectiveProgress,
          state
        )
        return
      }

      dispatchSave(
        targetSeriesId,
        targetChapterId,
        effectiveProgress,
        Boolean(options?.force)
      )
    },
    [
      seriesId,
      chapterId,
      getOrCreateChapterState,
      fireKeepaliveFetch,
      dispatchSave,
    ]
  )

  const scheduleProgressSave = useCallback(
    (progressValue: number, delayMs = 600, force = false) => {
      if (!seriesId || !chapterId || isPageExitingRef.current) return

      const scheduledSeriesId = seriesId
      const scheduledChapterId = chapterId
      const key = makeChapterKey(scheduledSeriesId, scheduledChapterId)
      const state = getOrCreateChapterState(key)

      const clampedInput = clampProgress(progressValue)
      const effectiveProgress = Math.max(state.maxProgress, clampedInput)
      state.maxProgress = effectiveProgress

      if (
        effectiveProgress <= 0 &&
        state.lastConfirmedProgress === null &&
        !force
      ) {
        return
      }

      if (
        state.lastConfirmedProgress !== null &&
        effectiveProgress < state.lastConfirmedProgress &&
        !force
      ) {
        return
      }

      clearPendingTimer()

      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null
        if (
          isPageExitingRef.current ||
          activeSeriesIdRef.current !== scheduledSeriesId ||
          activeChapterIdRef.current !== scheduledChapterId
        ) {
          return
        }
        const latestState = getOrCreateChapterState(key)
        if (
          latestState.maxProgress <= 0 &&
          latestState.lastConfirmedProgress === null &&
          !force
        ) {
          return
        }
        sendProgress(
          latestState.maxProgress,
          { force },
          { seriesId: scheduledSeriesId, chapterId: scheduledChapterId }
        )
      }, delayMs)
    },
    [seriesId, chapterId, getOrCreateChapterState, clearPendingTimer, sendProgress]
  )

  const computeScrollProgress = useCallback((): number => {
    const key = makeChapterKey(seriesId, chapterId)
    const fallback = chapterStatesRef.current.get(key)?.maxProgress ?? 0

    if (typeof window === 'undefined') return fallback
    if (images.length === 0) return fallback

    const scrollEl = scrollContentRef.current
    if (!scrollEl) return fallback

    const rect = scrollEl.getBoundingClientRect()
    const contentTop = rect.top + window.scrollY
    const contentHeight = scrollEl.scrollHeight || scrollEl.offsetHeight
    const viewportHeight = window.innerHeight || 0

    if (contentHeight <= 0 || viewportHeight <= 0) {
      return fallback
    }

    const scrollableDistance = Math.max(0, contentHeight - viewportHeight)

    if (scrollableDistance === 0) {
      const visibleTop = Math.max(rect.top, 0)
      const visibleBottom = Math.min(rect.bottom, viewportHeight)
      const visibleHeight = Math.max(0, visibleBottom - visibleTop)
      return Math.max(
        fallback,
        clampProgress((visibleHeight / contentHeight) * 100)
      )
    }

    const rawOffset = window.scrollY - contentTop
    const clampedOffset = Math.max(0, Math.min(rawOffset, scrollableDistance))
    return Math.max(
      fallback,
      clampProgress((clampedOffset / scrollableDistance) * 100)
    )
  }, [seriesId, chapterId, images.length])

  useEffect(() => {
    const key = makeChapterKey(seriesId, chapterId)
    if (!seriesId || !chapterId || loading || restoredChapterRef.current === key) return

    restoredChapterRef.current = key
    let cancelled = false

    const restorePosition = async () => {
      try {
        const response = await fetch(
          `/api/history?seriesId=${encodeURIComponent(seriesId)}&chapterId=${encodeURIComponent(chapterId)}`,
          { cache: 'no-store' }
        )
        if (!response.ok) return

        const result = await response.json()
        const progress = clampProgress(Number(result?.data?.progress ?? 0))
        if (cancelled || progress <= 0) return

        const state = getOrCreateChapterState(key)
        state.maxProgress = Math.max(state.maxProgress, progress)

        await new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        })
        if (cancelled) return

        if (viewMode === 'paged' && images.length > 0) {
          setCurrentPage(
            Math.min(
              images.length - 1,
              Math.max(0, Math.ceil((progress / 100) * images.length) - 1)
            )
          )
          return
        }

        const element = scrollContentRef.current
        if (!element) return

        const rect = element.getBoundingClientRect()
        const contentTop = rect.top + window.scrollY
        const scrollableDistance = Math.max(
          0,
          element.scrollHeight - window.innerHeight
        )
        const target = contentTop + scrollableDistance * (progress / 100)
        window.scrollTo({ top: target, behavior: 'auto' })
      } catch {
        // Pemulihan posisi bersifat tambahan; reader tetap bisa digunakan.
      }
    }

    void restorePosition()
    return () => {
      cancelled = true
    }
  }, [seriesId, chapterId, loading, viewMode, getOrCreateChapterState])

  const computePagedProgress = useCallback((): number => {
    const key = makeChapterKey(seriesId, chapterId)
    const fallback = chapterStatesRef.current.get(key)?.maxProgress ?? 0
    if (images.length === 0) return fallback
    return Math.max(
      fallback,
      clampProgress(((currentPage + 1) / images.length) * 100)
    )
  }, [seriesId, chapterId, currentPage, images.length])

  useEffect(() => {
    const prevSeriesId = activeSeriesIdRef.current
    const prevChapterId = activeChapterIdRef.current
    const hasChapterChanged =
      prevSeriesId !== seriesId || prevChapterId !== chapterId

    activeSeriesIdRef.current = seriesId
    activeChapterIdRef.current = chapterId
    clearPendingTimer()

    if (hasChapterChanged) {
  isPageExitingRef.current = false

  if (prevSeriesId && prevChapterId) {
    const prevState = chapterStatesRef.current.get(
      makeChapterKey(prevSeriesId, prevChapterId)
    )

    if (prevState) {
      const pendingProgress = Math.max(
        prevState.maxProgress,
        prevState.queued?.progress ?? 0
      )

      const pendingForce = Boolean(prevState.queued?.force)
      const alreadyConfirmed = prevState.lastConfirmedProgress ?? 0

      if (pendingProgress > alreadyConfirmed || prevState.queued) {
        prevState.queued = {
          progress: pendingProgress,
          force: pendingForce,
        }

        if (
          !prevState.isInFlight &&
          !prevState.isKeepaliveInFlight
        ) {
          prevState.queued = null

          dispatchSaveRef.current(
            prevSeriesId,
            prevChapterId,
            pendingProgress,
            pendingForce
          )
        }
      }
    }
  }
}

    setCurrentPage(0)
    setLoading(false)

    return () => {
      clearPendingTimer()
    }
  }, [seriesId, chapterId, clearPendingTimer])

  useEffect(() => {
    if (!seriesId || !chapterId || loading || isPageExitingRef.current) return

    if (viewMode === 'paged') {
      const pagedProgress = computePagedProgress()
      if (pagedProgress > 0) {
        scheduleProgressSave(pagedProgress, 300, true)
      }
      return
    }

    let rafId: number | null = null
    let hasUserInteractedOrScrolled = false

    const evaluateScroll = (allowInitialSave: boolean) => {
      if (isPageExitingRef.current) return
      const scrollProgress = computeScrollProgress()
      if (scrollProgress <= 0 && !allowInitialSave) {
        return
      }
      if (scrollProgress <= 0) {
        return
      }
      scheduleProgressSave(scrollProgress, allowInitialSave ? 250 : 600, false)
    }

    const handleScrollOrResize = () => {
      if (rafId !== null || isPageExitingRef.current) return
      hasUserInteractedOrScrolled = true
      rafId = window.requestAnimationFrame(() => {
        rafId = null
        evaluateScroll(hasUserInteractedOrScrolled)
      })
    }

    const scrollEl = scrollContentRef.current
    const imgs = scrollEl ? Array.from(scrollEl.querySelectorAll('img')) : []
    const handleImageLoad = () => {
      handleScrollOrResize()
    }

    imgs.forEach((img: HTMLImageElement) => {
      if (!img.complete) {
        img.addEventListener('load', handleImageLoad, { passive: true })
      }
    })

    const initialProgress = computeScrollProgress()
    if (initialProgress > 0) {
      scheduleProgressSave(initialProgress, 300, false)
    }

    window.addEventListener('scroll', handleScrollOrResize, { passive: true })
    window.addEventListener('resize', handleScrollOrResize, { passive: true })

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
      }
      imgs.forEach((img: HTMLImageElement) => {
        img.removeEventListener('load', handleImageLoad)
      })
      window.removeEventListener('scroll', handleScrollOrResize)
      window.removeEventListener('resize', handleScrollOrResize)
    }
  }, [
    seriesId,
    chapterId,
    loading,
    viewMode,
    computePagedProgress,
    computeScrollProgress,
    scheduleProgressSave,
  ])

  useEffect(() => {
    if (!seriesId || !chapterId) return

    const targetSeriesId = seriesId
    const targetChapterId = chapterId

    const flushLatestProgress = (markingExit: boolean) => {
      if (
        activeSeriesIdRef.current !== targetSeriesId ||
        activeChapterIdRef.current !== targetChapterId
      ) {
        return
      }

      if (markingExit) {
        isPageExitingRef.current = true
      }

      clearPendingTimer()

      const key = makeChapterKey(targetSeriesId, targetChapterId)
      const state = getOrCreateChapterState(key)
      if (markingExit) {
      state.isExiting = true
      }
      
      const computedNow =
        viewMode === 'scroll' && !loading
          ? computeScrollProgress()
          : viewMode === 'paged' && !loading
            ? computePagedProgress()
            : state.maxProgress

      const queuedProgress = state.queued?.progress ?? 0
      const currentValue = Math.max(
        state.maxProgress,
        queuedProgress,
        computedNow
      )
      state.maxProgress = currentValue

      if (
        currentValue <= 0 &&
        state.lastConfirmedProgress === null &&
        !state.queued
      ) {
        return
      }

      if (state.isInFlight || state.isKeepaliveInFlight) {
        const mergedForce = Boolean(state.queued?.force || markingExit)
        const mergedProgress = Math.max(
          state.queued?.progress ?? 0,
          currentValue
        )
        state.queued = {
          progress: mergedProgress,
          force: mergedForce,
        }
        return
      }

      if (
        state.lastConfirmedProgress !== null &&
        state.lastConfirmedProgress >= currentValue &&
        !state.queued
      ) {
        return
      }

      state.queued = null
      fireKeepaliveFetch(
        targetSeriesId,
        targetChapterId,
        currentValue,
        state
      )
    }

    const handlePageHide = () => {
      flushLatestProgress(true)
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushLatestProgress(true)
      } else if (document.visibilityState === 'visible') {
  isPageExitingRef.current = false

  const key = makeChapterKey(targetSeriesId, targetChapterId)
  const state = chapterStatesRef.current.get(key)

  if (state) {
    state.isExiting = false
  }
}
    }

    window.addEventListener('pagehide', handlePageHide)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      window.removeEventListener('pagehide', handlePageHide)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [
    seriesId,
    chapterId,
    viewMode,
    loading,
    clearPendingTimer,
    getOrCreateChapterState,
    computeScrollProgress,
    computePagedProgress,
    fireKeepaliveFetch,
  ])

  function handleSelectScrollMode() {
    if (viewMode === 'scroll') return
    const key = makeChapterKey(seriesId, chapterId)
    const state = getOrCreateChapterState(key)
    const currentPagedValue = computePagedProgress()
    state.maxProgress = Math.max(state.maxProgress, currentPagedValue)
    setViewMode('scroll')
  }

  function handleSelectPagedMode() {
    if (viewMode === 'paged') return
    const key = makeChapterKey(seriesId, chapterId)
    const state = getOrCreateChapterState(key)
    const currentScrollValue = computeScrollProgress()
    state.maxProgress = Math.max(state.maxProgress, currentScrollValue)
    if (images.length > 0 && state.maxProgress > 0) {
      setCurrentPage(
        Math.min(
          images.length - 1,
          Math.max(0, Math.ceil((state.maxProgress / 100) * images.length) - 1)
        )
      )
    }
    setViewMode('paged')
  }

  function nextPage() {
    setCurrentPage((current: number) =>
      Math.min(current + 1, images.length - 1)
    )
  }

  function previousPage() {
    setCurrentPage((current: number) =>
      Math.max(current - 1, 0)
    )
  }

  function handlePagedTouchStart(event: React.TouchEvent<HTMLDivElement>) {
    touchStartXRef.current = event.changedTouches[0]?.clientX ?? null
  }

  function handlePagedTouchEnd(event: React.TouchEvent<HTMLDivElement>) {
    const startX = touchStartXRef.current
    touchStartXRef.current = null
    if (startX === null) return

    const endX = event.changedTouches[0]?.clientX
    if (typeof endX !== 'number') return

    const distance = endX - startX
    if (Math.abs(distance) < 48) return

    if (distance < 0) nextPage()
    else previousPage()
  }

  useEffect(() => {
    if (!controlsVisible || loading || activePanel) return

    let timer: ReturnType<typeof setTimeout>
    const hideControls = () => setControlsVisible(false)
    const resetTimer = () => {
      clearTimeout(timer)
      timer = setTimeout(hideControls, 4200)
    }

    resetTimer()
    window.addEventListener('scroll', resetTimer, { passive: true })
    window.addEventListener('pointermove', resetTimer, { passive: true })
    window.addEventListener('touchstart', resetTimer, { passive: true })
    window.addEventListener('keydown', resetTimer)

    return () => {
      clearTimeout(timer)
      window.removeEventListener('scroll', resetTimer)
      window.removeEventListener('pointermove', resetTimer)
      window.removeEventListener('touchstart', resetTimer)
      window.removeEventListener('keydown', resetTimer)
    }
  }, [controlsVisible, loading, activePanel])

  useEffect(() => {
    if (!autoScroll || viewMode !== 'scroll') return
    const timer = window.setInterval(() => {
      window.scrollBy({ top: autoScrollSpeed, behavior: 'auto' })
    }, 24)
    return () => window.clearInterval(timer)
  }, [autoScroll, autoScrollSpeed, viewMode])

  useEffect(() => {
    if (!controlsVisible) setActivePanel(null)
  }, [controlsVisible])

  useEffect(() => {
    if (viewMode !== 'paged' || images.length === 0) return

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      ) return

      if (event.key === 'ArrowRight' || event.key === 'PageDown') {
        event.preventDefault()
        setCurrentPage((current) => Math.min(current + 1, images.length - 1))
      } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault()
        setCurrentPage((current) => Math.max(current - 1, 0))
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [viewMode, images.length])

  useEffect(() => {
    if (viewMode !== 'scroll' || images.length === 0) return
    const container = scrollContentRef.current
    if (!container || typeof IntersectionObserver === 'undefined') return

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const index = Number((entry.target as HTMLElement).dataset.readerPageIndex)
        for (let next = index; next < Math.min(images.length, index + 3); next += 1) {
          const image = container.querySelector<HTMLImageElement>(`img[data-reader-page-index="${next}"]`)
          if (image) image.loading = 'eager'
        }
        observer.unobserve(entry.target)
      }
    }, { rootMargin: '1400px 0px', threshold: 0.01 })

    container.querySelectorAll('img[data-reader-page-index]').forEach((image) => observer.observe(image))
    return () => observer.disconnect()
  }, [viewMode, images, chapterId])

  useEffect(() => {
    if (viewMode !== 'paged' || images.length === 0) return
    const warmImage = (index: number) => {
      if (index < 0 || index >= images.length) return
      const preload = new window.Image()
      preload.decoding = 'async'
      preload.src = images[index].url
      if (typeof preload.decode === 'function') void preload.decode().catch(() => undefined)
    }
    warmImage(currentPage + 1)
    warmImage(currentPage + 2)
    warmImage(currentPage - 1)
  }, [viewMode, currentPage, images])

  const safeCurrentPage = Math.min(
    Math.max(currentPage, 0),
    Math.max(0, images.length - 1)
  )

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#263653] text-white/55">
        Memuat chapter...
      </div>
    )
  }

  return (
    <main
      className="min-h-screen bg-[#263653] pb-20 font-times text-white selection:bg-sky-200/30"
      onClick={() => setControlsVisible((visible) => !visible)}
    >

      {/* READER HEADER */}
      {controlsVisible && (
        <header onClick={(event) => event.stopPropagation()} className="sticky top-0 z-50 border-b border-[#97A7D3]/25 bg-[#DFE6E9]/90 px-3 py-2.5 text-[#263653] shadow-[0_8px_24px_rgba(38,54,83,.10)] backdrop-blur-2xl sm:px-4">
          <div className="mx-auto flex max-w-4xl items-center gap-3">
            <Link href={backHref} aria-label="Kembali ke detail series" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#97A7D3]/40 bg-white/65 text-[#34496f]">
              <ArrowLeft size={18} />
            </Link>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{title}</p>
              <p className="text-[10px] text-[#7180a0]">{viewMode === 'scroll' ? 'Mode gulir vertikal' : `Halaman ${safeCurrentPage + 1} dari ${images.length}`}</p>
            </div>
            <Link href="/report" aria-label="Laporkan chapter" title="Laporkan chapter" className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#97A7D3]/40 bg-white/65 text-[#526895]">
              <Flag size={17} />
            </Link>
          </div>
        </header>
      )}

      {/* READER */}

      <div>

        {images.length === 0 ? (
          <div className="mx-auto flex min-h-[70vh] max-w-3xl items-center justify-center px-5 text-center text-sm text-white/45">
            Belum ada halaman chapter.
          </div>
        ) : viewMode === 'scroll' ? (

          <div ref={scrollContentRef} className="mx-auto w-full max-w-[820px] px-0 sm:px-2">

            {images.map((image, index) => (
              <ReaderPageImage
                key={`${chapterId}-${index}`}
                src={image.url}
                alt={`${title} page ${index + 1}`}
                loading={index < 2 ? 'eager' : 'lazy'}
                fetchPriority={index === 0 ? 'high' : 'auto'}
                brightness={brightness}
                width={image.width}
                height={image.height}
                pageIndex={index}
              />
            ))}

          </div>

        ) : (

          <div
            className="flex min-h-[calc(100svh-108px)] w-full items-center justify-center px-0 touch-pan-y sm:px-3"
            onTouchStart={handlePagedTouchStart}
            onTouchEnd={handlePagedTouchEnd}
            aria-label="Halaman komik. Geser ke kiri atau kanan untuk berpindah halaman."
          >

  <ReaderPageImage
    src={images[safeCurrentPage].url}
    alt={`${title} page ${safeCurrentPage + 1}`}
    loading="eager"
    fetchPriority="high"
    width={images[safeCurrentPage].width}
    height={images[safeCurrentPage].height}
    brightness={brightness}
    pageIndex={safeCurrentPage}
    paged
  />

</div>

        )}

      </div>

      {/* PAGE NAVIGATION AND READER TOOLBAR */}
      {controlsVisible && viewMode === 'paged' && images.length > 0 && (
        <div onClick={(event) => event.stopPropagation()} className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 text-white">
          <button type="button" onClick={previousPage} disabled={currentPage === 0} className="rounded-xl bg-white/10 px-4 py-2 text-xs disabled:opacity-30">Halaman sebelumnya</button>
          <span className="text-xs text-white/60">{safeCurrentPage + 1} / {images.length}</span>
          <button type="button" onClick={nextPage} disabled={currentPage >= images.length - 1} className="rounded-xl bg-white/10 px-4 py-2 text-xs disabled:opacity-30">Halaman berikutnya</button>
        </div>
      )}

      {controlsVisible && (
        <div onClick={(event) => event.stopPropagation()} className="fixed inset-x-0 bottom-0 z-[75] border-t border-[#97A7D3]/35 bg-[#DFE6E9]/90 px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-2 text-[#263653] shadow-[0_-8px_28px_rgba(38,54,83,.14)] backdrop-blur-2xl">
          {activePanel && (
            <div className="mx-auto mb-2 max-w-3xl rounded-2xl border border-[#97A7D3]/35 bg-white/90 p-3 shadow-lg">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-bold">{activePanel === 'brightness' ? 'Kecerahan' : activePanel === 'mode' ? 'Mode baca' : activePanel === 'scroll' ? 'Pengaturan scroll' : activePanel === 'chapters' ? 'Navigasi chapter' : 'Pengaturan lainnya'}</p>
                <button type="button" onClick={() => setActivePanel(null)} aria-label="Tutup panel" className="rounded-lg p-1 text-[#526895]"><X size={16}/></button>
              </div>
              {activePanel === 'brightness' && (
                <div className="flex items-center gap-3"><Sun size={17}/><input aria-label="Kecerahan gambar" type="range" min="50" max="120" value={brightness} onChange={event => setBrightness(Number(event.target.value))} className="min-w-0 flex-1 accent-[#7188bd]"/><span className="w-10 text-right text-xs tabular-nums">{brightness}%</span></div>
              )}
              {activePanel === 'mode' && (
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={handleSelectScrollMode} className={`rounded-xl border px-3 py-3 text-xs font-semibold ${viewMode === 'scroll' ? 'border-[#7188bd] bg-[#97A7D3]/35' : 'border-[#97A7D3]/25 bg-white'}`}>Gulir vertikal</button>
                  <button type="button" onClick={handleSelectPagedMode} className={`rounded-xl border px-3 py-3 text-xs font-semibold ${viewMode === 'paged' ? 'border-[#7188bd] bg-[#97A7D3]/35' : 'border-[#97A7D3]/25 bg-white'}`}>Satu halaman</button>
                </div>
              )}
              {activePanel === 'scroll' && (
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => setAutoScroll(value => !value)} className="inline-flex items-center gap-2 rounded-xl border border-[#97A7D3]/35 bg-white px-3 py-2 text-xs font-semibold">{autoScroll ? <Pause size={15}/> : <Play size={15}/>} {autoScroll ? 'Jeda auto-scroll' : 'Mulai auto-scroll'}</button>
                  <label className="flex min-w-0 flex-1 items-center gap-2 text-xs">Kecepatan <input aria-label="Kecepatan auto-scroll" type="range" min="1" max="5" value={autoScrollSpeed} onChange={event => setAutoScrollSpeed(Number(event.target.value))} className="min-w-0 flex-1 accent-[#7188bd]"/></label>
                </div>
              )}
              {activePanel === 'chapters' && (
                <div className="grid grid-cols-2 gap-2">
                  {previousChapterHref ? <Link href={previousChapterHref} className="rounded-xl border border-[#97A7D3]/35 bg-white px-3 py-3 text-center text-xs font-semibold"><ChevronLeft size={15} className="mr-1 inline"/>Chapter sebelumnya</Link> : <span className="rounded-xl bg-slate-100 px-3 py-3 text-center text-xs text-slate-400">Chapter pertama</span>}
                  {nextChapterHref ? <Link href={nextChapterHref} className="rounded-xl bg-[#97A7D3]/45 px-3 py-3 text-center text-xs font-semibold"><ChevronRight size={15} className="mr-1 inline"/>Chapter berikutnya</Link> : <span className="rounded-xl bg-slate-100 px-3 py-3 text-center text-xs text-slate-400">Chapter terbaru</span>}
                </div>
              )}
              {activePanel === 'more' && (
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => { setControlsVisible(false); setActivePanel(null) }} className="rounded-xl border border-[#97A7D3]/35 bg-white px-3 py-3 text-xs font-semibold">Sembunyikan kontrol</button>
                  <button type="button" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.() }} className="rounded-xl border border-[#97A7D3]/35 bg-white px-3 py-3 text-xs font-semibold"><Maximize2 size={14} className="mr-1 inline"/>Layar penuh</button>
                  <button type="button" onClick={() => { setBrightness(100); setViewMode('scroll'); setAutoScroll(false); setAutoScrollSpeed(1) }} className="col-span-2 rounded-xl border border-[#97A7D3]/35 bg-white px-3 py-2 text-xs font-semibold">Reset pengaturan reader</button>
                </div>
              )}
            </div>
          )}
          <nav aria-label="Pengaturan reader" className="mx-auto flex max-w-3xl items-center justify-around">
            {[
              { key: 'brightness', label: 'Kecerahan', icon: Sun },
              { key: 'mode', label: 'Mode baca', icon: BookOpen },
              { key: 'scroll', label: 'Scroll', icon: ArrowUpDown },
              { key: 'chapters', label: 'Chapter', icon: List },
              { key: 'more', label: 'Lainnya', icon: Settings2 },
            ].map(item => {
              const Icon = item.icon
              return <button key={item.key} type="button" title={item.label} aria-label={item.label} aria-expanded={activePanel === item.key} onClick={() => setActivePanel(current => current === item.key ? null : item.key as typeof activePanel)} className={`flex h-11 w-12 items-center justify-center rounded-xl transition ${activePanel === item.key ? 'bg-[#97A7D3]/45 text-[#263653]' : 'text-[#526895] hover:bg-white/55'}`}><Icon size={20}/></button>
            })}
          </nav>
        </div>
      )}

      {/* COIN INFO */}

      {controlsVisible && coinPrice > 0 && (
        <div onClick={(event) => event.stopPropagation()} className="border-t border-slate-100/10 bg-[#263653] px-4 py-5 text-center text-xs text-white/45">
          Chapter premium · {coinPrice} Coin
        </div>
      )}

    </main>
  )
}
