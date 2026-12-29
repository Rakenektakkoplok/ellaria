'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'

type NovelReaderProps = {
  seriesId: string
  chapterId: string
  title?: string
  content?: string
  backHref?: string
  previousChapterHref?: string | null
  nextChapterHref?: string | null
}

function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, Math.round(value)))
}

export default function NovelReader({
  seriesId,
  chapterId,
  title = 'Novel',
  content = '',
  backHref = '/discover',
  previousChapterHref = null,
  nextChapterHref = null,
}: NovelReaderProps) {
  const [fontSize, setFontSize] = useState(18)
  const [lineHeight, setLineHeight] = useState(1.8)
  const [fontFamily, setFontFamily] = useState<'times' | 'cambria' | 'lucida'>('times')
  const [controlsVisible, setControlsVisible] = useState(true)
  const [readingProgress, setReadingProgress] = useState(0)

  const articleRef = useRef<HTMLElement | null>(null)
  const restoredChapterRef = useRef<string | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const rafRef = useRef<number | null>(null)
  const maxProgressRef = useRef(0)
  const lastSavedRef = useRef<number | null>(null)
  const inFlightRef = useRef(false)
  const queuedRef = useRef<number | null>(null)
  const exitingRef = useRef(false)

  const saveProgress = useCallback(
    (value: number, keepalive = false) => {
      if (!seriesId || !chapterId) return

      const progress = Math.max(
        maxProgressRef.current,
        clampProgress(value)
      )

      maxProgressRef.current = progress

      if (
        lastSavedRef.current !== null &&
        progress <= lastSavedRef.current
      ) {
        return
      }

      if (inFlightRef.current) {
        queuedRef.current = Math.max(
          queuedRef.current ?? 0,
          progress
        )
        return
      }

      inFlightRef.current = true

      fetch('/api/history', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          seriesId,
          chapterId,
          progress,
        }),
        keepalive: keepalive || undefined,
      })
        .then((response) => {
          if (response.ok) {
            lastSavedRef.current = Math.max(
              lastSavedRef.current ?? 0,
              progress
            )
          }
        })
        .catch(() => {
          // Riwayat tidak boleh mengganggu pengalaman membaca.
        })
        .finally(() => {
          inFlightRef.current = false

          const next = queuedRef.current
          queuedRef.current = null

          if (
            next !== null &&
            next > (lastSavedRef.current ?? -1)
          ) {
            saveProgress(next, exitingRef.current)
          }
        })
    },
    [seriesId, chapterId]
  )

  const computeProgress = useCallback((): number => {
    const article = articleRef.current

    if (!article || typeof window === 'undefined') {
      return maxProgressRef.current
    }

    const rect = article.getBoundingClientRect()
    const contentTop = rect.top + window.scrollY
    const contentHeight = article.scrollHeight || article.offsetHeight
    const viewportHeight = window.innerHeight

    if (contentHeight <= 0 || viewportHeight <= 0) {
      return maxProgressRef.current
    }

    const scrollableDistance = contentHeight - viewportHeight

    if (scrollableDistance <= 0) {
      return Math.max(
        maxProgressRef.current,
        clampProgress(
          (Math.min(rect.bottom, viewportHeight) -
            Math.max(rect.top, 0)) /
            contentHeight *
            100
        )
      )
    }

    const offset = window.scrollY - contentTop
    const progress = clampProgress(
      (Math.max(0, Math.min(offset, scrollableDistance)) /
        scrollableDistance) *
        100
    )

    return Math.max(maxProgressRef.current, progress)
  }, [])

  const scheduleSave = useCallback(
    (delay = 600) => {
      if (exitingRef.current) return

      if (timerRef.current) {
        clearTimeout(timerRef.current)
      }

      timerRef.current = setTimeout(() => {
        timerRef.current = null

        if (exitingRef.current) return

        const progress = computeProgress()
        maxProgressRef.current = Math.max(
          maxProgressRef.current,
          progress
        )

        if (progress > 0) {
          saveProgress(progress)
        }
      }, delay)
    },
    [computeProgress, saveProgress]
  )

  useEffect(() => {
    maxProgressRef.current = 0
    lastSavedRef.current = null
    queuedRef.current = null
    exitingRef.current = false

    const initialProgress = computeProgress()

    if (initialProgress > 0) {
      maxProgressRef.current = initialProgress
      scheduleSave(300)
    }

    const handleScroll = () => {
      if (exitingRef.current || rafRef.current !== null) return

      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null
        scheduleSave()
      })
    }

    const handleExit = () => {
      exitingRef.current = true

      if (timerRef.current) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }

      const progress = computeProgress()
      maxProgressRef.current = Math.max(
        maxProgressRef.current,
        progress
      )

      if (
        maxProgressRef.current >
        (lastSavedRef.current ?? -1)
      ) {
        saveProgress(maxProgressRef.current, true)
      }
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        handleExit()
      } else {
        exitingRef.current = false
      }
    }

    window.addEventListener('scroll', handleScroll, {
      passive: true,
    })
    window.addEventListener('resize', handleScroll, {
      passive: true,
    })
    window.addEventListener('pagehide', handleExit)
    document.addEventListener(
      'visibilitychange',
      handleVisibility
    )

    return () => {
      window.removeEventListener('scroll', handleScroll)
      window.removeEventListener('resize', handleScroll)
      window.removeEventListener('pagehide', handleExit)
      document.removeEventListener(
        'visibilitychange',
        handleVisibility
      )

      if (timerRef.current) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }

      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }

      // Route navigation can unmount the reader without firing pagehide.
      // Flush the latest known position before this chapter session is disposed.
      exitingRef.current = true
      const finalProgress = Math.max(
        maxProgressRef.current,
        computeProgress()
      )
      maxProgressRef.current = finalProgress

      if (finalProgress > (lastSavedRef.current ?? -1)) {
        saveProgress(finalProgress, true)
      }
    }
  }, [
    seriesId,
    chapterId,
    computeProgress,
    scheduleSave,
    saveProgress,
  ])

  useEffect(() => {
    const key = `${seriesId}::${chapterId}`
    if (!seriesId || !chapterId || restoredChapterRef.current === key) return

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

        // Keep the restored position as the lower bound for later saves.
        // This prevents a delayed scroll event from overwriting the saved progress.
        maxProgressRef.current = Math.max(maxProgressRef.current, progress)
        lastSavedRef.current = Math.max(lastSavedRef.current ?? 0, progress)

        await new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        })
        if (cancelled) return

        const article = articleRef.current
        if (!article) return

        const rect = article.getBoundingClientRect()
        const contentTop = rect.top + window.scrollY
        const scrollableDistance = Math.max(
          0,
          article.scrollHeight - window.innerHeight
        )
        const target = contentTop + scrollableDistance * (progress / 100)
        window.scrollTo({ top: target, behavior: 'auto' })
      } catch {
        // Pemulihan posisi tidak boleh mengganggu pembacaan novel.
      }
    }

    void restorePosition()
    return () => {
      cancelled = true
    }
  }, [seriesId, chapterId])

  useEffect(() => {
    const updateProgress = () => {
      const article = articleRef.current
      if (!article) return
      const rect = article.getBoundingClientRect()
      const contentTop = rect.top + window.scrollY
      const distance = Math.max(1, article.scrollHeight - window.innerHeight)
      const offset = Math.max(0, Math.min(distance, window.scrollY + window.innerHeight - contentTop))
      setReadingProgress(clampProgress((offset / distance) * 100))
    }
    updateProgress()
    window.addEventListener('scroll', updateProgress, { passive: true })
    window.addEventListener('resize', updateProgress, { passive: true })
    return () => {
      window.removeEventListener('scroll', updateProgress)
      window.removeEventListener('resize', updateProgress)
    }
  }, [content])

  useEffect(() => {
    if (!controlsVisible) return
    let timer: ReturnType<typeof setTimeout>
    const resetTimer = () => {
      clearTimeout(timer)
      timer = setTimeout(() => setControlsVisible(false), 5000)
    }
    resetTimer()
    window.addEventListener('scroll', resetTimer, { passive: true })
    window.addEventListener('touchstart', resetTimer, { passive: true })
    return () => {
      clearTimeout(timer)
      window.removeEventListener('scroll', resetTimer)
      window.removeEventListener('touchstart', resetTimer)
    }
  }, [controlsVisible])

  const paragraphs = content
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)

  return (
    <main className="min-h-screen bg-[#302331] font-times text-white selection:bg-sky-200/30">
      <div className="fixed inset-x-0 top-0 z-[70] h-0.5 bg-white/10"><div className="h-full bg-sky-200 transition-[width] duration-150" style={{ width: String(readingProgress) + '%' }} /></div>
      {!controlsVisible && <button type="button" onClick={() => setControlsVisible(true)} className="fixed right-3 top-3 z-[80] rounded-full border border-slate-100/20 bg-[#382b37]/95 px-3 py-2 text-xs text-slate-100 shadow-lg backdrop-blur-xl">Tampilkan kontrol</button>}
      {controlsVisible && <header onClick={(event) => event.stopPropagation()} className="sticky top-0 z-50 border-b border-slate-100/10 bg-[#302331]/95 px-3 py-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.12)] backdrop-blur-xl sm:px-4">
        <div className="mx-auto max-w-3xl">
          <div className="flex items-center gap-3">
            <Link
              href={backHref}
              aria-label="Kembali ke detail karya"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-100/10 bg-slate-100/[0.06] text-white/75 transition hover:bg-slate-100/[0.12] hover:text-white"
            >
              <ArrowLeft size={18} />
            </Link>
            <div className="min-w-0 flex-1">
              <p className="font-lucida-bright text-[10px] font-semibold uppercase tracking-[0.2em] text-sky-200/50">
            ELLARIA READER
          </p>

              <h1 className="mt-1 truncate font-ellaria-title text-lg text-white">
                {title}
              </h1>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setFontSize((value) => Math.max(14, value - 1))
              }
              className="rounded-lg border border-slate-100/10 bg-slate-100/[0.06] px-3 py-2 text-xs text-slate-100"
            >
              A-
            </button>

            <button
              type="button"
              onClick={() =>
                setFontSize((value) => Math.min(28, value + 1))
              }
              className="rounded-lg border border-slate-100/10 bg-slate-100/[0.06] px-3 py-2 text-xs text-slate-100"
            >
              A+
            </button>

            <button
              type="button"
              onClick={() => setFontFamily('times')}
              className={`rounded-lg px-3 py-2 text-xs ${
                fontFamily === 'times'
                  ? 'bg-sky-200 text-[#241d27]'
                  : 'border border-slate-100/10 bg-slate-100/[0.06] text-white/65'
              }`}
            >
              Times New Roman
            </button>

            <button
              type="button"
              onClick={() => setFontFamily('cambria')}
              className={`rounded-lg px-3 py-2 text-xs ${
                fontFamily === 'cambria'
                  ? 'bg-sky-200 text-[#241d27]'
                  : 'border border-slate-100/10 bg-slate-100/[0.06] text-white/65'
              }`}
            >
              Cambria
            </button>
            <button type="button" onClick={() => setFontFamily('lucida')} className={`rounded-lg px-3 py-2 text-xs ${fontFamily === 'lucida' ? 'bg-sky-200 text-[#241d27]' : 'border border-slate-100/10 bg-slate-100/[0.06] text-white/65'}`}>
              Lucida Bright
            </button>
          </div>
          {(previousChapterHref || nextChapterHref) && (
            <nav aria-label="Navigasi chapter" className="mt-2 flex items-center gap-2">
              {previousChapterHref ? (
                <Link href={previousChapterHref} className="flex-1 rounded-lg border border-slate-100/15 bg-slate-100/[0.05] px-3 py-2 text-center text-xs text-slate-100 transition hover:bg-slate-100/10">
                  Chapter sebelumnya
                </Link>
              ) : <span className="flex-1" />}
              {nextChapterHref ? (
                <Link href={nextChapterHref} className="flex-1 rounded-lg bg-sky-200 px-3 py-2 text-center text-xs font-semibold text-[#241d27] transition hover:bg-slate-100">
                  Chapter berikutnya
                </Link>
              ) : <span className="flex-1" />}
            </nav>
          )}
        </div>
      </header>}

      <article
        ref={articleRef}
        className={`mx-auto max-w-3xl px-5 py-10 sm:px-8 sm:py-14 ${
          fontFamily === 'times' ? 'font-times' : fontFamily === 'cambria' ? 'font-cambria' : 'font-lucida-bright'
        }`}
        style={{
          fontSize: `${fontSize}px`,
          lineHeight,
        }}
      >
        {paragraphs.length > 0 ? (
          paragraphs.map((paragraph, index) => (
            <p
              key={index}
              className="mb-7 whitespace-pre-wrap break-words text-white/85"
            >
              {paragraph}
            </p>
          ))
        ) : (
          <p className="rounded-2xl border border-slate-100/10 bg-slate-100/[0.04] p-5 text-center font-sans text-sm text-white/40">
            Isi chapter belum tersedia.
          </p>
        )}
      </article>

      {controlsVisible && <div onClick={(event) => event.stopPropagation()} className="mx-auto max-w-[680px] px-5 pb-10 sm:px-8">
        <div className="rounded-2xl border border-slate-100/10 bg-[#382b37]/80 p-4">
          <div className="mb-3 flex items-center justify-between">
            <label
              htmlFor="novel-line-height"
              className="text-xs font-medium text-white/60"
            >
              Jarak baris
            </label>
            <span className="text-xs tabular-nums text-slate-100/65">
              {lineHeight.toFixed(1)}
            </span>
          </div>

          <input
            id="novel-line-height"
            type="range"
            min="1.4"
            max="2.4"
            step="0.1"
            value={lineHeight}
            onChange={(event) =>
              setLineHeight(Number(event.target.value))
            }
            className="w-full accent-sky-200"
          />
        </div>
      </div>}
    </main>
  )
}
