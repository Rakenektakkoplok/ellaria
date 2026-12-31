
'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play, Megaphone } from 'lucide-react'

type AnnouncementItem = {
  id: string
  content: string
  isActive: boolean
}

const ROTATION_INTERVAL = 6500
const TRANSITION_DURATION = 180

export default function Announcement() {
  const [items, setItems] = useState<AnnouncementItem[]>([])
  const [active, setActive] = useState(0)
  const [paused, setPaused] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [visible, setVisible] = useState(true)

  const transitionTimer = useRef<number | null>(null)

  function clearTransition() {
    if (transitionTimer.current !== null) {
      window.clearTimeout(transitionTimer.current)
      transitionTimer.current = null
    }
  }

  function changeAnnouncement(direction: number) {
    if (items.length <= 1) return

    clearTransition()
    setVisible(false)

    transitionTimer.current = window.setTimeout(() => {
      setActive((current) =>
        (current + direction + items.length) % items.length
      )
      setVisible(true)
      transitionTimer.current = null
    }, TRANSITION_DURATION)
  }

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      try {
        const response = await fetch('/api/announcements', {
          cache: 'no-store',
          signal: controller.signal,
        })

        if (!response.ok) {
          throw new Error('Gagal memuat pengumuman')
        }

        const result = await response.json()

        if (!result.success || !Array.isArray(result.data)) {
          throw new Error('Format pengumuman tidak valid')
        }

        const valid = result.data.filter(
          (item: unknown): item is AnnouncementItem =>
            typeof item === 'object' &&
            item !== null &&
            typeof (item as AnnouncementItem).id === 'string' &&
            typeof (item as AnnouncementItem).content === 'string' &&
            (item as AnnouncementItem).isActive === true
        )

        if (!controller.signal.aborted) {
          setItems(valid)
          setActive(0)
          setVisible(true)
          setError(false)
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          console.error('Announcement error:', err)
          setItems([])
          setError(true)
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void load()

    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (paused || items.length <= 1) return

    const timer = window.setInterval(() => {
      clearTransition()
      setVisible(false)

      transitionTimer.current = window.setTimeout(() => {
        setActive((current) => (current + 1) % items.length)
        setVisible(true)
        transitionTimer.current = null
      }, TRANSITION_DURATION)
    }, ROTATION_INTERVAL)

    return () => {
      window.clearInterval(timer)
      clearTransition()
    }
  }, [paused, items.length])

  useEffect(() => {
    return () => clearTransition()
  }, [])

  const current = items[active]

  return (
    <>
    <style jsx>{`@keyframes ellaria-announcement-marquee { from { transform: translateX(0); } to { transform: translateX(-50%); } }`}</style>
    <div className="relative z-10 px-3 py-2 sm:px-4">
      <div className="glass relative mx-auto flex min-h-12 max-w-7xl items-center gap-2 overflow-hidden rounded-2xl border border-white/15 bg-white/[0.07] px-3 shadow-[0_5px_16px_rgba(0,0,0,0.12)] backdrop-blur-sm sm:gap-3 sm:px-4">
        <a href="/announcements" aria-label="Buka detail pengumuman" className="absolute inset-0 z-0 rounded-2xl" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent" />

        <div className="pointer-events-none relative z-[1] flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/[0.08] text-[#34496f]">
          <Megaphone size={15} />
        </div>

        <span className="pointer-events-none relative z-[1] hidden shrink-0 text-[9px] font-bold uppercase tracking-[0.16em] text-[#53668e] sm:block">
          Info
        </span>

        <div className="pointer-events-none relative z-[1] min-w-0 flex-1 overflow-hidden" aria-live="polite">
          <span className="block overflow-hidden">
            <span className={`flex w-max items-center gap-10 whitespace-nowrap text-[11px] font-medium text-[#34496f] transition-opacity duration-200 sm:text-xs ${visible ? 'opacity-100' : 'opacity-0'}`} style={{ animation: 'ellaria-announcement-marquee 18s linear infinite', animationPlayState: paused ? 'paused' : 'running' }}>
              <span>{loading ? 'Memuat pengumuman...' : error ? 'Pengumuman gagal dimuat.' : current?.content || 'Belum ada pengumuman aktif.'}</span>
              <span aria-hidden="true">{loading ? 'Memuat pengumuman...' : error ? 'Pengumuman gagal dimuat.' : current?.content || 'Belum ada pengumuman aktif.'}</span>
            </span>
          </span>
        </div>

        <div className="relative z-[2] flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => changeAnnouncement(-1)}
            disabled={items.length <= 1}
            aria-label="Pengumuman sebelumnya"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-transparent text-[#53668e] transition hover:border-[#97a7d3]/40 hover:bg-[#97a7d3]/15 hover:text-[#263653] disabled:opacity-25"
          >
            <ChevronLeft size={15} />
          </button>

          <button
            type="button"
            onClick={() => setPaused((value) => !value)}
            aria-label={paused ? 'Lanjutkan' : 'Jeda'}
            aria-pressed={paused}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-transparent text-[#53668e] transition hover:border-[#97a7d3]/40 hover:bg-[#97a7d3]/15 hover:text-[#263653] disabled:opacity-25"
          >
            {paused ? <Play size={13} /> : <Pause size={13} />}
          </button>

          <button
            type="button"
            onClick={() => changeAnnouncement(1)}
            disabled={items.length <= 1}
            aria-label="Pengumuman berikutnya"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-transparent text-[#53668e] transition hover:border-[#97a7d3]/40 hover:bg-[#97a7d3]/15 hover:text-[#263653] disabled:opacity-25"
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </div>
    </div>
    </>
  )
}
