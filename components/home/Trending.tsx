
import Link from 'next/link'

type TrendingItem = {
  id: string
  title: string
  slug: string
  cover?: string | null
  type?: string
}

export default function Trending({
  items = [],
}: {
  items?: TrendingItem[]
}) {
  return (
    <section className="relative overflow-hidden px-4 py-7">
      <div className="pointer-events-none absolute -left-20 top-10 h-56 w-56 rounded-full bg-violet-600/10 blur-3xl" />

      <div className="relative z-10 mx-auto max-w-7xl">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.25em] text-violet-300/70">
              Most popular
            </p>
            <h2 className="flex items-center gap-2 text-xl font-bold text-white">
              <span className="h-6 w-1 rounded-full bg-violet-400 shadow-[0_0_12px_rgba(167,139,250,0.6)]" />
              Trending
            </h2>
          </div>
          <span className="rounded-full border border-violet-300/15 bg-white/[0.04] px-3 py-1 text-[10px] text-violet-200/70 backdrop-blur-xl">
            Populer
          </span>
        </div>

        {items.length === 0 ? (
          <div className="rounded-2xl border border-violet-300/15 bg-white/[0.04] p-8 text-center shadow-xl backdrop-blur-2xl">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-violet-300/20 bg-violet-400/10 text-2xl">
              ✦
            </div>
            <p className="text-sm font-semibold text-white/80">
              Belum ada komik trending
            </p>
            <p className="mt-1 text-xs text-white/40">
              Komik populer akan muncul di sini setelah tersedia.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
            {items.map((item, index) => (
              <Link
                key={item.id}
                href={`/series/${item.slug}`}
                className="group min-w-0"
              >
                <div className="relative aspect-[3/4] overflow-hidden rounded-2xl border border-violet-300/15 bg-[#171024]/70 shadow-lg backdrop-blur-xl transition duration-300 group-hover:-translate-y-1 group-hover:border-violet-300/40 group-hover:shadow-[0_12px_35px_rgba(109,40,217,0.18)]">
                  {item.cover ? (
                    <img
                      src={item.cover}
                      alt={item.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-white/30">
                      No Cover
                    </div>
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-[#090611]/90 via-transparent to-black/10" />

                  <span className="absolute left-2 top-2 rounded-lg border border-violet-200/20 bg-[#171024]/75 px-2.5 py-1 text-xs font-bold text-violet-200 shadow-lg backdrop-blur-xl">
                    #{index + 1}
                  </span>

                  {item.type && (
                    <span className="absolute bottom-2 left-2 rounded-md border border-white/15 bg-black/40 px-2 py-1 text-[9px] uppercase tracking-wider text-white/80 backdrop-blur-md">
                      {item.type}
                    </span>
                  )}
                </div>

                <p className="mt-2.5 line-clamp-2 text-xs font-semibold text-white/85 transition-colors group-hover:text-violet-200 sm:text-sm">
                  {item.title}
                </p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
