'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Type, List, Settings2, ChevronLeft, ChevronRight, Maximize2, X } from 'lucide-react'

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
  const [activePanel, setActivePanel] = useState<'type' | 'chapters' | 'more' | null>(null)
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
    if (!controlsVisible || activePanel) return
    let timer: ReturnType<typeof setTimeout>
    const resetTimer = () => {
      clearTimeout(timer)
      timer = setTimeout(() => setControlsVisible(false), 5000)
    }
    resetTimer()
    window.addEventListener('scroll', resetTimer, { passive: true })
    window.addEventListener('touchstart', resetTimer, { passive: true })
    window.addEventListener('pointermove', resetTimer, { passive: true })
    return () => {
      clearTimeout(timer)
      window.removeEventListener('scroll', resetTimer)
      window.removeEventListener('touchstart', resetTimer)
      window.removeEventListener('pointermove', resetTimer)
    }
  }, [controlsVisible, activePanel])

  useEffect(() => { if (!controlsVisible) setActivePanel(null) }, [controlsVisible])

  const paragraphs = content
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)

  return (
    <main onClick={() => setControlsVisible(value => !value)} className="min-h-screen bg-[#302331] pb-20 font-times text-white selection:bg-sky-200/30">
      <div className="fixed inset-x-0 top-0 z-[70] h-0.5 bg-white/10"><div className="h-full bg-sky-200 transition-[width] duration-150" style={{ width: String(readingProgress) + '%' }} /></div>
      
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

      {controlsVisible && (
        <div onClick={(event) => event.stopPropagation()} className="fixed inset-x-0 bottom-0 z-[75] border-t border-[#97A7D3]/35 bg-[#DFE6E9]/90 px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-2 text-[#263653] shadow-[0_-8px_28px_rgba(38,54,83,.14)] backdrop-blur-2xl">
          {activePanel && <div className="mx-auto mb-2 max-w-3xl rounded-2xl border border-[#97A7D3]/35 bg-white/90 p-3 shadow-lg">
            <div className="mb-2 flex items-center justify-between"><p className="text-xs font-bold">{activePanel === 'type' ? 'Tampilan teks' : activePanel === 'chapters' ? 'Navigasi chapter' : 'Pengaturan lainnya'}</p><button type="button" onClick={() => setActivePanel(null)} aria-label="Tutup panel"><X size={16}/></button></div>
            {activePanel === 'type' && <div className="flex flex-wrap items-center gap-2 text-xs">
              <button type="button" onClick={() => setFontSize(v => Math.max(14,v-1))} className="rounded-lg border border-[#97A7D3]/35 px-3 py-2">A−</button>
              <span className="px-1">{fontSize}px</span>
              <button type="button" onClick={() => setFontSize(v => Math.min(28,v+1))} className="rounded-lg border border-[#97A7D3]/35 px-3 py-2">A+</button>
              <button type="button" onClick={() => setLineHeight(v => Math.max(1.4,Number((v-.1).toFixed(1))))} className="rounded-lg border border-[#97A7D3]/35 px-3 py-2">Rapat</button>
              <button type="button" onClick={() => setLineHeight(v => Math.min(2.4,Number((v+.1).toFixed(1))))} className="rounded-lg border border-[#97A7D3]/35 px-3 py-2">Renggang</button>
              {(['times','cambria','lucida'] as const).map(font => <button key={font} type="button" onClick={() => setFontFamily(font)} className={`rounded-lg border px-3 py-2 ${fontFamily===font?'border-[#7188bd] bg-[#97A7D3]/35':'border-[#97A7D3]/25'}`}>{font === 'times' ? 'Times' : font === 'cambria' ? 'Cambria' : 'Lucida'}</button>)}
            </div>}
            {activePanel === 'chapters' && <div className="grid grid-cols-2 gap-2">
              {previousChapterHref ? <Link href={previousChapterHref} className="rounded-xl border border-[#97A7D3]/35 bg-white px-3 py-3 text-center text-xs font-semibold"><ChevronLeft size={15} className="mr-1 inline"/>Chapter sebelumnya</Link> : <span className="rounded-xl bg-slate-100 px-3 py-3 text-center text-xs text-slate-400">Chapter pertama</span>}
              {nextChapterHref ? <Link href={nextChapterHref} className="rounded-xl bg-[#97A7D3]/45 px-3 py-3 text-center text-xs font-semibold"><ChevronRight size={15} className="mr-1 inline"/>Chapter berikutnya</Link> : <span className="rounded-xl bg-slate-100 px-3 py-3 text-center text-xs text-slate-400">Chapter terbaru</span>}
            </div>}
            {activePanel === 'more' && <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => {setControlsVisible(false);setActivePanel(null)}} className="rounded-xl border border-[#97A7D3]/35 bg-white px-3 py-2 text-xs">Sembunyikan kontrol</button>
              <button type="button" onClick={() => {if(document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.()}} className="rounded-xl border border-[#97A7D3]/35 bg-white px-3 py-2 text-xs"><Maximize2 size={14} className="mr-1 inline"/>Layar penuh</button>
              <button type="button" onClick={() => {setFontSize(18);setLineHeight(1.8);setFontFamily('times')}} className="rounded-xl border border-[#97A7D3]/35 bg-white px-3 py-2 text-xs">Reset</button>
            </div>}
          </div>}
          <nav aria-label="Pengaturan reader novel" className="mx-auto flex max-w-3xl items-center justify-around">
            {([{key:'type',label:'Tampilan teks',Icon:Type},{key:'chapters',label:'Chapter',Icon:List},{key:'more',label:'Lainnya',Icon:Settings2}] as const).map(item => <button key={item.key} type="button" title={item.label} aria-label={item.label} aria-expanded={activePanel===item.key} onClick={() => setActivePanel(v => v===item.key ? null : item.key)} className={`flex h-11 w-14 items-center justify-center rounded-xl ${activePanel===item.key?'bg-[#97A7D3]/45':'text-[#526895] hover:bg-white/55'}`}><item.Icon size={20}/></button>)}
          </nav>
        </div>
      )}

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
