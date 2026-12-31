
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'

type TrendingItem = {
  id: string
  title: string
  slug: string
  cover?: string | null
  type?: string
  description?: string | null
  is18Plus?: boolean
  rating?: number
}

export default function Trending({ items = [] }: { items?: TrendingItem[] }) {
  return (
    <section className="px-3 py-4 sm:px-4 sm:py-5">
      <div className="mx-auto max-w-7xl">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <p className="mb-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-[#53668e]">
              Pilihan pembaca
            </p>
            <h2 className="text-base font-bold text-[#263653] sm:text-xl">Trending</h2>
            <p className="mt-1 text-[10px] text-[#64718a] sm:text-[11px]">
              Seri yang sedang banyak dibaca komunitas Ellaria.
            </p>
          </div>

          <Link
            href="/trending"
            className="liquid-glass inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-[10px] font-semibold text-[#34496f] transition hover:bg-[#97a7d3]/20"
          >
            Lihat Semua <ArrowRight size={12} />
          </Link>
        </div>

        {items.length === 0 ? (
          <div className="liquid-glass rounded-xl px-3 py-6 text-center">
            <p className="text-xs font-semibold text-[#34496f]">Belum ada komik trending</p>
            <p className="mt-1 text-[10px] text-[#64718a]">
              Komik populer akan muncul di sini setelah tersedia.
            </p>
          </div>
        ) : (
          <div className="-mx-3 flex snap-x snap-mandatory gap-2 overflow-x-auto px-3 pb-2 scrollbar-hide sm:-mx-4 sm:gap-4 sm:px-4">
            {items.map((item, index) => (
              <Link
                key={item.id}
                href={`/series/${item.slug}`}
                className="group w-[116px] shrink-0 snap-start sm:w-[136px]"
              >
                <div className="liquid-glass relative aspect-[9/14] overflow-hidden rounded-2xl border border-slate-100/15 shadow-[0_5px_16px_rgba(0,0,0,0.18)]">
                  {item.cover ? (
                    <img
                      src={item.cover}
                      alt={item.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-opacity duration-200 group-hover:opacity-95"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[10px] text-white/40">
                      Cover belum tersedia
                    </div>
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-[#241d27]/75 via-[#241d27]/5 to-transparent" />

                  <span className="absolute left-2 top-2 rounded-lg border border-[#DFE6E9]/80 bg-[#97a7d3] px-1.5 py-0.5 text-[8px] font-extrabold text-[#263653] shadow-sm backdrop-blur-xl">
                    #{index + 1}
                  </span>

                  {item.is18Plus && (
                    <span className="absolute right-2 top-2 rounded-lg border border-red-300/30 bg-red-500/75 px-2 py-1 text-[8px] font-bold text-white backdrop-blur-xl">
                      18+
                    </span>
                  )}

                  {item.type && (
                    <span className="absolute bottom-2 left-2 rounded-lg border border-[#DFE6E9]/70 bg-[#34496f]/90 px-2 py-1 text-[8px] font-semibold text-[#DFE6E9] backdrop-blur-xl">
                      {item.type}
                    </span>
                  )}
                </div>

                <p className="mt-1.5 line-clamp-2 font-lucida-bright text-[10px] font-semibold leading-snug text-[#34496f] transition-colors group-hover:text-[#536b9b] sm:text-xs">
                  {item.title}
                </p>
                {item.rating !== undefined && item.rating > 0 && <p className="mt-1 text-[9px] font-semibold text-[#536b9b]">★ {item.rating.toFixed(1)}</p>}
                <p className="mt-1 line-clamp-2 text-[9px] leading-relaxed text-[#64718a] sm:text-[10px]">
                  {item.description?.trim() || 'Lihat cerita yang sedang ramai dibaca di Ellaria.'}
                </p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
    
