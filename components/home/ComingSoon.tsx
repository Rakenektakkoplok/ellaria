import Link from 'next/link'
import { ArrowRight, Sparkles } from 'lucide-react'

type ComingSoonItem = {
  id: string
  title: string
  slug: string
  cover?: string | null
  type: string
  description?: string | null
  author?: string | null
  artist?: string | null
  genres: string[]
}

export default function ComingSoon({ items = [] }: { items?: ComingSoonItem[] }) {
  return (
    <section className="px-3 py-4 sm:px-4 sm:py-5">
      <div className="mx-auto max-w-7xl">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <p className="mb-0.5 flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-rose-200/75">
              <Sparkles size={11} /> Segera hadir di Ellaria
            </p>
            <h2 className="text-base font-bold text-white sm:text-lg">Coming Soon</h2>
            <p className="mt-1 text-[10px] text-white/50 sm:text-[11px]">
              Intip karya baru yang sedang menunggu chapter pertamanya.
            </p>
          </div>
          <Link
            href="/coming-soon"
            className="liquid-glass inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-[10px] font-semibold text-white/85 transition hover:bg-rose-200/15"
          >
            Lihat Semua <ArrowRight size={12} />
          </Link>
        </div>

        {items.length === 0 ? (
          <div className="liquid-glass rounded-xl px-3 py-6 text-center">
            <p className="text-xs font-semibold text-white/80">Belum ada karya yang segera hadir</p>
            <p className="mt-1 text-[10px] text-white/45">
              Karya yang sudah diterbitkan tetapi belum memiliki chapter akan muncul di sini.
            </p>
          </div>
        ) : (
          <div className="-mx-3 flex snap-x snap-mandatory gap-2 overflow-x-auto px-3 pb-2 scrollbar-hide sm:-mx-4 sm:gap-3 sm:px-4">
            {items.map((item) => (
              <Link
                key={item.id}
                href={`/series/${item.slug}`}
                className="group flex w-[238px] shrink-0 snap-start gap-2.5 rounded-2xl border border-rose-200/15 bg-[#302331]/75 p-2 shadow-[0_5px_18px_rgba(0,0,0,0.16)] transition hover:border-rose-200/30 hover:bg-[#382838]/85 sm:w-[280px] sm:gap-3"
              >
                <div className="relative h-[112px] w-[76px] shrink-0 overflow-hidden rounded-xl bg-rose-100/[0.06] sm:h-[126px] sm:w-[86px]">
                  {item.cover ? (
                    <img src={item.cover} alt={item.title} loading="lazy" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center px-1 text-center text-[9px] text-white/40">Cover belum tersedia</div>
                  )}
                  <span className="absolute inset-x-1 bottom-1 rounded-md border border-rose-100/20 bg-[#241d27]/85 px-1 py-1 text-center text-[7px] font-bold tracking-wide text-rose-100 backdrop-blur">
                    COMING SOON
                  </span>
                </div>
                <div className="flex min-w-0 flex-1 flex-col py-0.5">
                  <span className="mb-1 inline-flex w-fit rounded-md border border-rose-200/20 bg-rose-200/10 px-1.5 py-0.5 text-[8px] font-semibold text-rose-100/90">
                    {item.type}
                  </span>
                  <h3 className="line-clamp-2 font-lucida-bright text-[11px] font-bold leading-snug text-white transition-colors group-hover:text-rose-200 sm:text-xs">
                    {item.title}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-[9px] leading-relaxed text-white/55">
                    {item.description || 'Segera hadir. Kenali karya ini sebelum chapter pertamanya terbit.'}
                  </p>
                  <div className="mt-auto pt-1.5 text-[8px] text-white/45">
                    {item.author ? <span>Author: {item.author}</span> : null}
                    {item.artist ? <span>{item.author ? ' · ' : ''}Artist: {item.artist}</span> : null}
                    {item.genres.length > 0 ? <p className="mt-0.5 line-clamp-1 text-rose-200/70">{item.genres.slice(0, 3).join(' · ')}</p> : null}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
