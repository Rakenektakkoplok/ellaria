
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

export default function RankingPodium() {
  const [entries, setEntries] = useState<Entry[]>([])
  const [category, setCategory] = useState('reader')
  const [loading, setLoading] = useState(true)
  const [countdown, setCountdown] = useState(0)

  useEffect(() => {
    const updateCountdown = () => {
      const now = new Date()
      const nextReset = new Date(now)
      nextReset.setUTCHours(0, 0, 0, 0)
      nextReset.setUTCDate(nextReset.getUTCDate() + ((7 - nextReset.getUTCDay()) % 7 || 7))
      setCountdown(Math.max(0, nextReset.getTime() - now.getTime()))
    }
    updateCountdown()
    const timer = window.setInterval(updateCountdown, 1000)
    return () => window.clearInterval(timer)
  }, [])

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
            <p className="text-[9px] font-semibold uppercase tracking-[0.2em] text-[#536b9b]">
              Ellaria leaderboard
            </p>
            <h2 className="mt-1 text-base font-bold text-[#263653] sm:text-xl">
              Ranking
            </h2>
            <p className="mt-1 text-[10px] text-[#64718a] sm:text-[11px]">
              Pengguna dengan pencapaian tertinggi.
            </p>
          </div>

          <Link
            href="/leaderboard"
            className="liquid-glass inline-flex shrink-0 items-center rounded-xl border border-[#97a7d3]/35 bg-white/65 px-3 py-2 text-[10px] font-semibold text-[#34496f] shadow-sm backdrop-blur-xl transition-colors hover:bg-white sm:text-[11px]"
          >
            Lihat detail ranking
          </Link>
        </div>

        <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
          {[{ id: 'reader', label: 'Pembaca' }, { id: 'creator-translator', label: 'Creator & Translator' }, { id: 'donator', label: 'Donatur' }, { id: 'community', label: 'Komunitas' }].map((item) => (
            <button key={item.id} type="button" aria-pressed={category === item.id} onClick={() => setCategory(item.id)} className={`shrink-0 rounded-full border px-3 py-1.5 text-[10px] font-semibold transition ${category === item.id ? 'border-[#536b9b] bg-[#536b9b] text-white' : 'border-[#97a7d3]/35 bg-white/65 text-[#53668e]'}`}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-full border border-[#97a7d3]/35 bg-white/65 px-3 py-1.5 text-[10px] font-semibold text-[#53668e]">Periode: 7 hari terakhir</span>
          <span className="inline-flex items-center rounded-full border border-[#97a7d3]/45 bg-[#97a7d3]/15 px-3 py-1.5 text-[10px] font-semibold tabular-nums text-[#34496f]">Reset dalam {Math.floor(countdown / 86400000)}h {Math.floor((countdown % 86400000) / 3600000).toString().padStart(2, '0')}j {Math.floor((countdown % 3600000) / 60000).toString().padStart(2, '0')}m {Math.floor((countdown % 60000) / 1000).toString().padStart(2, '0')}d</span>
        </div>

        {loading ? (
          <div className="liquid-glass rounded-2xl border border-[#97a7d3]/30 bg-white/75 p-6 text-center text-xs text-[#64718a] backdrop-blur-xl">
            Memuat ranking...
          </div>
        ) : entries.length === 0 ? (
          <div className="liquid-glass rounded-2xl border border-[#97a7d3]/30 bg-white/75 p-6 text-center text-[#263653] backdrop-blur-xl">
            <Trophy size={23} className="mx-auto mb-2 text-[#536b9b]" />
            <p className="text-xs font-semibold text-[#34496f]">
              Ranking belum tersedia
            </p>
            <p className="mt-1 text-[11px] text-[#64718a]">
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
                  className={`liquid-glass relative flex flex-col items-center overflow-hidden rounded-2xl border px-2 pb-3 pt-3 text-center shadow-[0_6px_18px_rgba(0,0,0,0.10)] backdrop-blur-[4px] transition-colors hover:bg-white ${positionClass} ${
                    isFirst
                      ? 'min-h-[158px] border-[#97a7d3]/50 bg-white/90 sm:min-h-[190px]'
                      : 'min-h-[138px] border-[#97a7d3]/30 bg-white/75 sm:min-h-[160px]'
                  }`}
                >
                  <div className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent" />

                  <Trophy
                    size={isFirst ? 21 : 17}
                    className={isFirst ? 'mb-1.5 text-[#536b9b]' : 'mb-1.5 text-[#64718a]'}
                  />

                  <span className="mb-1.5 text-[9px] font-bold text-[#53668e]">
                    TOP {entry.rank}
                  </span>

                  <div className="mb-1.5 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#97a7d3]/35 bg-[#97a7d3]/15 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] sm:h-14 sm:w-14">
                    <div className="h-full w-full overflow-hidden rounded-xl bg-[#97a7d3]/15">
                      {entry.user.avatar ? (
                        <img
                          src={entry.user.avatar}
                          alt={entry.user.username}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-sm text-[#64718a]">
                          {entry.user.username?.charAt(0)?.toUpperCase() || '?'}
                        </div>
                      )}
                    </div>
                  </div>

                  <p className="w-full truncate text-[11px] font-semibold text-[#263653] sm:text-xs">
                    {entry.user.username}
                  </p>
                  <p className="mt-0.5 text-[9px] text-[#64718a]">
                    Level {entry.user.level ?? 1}
                  </p>
                  <p className="mt-1.5 text-[9px] font-semibold text-[#536b9b] sm:text-[10px]">
                    {category === 'donator' ? 'Kontributor' : `${entry.score.toLocaleString('id-ID')} ${category === 'reader' ? 'aktivitas baca' : category === 'creator-translator' ? 'kontribusi' : 'poin komunitas'}`}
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
    
