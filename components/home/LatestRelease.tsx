
import Link from 'next/link'

type LatestItem = {
  id: string
  title: string
  slug: string
  cover?: string | null
  chapter?: number
  type?: string
}

export default function LatestRelease({
  items = [],
}: {
  items?: LatestItem[]
}) {
  return (
    <section className="relative overflow-hidden px-4 py-7">
      <div className="pointer-events-none absolute -right-20 top-10 h-56 w-56 rounded-full bg-violet-600/10 blur-3xl" />

      <div className="relative z-10 mx-auto max-w-7xl">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.25em] text-violet-300/70">
              Fresh chapters
            </p>
            <h2 className="flex items-center gap-2 text-xl font-bold text-white">
              <span className="h-6 w-1 rounded-full bg-violet-400 shadow-[0_0_12px_rgba(167,139,250,0.6)]" />
              Latest Release
            </h2>
          </div>

          <Link
            href="/new-update"
            className="rounded-full border border-violet-300/20 bg-white/[0.04] px-3 py-2 text-xs font-medium text-violet-200 backdrop-blur-xl transition hover:bg-violet-400/10"
          >
            Lihat semua →
          </Link>
        </div>

        <div className="grid gap-3">
          {items.length === 0 ? (
            <div className="rounded-2xl border border-violet-300/15 bg-white/[0.04] p-8 text-center shadow-xl backdrop-blur-2xl">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-violet-300/20 bg-violet-400/10 text-2xl">
                ✦
              </div>
              <p className="text-sm font-semibold text-white/80">
                Belum ada release terbaru
              </p>
              <p className="mt-1 text-xs text-white/40">
                Chapter terbaru akan muncul di sini setelah tersedia.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <Link
                key={item.id}
                href={`/series/${item.slug}`}
                className="group flex items-center gap-3 rounded-2xl border border-violet-300/15 bg-white/[0.04] p-3 shadow-lg backdrop-blur-2xl transition duration-300 hover:border-violet-300/35 hover:bg-violet-400/[0.06]"
              >
                <div className="h-20 w-14 shrink-0 overflow-hidden rounded-xl border border-violet-300/15 bg-[#171024]">
                  {item.cover ? (
                    <img
                      src={item.cover}
                      alt={item.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[10px] text-white/30">
                      No Cover
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <h3 className="line-clamp-2 text-sm font-semibold text-white/85 transition-colors group-hover:text-violet-200">
                    {item.title}
                  </h3>

                  {item.type && (
                    <p className="mt-1 text-[10px] font-medium uppercase tracking-wider text-white/40">
                      {item.type}
                    </p>
                  )}

                  {item.chapter !== undefined && (
                    <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-violet-300/15 bg-violet-400/10 px-2.5 py-1 text-[10px] font-semibold text-violet-200">
                      <span className="h-1.5 w-1.5 rounded-full bg-violet-300" />
                      Chapter {item.chapter}
                    </p>
                  )}
                </div>

                <span className="text-lg text-white/25 transition group-hover:translate-x-1 group-hover:text-violet-200">
                  ›
                </span>
              </Link>
            ))
          )}
        </div>
      </div>
    </section>
  )
}
