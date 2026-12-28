
'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'

type HistoryItem = {
  id: string
  chapterId: string
  series: {
    title: string
    slug: string
    cover?: string | null
  }
  chapter: {
    chapterNumber: number
    title?: string | null
  }
}

export default function ContinueReading() {
  const [items, setItems] = useState<HistoryItem[]>([])
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    async function loadHistory() {
      try {
        const res = await fetch('/api/history?limit=10', {
          cache: 'no-store',
          signal: controller.signal,
        })

        if (!res.ok) return

        const data = await res.json()

        if (data?.success && Array.isArray(data.data)) {
          setItems(data.data)
        }
      } catch (error) {
        if (
          error instanceof Error &&
          error.name !== 'AbortError'
        ) {
          console.error('Gagal memuat riwayat:', error)
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoaded(true)
        }
      }
    }

    loadHistory()

    return () => controller.abort()
  }, [])

  if (!loaded || items.length === 0) return null

  return (
    <section className="px-3 py-4 sm:px-4 sm:py-5">
      <div className="mx-auto max-w-7xl">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <p className="mb-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-rose-200/75">
              Pick up where you left off
            </p>
            <h2 className="text-base font-bold text-white sm:text-lg">
              Continue Reading
            </h2>
          </div>

          <Link
            href="/history"
            className="liquid-glass inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-[10px] font-semibold text-white/85 transition hover:bg-rose-200/15"
          >
            Lihat Semua <ArrowRight size={12} />
          </Link>
        </div>

        <div className="-mx-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-3 scrollbar-hide sm:-mx-4 sm:gap-4 sm:px-4">
          {items.map((item) => (
            <Link
              key={item.id}
              href={`/reader/${item.series.slug}/${item.chapterId}`}
              className="group w-[120px] shrink-0 snap-start sm:w-[140px]"
            >
              <div className="liquid-glass relative aspect-[2/3] overflow-hidden rounded-2xl border border-rose-100/10">
                {item.series.cover ? (
                  <img
                    src={item.series.cover}
                    alt={item.series.title}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-[10px] text-white/40">
                    Cover belum tersedia
                  </div>
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />

                <span className="absolute bottom-2 left-2 rounded-lg border border-white/15 bg-[#241d27]/75 px-2 py-1 text-[9px] font-medium text-rose-100 backdrop-blur-xl">
                  Chapter {item.chapter.chapterNumber}
                </span>
              </div>

              <p className="mt-2 line-clamp-2 text-[11px] font-semibold text-white/85 transition group-hover:text-rose-200 sm:text-xs">
                {item.series.title}
              </p>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}
      
