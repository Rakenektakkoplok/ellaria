
'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Trophy } from 'lucide-react'

type Entry = {
  rank: number
  score: number
  user: {
    id: string
    username: string
    avatar?: string | null
    level?: number
  }
}

const categories = [
  { id: 'reader', label: 'Pembaca', active: true },
  { id: 'translator', label: 'Translator', active: false },
  { id: 'donator', label: 'Donatur', active: false },
  { id: 'community', label: 'Komunitas', active: false },
]

export default function RankingPodium() {
  const [category, setCategory] = useState('reader')
  const [entries, setEntries] = useState<Entry[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const controller = new AbortController()

    async function loadRanking() {
      setLoading(true)

      try {
        const response = await fetch(
          `/api/leaderboard?category=${category}&limit=5`,
          { cache: 'no-store', signal: controller.signal }
        )

        if (!response.ok) {
          throw new Error(`HTTP error ${response.status}`)
        }

        const result = await response.json()

        if (result.success && Array.isArray(result.data?.entries)) {
          setEntries(result.data.entries)
        } else {
          setEntries([])
        }
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return
        console.error('Failed to fetch ranking:', error)
        setEntries([])
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void loadRanking()
    return () => controller.abort()
  }, [category])

  const ordered = [...entries].sort((a, b) => a.rank - b.rank)

  return (
    <section className="px-3 py-4 sm:px-4 sm:py-6">
      <div className="mx-auto max-w-7xl">
        <div className="mb-3 flex items-center justify-between gap-2 sm:mb-4">
          <div>
            <p className="text-[9px] font-semibold uppercase tracking-[0.2em] text-sky-200/75">
              Ellaria leaderboard
            </p>
            <h2 className="mt-1 text-base font-bold text-white sm:text-xl">
              Ranking
            </h2>
            <p className="mt-1 text-[10px] text-white/50 sm:text-[11px]">
              Pengguna dengan pencapaian tertinggi.
            </p>
          </div>

          <Link
            href="/leaderboard"
            className="liquid-glass inline-flex shrink-0 items-center rounded-xl border border-slate-100/15 bg-slate-100/[0.06] px-3 py-2 text-[10px] font-semibold text-white/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-[4px] transition-colors hover:bg-slate-100/[0.13] sm:text-[11px]"
          >
            Lihat detail ranking
          </Link>
        </div>

        <div className="-mx-3 mb-3 flex gap-2 overflow-x-auto px-3 pb-1 scrollbar-hide sm:mb-5">
          {categories.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={!item.active}
              onClick={() => setCategory(item.id)}
              className={`liquid-glass shrink-0 rounded-xl border px-3 py-2 text-[10px] font-medium backdrop-blur-[3px] transition-colors ${
                category === item.id
                  ? 'border-sky-200/30 bg-sky-200/[0.16] text-slate-100'
                  : item.active
                    ? 'border-slate-100/10 bg-slate-100/[0.045] text-white/60 hover:bg-slate-100/[0.1]'
                    : 'cursor-not-allowed border-white/5 bg-white/[0.02] text-white/25'
              }`}
            >
              {item.label}
              {!item.active && (
                <span className="ml-1 text-[9px] text-white/25">
                  Segera hadir
                </span>
              )}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="liquid-glass rounded-2xl border border-slate-100/10 bg-slate-100/[0.045] p-6 text-center text-xs text-white/50 backdrop-blur-[3px]">
            Memuat ranking...
          </div>
        ) : entries.length === 0 ? (
          <div className="liquid-glass rounded-2xl border border-slate-100/10 bg-slate-100/[0.045] p-6 text-center backdrop-blur-[3px]">
            <Trophy size={23} className="mx-auto mb-2 text-sky-200/75" />
            <p className="text-xs font-semibold text-white/80">
              Ranking belum tersedia
            </p>
            <p className="mt-1 text-[11px] text-white/45">
              Data peringkat akan muncul setelah tersedia.
            </p>
          </div>
        ) : (
          <div className="mx-auto grid max-w-[560px] grid-cols-2 items-start gap-x-3 gap-y-3 sm:gap-x-5">
            {ordered.map((entry) => {
              const isFirst = entry.rank === 1
              const positionClass = isFirst ? 'col-span-2 col-start-1 row-start-1 w-[48%] justify-self-center' : entry.rank === 2 ? 'col-start-1 row-start-2 w-full' : entry.rank === 3 ? 'col-start-2 row-start-2 w-full' : entry.rank === 4 ? 'col-start-1 row-start-3 w-full' : 'col-start-2 row-start-3 w-full'

              return (
                <Link
                  key={entry.user.id}
                  href={`/profile/${encodeURIComponent(entry.user.username)}`}
                  className={`liquid-glass relative flex flex-col items-center overflow-hidden rounded-2xl border px-2 pb-3 pt-3 text-center shadow-[0_6px_18px_rgba(0,0,0,0.10)] backdrop-blur-[4px] transition-colors hover:bg-slate-100/[0.1] ${positionClass} ${
                    isFirst
                      ? 'min-h-[158px] border-sky-200/30 bg-slate-100/[0.09] sm:min-h-[190px]'
                      : 'min-h-[138px] border-slate-100/12 bg-slate-100/[0.045] sm:min-h-[160px]'
                  }`}
                >
                  <div className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent" />

                  <Trophy
                    size={isFirst ? 21 : 17}
                    className={isFirst ? 'mb-1.5 text-sky-200' : 'mb-1.5 text-white/55'}
                  />

                  <span className="mb-1.5 text-[9px] font-bold text-white/65">
                    TOP {entry.rank}
                  </span>

                  <div className="mb-1.5 flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-100/20 bg-slate-100/[0.08] p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] sm:h-14 sm:w-14">
                    <div className="h-full w-full overflow-hidden rounded-xl bg-white/10">
                      {entry.user.avatar ? (
                        <img
                          src={entry.user.avatar}
                          alt={entry.user.username}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-sm text-white/55">
                          {entry.user.username?.charAt(0)?.toUpperCase() || '?'}
                        </div>
                      )}
                    </div>
                  </div>

                  <p className="w-full truncate text-[11px] font-semibold text-white sm:text-xs">
                    {entry.user.username}
                  </p>
                  <p className="mt-0.5 text-[9px] text-white/50">
                    Level {entry.user.level ?? 1}
                  </p>
                  <p className="mt-1.5 text-[9px] font-semibold text-sky-200 sm:text-[10px]">
                    {entry.score.toLocaleString('id-ID')} aktivitas baca
                  </p>
                </Link>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
    
