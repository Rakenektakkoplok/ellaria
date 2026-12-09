
'use client'

import Link from 'next/link'

type ContinueItem = {
  id: string
  title: string
  cover?: string | null
  chapter?: number
  slug: string
}

export default function ContinueReading({
  items = [],
}: {
  items?: ContinueItem[]
}) {
  if (items.length === 0) return null

  return (
    <section className="relative overflow-hidden px-4 py-7">
      <div className="pointer-events-none absolute -left-16 top-10 h-40 w-40 rounded-full bg-violet-600/10 blur-3xl" />

      <div className="relative mx-auto max-w-7xl">
        <div className="mb-5 flex items-end justify-between">
          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.25em] text-violet-300/70">
              Pick up where you left off
            </p>
            <h2 className="text-xl font-bold text-white">
              Continue Reading
            </h2>
          </div>

          <Link
            href="/history"
            className="rounded-full border border-violet-300/15 bg-white/[0.04] px-3 py-2 text-xs font-medium text-violet-200 backdrop-blur-xl transition hover:bg-violet-400/10"
          >
            Lihat semua →
          </Link>
        </div>

        <div className="flex gap-4 overflow-x-auto pb-3">
          {items.map((item) => (
            <Link
              key={item.id}
              href={`/reader/${item.slug}/${item.id}`}
              className="group w-32 shrink-0"
            >
              <div className="relative aspect-[2/3] overflow-hidden rounded-2xl border border-violet-300/15 bg-white/[0.04] shadow-lg shadow-black/20 transition duration-300 group-hover:-translate-y-1 group-hover:border-violet-300/40">
                {item.cover ? (
                  <img
                    src={item.cover}
                    alt={item.title}
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-white/30">
                    No Cover
                  </div>
                )}

                <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/80 to-transparent" />

                {item.chapter !== undefined && (
                  <span className="absolute bottom-2 left-2 rounded-full border border-white/15 bg-black/45 px-2 py-1 text-[9px] font-medium text-violet-100 backdrop-blur-md">
                    Chapter {item.chapter}
                  </span>
                )}
              </div>

              <p className="mt-2 line-clamp-2 text-xs font-semibold text-white/85 transition group-hover:text-violet-200">
                {item.title}
              </p>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
      }
