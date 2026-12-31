'use client'

import Link from 'next/link'
import { Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'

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
  releaseAt: string | null
}

function Countdown({ releaseAt }: { releaseAt: string }) {
  const [now, setNow] = useState<number | null>(null)

  useEffect(() => {
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const remaining = Math.max(0, new Date(releaseAt).getTime() - (now ?? 0))
  const seconds = Math.floor(remaining / 1000)
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const secs = seconds % 60

  if (now === null) return <span className="text-[9px] text-[#64718a]">Menyiapkan hitung mundur…</span>
  if (remaining <= 0) return <span className="text-[9px] font-semibold text-[#536b9b]">Segera tersedia</span>

  return (
    <div className="mt-1.5">
      <p className="text-[8px] font-semibold uppercase tracking-wide text-[#536b9b]">Rilis dalam</p>
      <div className="mt-1 flex items-center gap-1 text-[9px] font-bold tabular-nums text-[#263653]">
        {days > 0 && <span>{days}h</span>}
        <span>{String(hours).padStart(2, '0')}j</span>
        <span>{String(minutes).padStart(2, '0')}m</span>
        <span>{String(secs).padStart(2, '0')}d</span>
      </div>
    </div>
  )
}

export default function ComingSoon({ items = [] }: { items?: ComingSoonItem[] }) {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const upcomingItems = now === null ? items : items.filter(item => item.releaseAt && new Date(item.releaseAt).getTime() > now)

  return (
    <section className="px-3 py-4 sm:px-4 sm:py-5">
      <div className="mx-auto max-w-7xl">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <p className="mb-0.5 flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-[#53668e]">
              <Sparkles size={11} /> Segera hadir di Ellaria
            </p>
            <h2 className="text-base font-bold text-white sm:text-lg">Coming Soon</h2>
            <p className="mt-1 text-[10px] text-[#64718a] sm:text-[11px]">
              Karya terjadwal dengan hitung mundur menuju tanggal rilis.
            </p>
          </div>
        </div>

        {upcomingItems.length === 0 ? (
          <div className="liquid-glass rounded-xl px-3 py-6 text-center">
            <p className="text-xs font-semibold text-[#34496f]">Belum ada karya terjadwal</p>
            <p className="mt-1 text-[10px] text-[#64718a]">
              Admin dapat menambahkan tanggal rilis melalui halaman Admin Series.
            </p>
          </div>
        ) : (
          <div className="-mx-3 flex snap-x snap-mandatory gap-2 overflow-x-auto px-3 pb-2 scrollbar-hide sm:-mx-4 sm:gap-3 sm:px-4">
            {upcomingItems.map((item) => (
              <Link
                key={item.id}
                href={`/series/${item.slug}`}
                className="group flex w-[238px] shrink-0 snap-start gap-2.5 rounded-2xl border border-[#97a7d3]/35 bg-white/80 p-2 shadow-[0_5px_18px_rgba(0,0,0,0.16)] transition hover:border-[#7186b7]/55 hover:bg-white sm:w-[280px] sm:gap-3"
              >
                <div className="relative h-[112px] w-[76px] shrink-0 overflow-hidden rounded-xl bg-[#dfe6e9] sm:h-[126px] sm:w-[86px]">
                  {item.cover ? (
                    <img src={item.cover} alt={item.title} loading="lazy" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center px-1 text-center text-[9px] text-[#64718a]">Cover belum tersedia</div>
                  )}
                  <span className="absolute inset-x-1 bottom-1 rounded-md border border-[#97a7d3]/30 bg-[#263653]/90 px-1 py-1 text-center text-[7px] font-bold tracking-wide text-white backdrop-blur">
                    COMING SOON
                  </span>
                </div>
                <div className="flex min-w-0 flex-1 flex-col py-0.5">
                  <span className="mb-1 inline-flex w-fit rounded-md border border-[#97a7d3]/30 bg-[#97a7d3]/15 px-1.5 py-0.5 text-[8px] font-semibold text-[#536b9b]">
                    {item.type}
                  </span>
                  <h3 className="line-clamp-2 font-lucida-bright text-[11px] font-bold leading-snug text-[#263653] transition-colors group-hover:text-[#536b9b] sm:text-xs">
                    {item.title}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-[9px] leading-relaxed text-[#64718a]">
                    {item.description || 'Segera hadir. Kenali karya ini sebelum chapter pertamanya terbit.'}
                  </p>
                  <div className="mt-auto pt-1.5 text-[8px] text-[#64718a]">
                    {item.author ? <span>Author: {item.author}</span> : null}
                    {item.artist ? <span>{item.author ? ' · ' : ''}Artist: {item.artist}</span> : null}
                    {item.genres.length > 0 ? <p className="mt-0.5 line-clamp-1 text-[#536b9b]">{item.genres.slice(0, 3).join(' · ')}</p> : null}
                    {item.releaseAt ? <Countdown releaseAt={item.releaseAt} /> : null}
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
