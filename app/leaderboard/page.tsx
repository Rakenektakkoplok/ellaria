
'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  Trophy,
  Medal,
  RefreshCw,
} from 'lucide-react'

type Entry = {
  id: string
  rank: number
  score: number
  user: {
    id: string
    username: string
    avatar?: string | null
    level: number
  }
}

const categories = [
  { id: 'reader', label: 'Pembaca' },
  { id: 'creator-translator', label: 'Creator & Translator' },
  { id: 'donator', label: 'Donatur' },
  { id: 'community', label: 'Komunitas' },
]

export default function LeaderboardPage() {
  const [category, setCategory] = useState('reader')
  const [entries, setEntries] = useState<Entry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function loadLeaderboard() {
      setLoading(true)
      setError(false)

      try {
        const response = await fetch(
          `/api/leaderboard?category=${category}&limit=1000`,
          {
            cache: 'no-store',
            signal: controller.signal,
          }
        )

        const result = await response.json()

        if (!response.ok || !result.success) {
          throw new Error('Gagal memuat ranking')
        }

        setEntries(result.data.entries || [])
      } catch (err) {
        if (
          err instanceof Error &&
          err.name === 'AbortError'
        ) {
          return
        }

        setEntries([])
        setError(true)
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void loadLeaderboard()

    return () => controller.abort()
  }, [category, reloadKey])

  const refresh = () => {
    setReloadKey((value) => value + 1)
  }

  return (
    <main className="ellaria-home-redesign min-h-screen bg-[#eaf0f2] px-3 pb-8 pt-4 text-[#263653] md:px-5 md:pt-6">
      <div className="mx-auto max-w-4xl">
        <Link
          href="/"
          className="mb-4 inline-flex items-center gap-2 rounded-xl border border-[#97a7d3]/35 bg-white/75 px-3 py-2 text-xs font-semibold text-[#53668e] transition hover:bg-white hover:text-[#263653]"
        >
          <ArrowLeft size={15} />
          Kembali ke Beranda
        </Link>

        <div className="mb-5">
          <div className="mb-2 flex items-center gap-2 text-[#536b9b]">
            <Trophy size={18} />
            <span className="text-[10px] font-semibold uppercase tracking-[0.2em]">
              Ellaria leaderboard
            </span>
          </div>

          <h1 className="font-[Cambria,Georgia,serif] text-2xl font-bold text-[#263653] md:text-3xl">
            Ranking
          </h1>

          <p className="mt-2 text-sm text-[#64718a]">
            Peringkat berdasarkan kontribusi di Ellaria selama 7 hari terakhir.
          </p>
        </div>

        <div className="mb-4 flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
          {categories.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setCategory(item.id)}
              className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                category === item.id
                  ? 'border border-[#536b9b] bg-[#536b9b] text-white'
                  : 'border border-[#97a7d3]/35 bg-white/75 text-[#53668e]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold">
              Ranking {categories.find((item) => item.id === category)?.label}
            </h2>
            <p className="mt-1 text-[11px] text-[#64718a]">
              {category === 'reader' ? 'Aktivitas membaca' : category === 'creator-translator' ? 'Seri yang diterbitkan dan tugas terjemahan yang disetujui' : category === 'donator' ? 'Total Top Up yang berhasil dibayar' : 'Kontribusi postingan, komentar, reaksi, dan pesan grup'} dalam 7 hari terakhir.
            </p>
          </div>

          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-xl border border-[#97a7d3]/35 bg-white/70 px-3 py-2 text-[10px] font-semibold text-[#53668e] transition hover:bg-white disabled:opacity-40"
          >
            <RefreshCw
              size={12}
              className={loading ? 'animate-spin' : ''}
            />
            Perbarui
          </button>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-[#97a7d3]/30 bg-white/80 p-7 text-center shadow-sm">
            <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-[#97a7d3]/20 border-t-[#536b9b]" />
            <p className="mt-4 text-xs text-[#64718a]">
              Memuat data ranking...
            </p>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-rose-300/40 bg-white/80 p-7 text-center">
            <p className="text-sm font-semibold text-[#263653]">
              Ranking gagal dimuat
            </p>
            <p className="mt-2 text-xs text-[#64718a]">
              Periksa koneksi lalu coba lagi.
            </p>
            <button
              type="button"
              onClick={refresh}
              className="mt-5 rounded-xl bg-[#536b9b] px-4 py-2 text-xs font-semibold text-white"
            >
              Coba lagi
            </button>
          </div>
        ) : entries.length === 0 ? (
          <div className="rounded-2xl border border-[#97a7d3]/30 bg-white/80 p-7 text-center shadow-sm">
            <Trophy
              size={30}
              className="mx-auto text-[#8799bd]"
            />
            <p className="mt-4 text-sm font-semibold text-white/75">
              Belum ada data ranking
            </p>
            <p className="mt-2 text-xs text-[#64718a]">
              Data akan muncul setelah perhitungan ranking tersedia.
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-[#97a7d3]/30 bg-white/80 shadow-sm">
            <div className="divide-y divide-[#97a7d3]/20">
              {entries.map((entry) => (
                <Link
                  key={entry.id}
                  href={`/profile/${encodeURIComponent(entry.user.username)}`}
                  className="flex items-center gap-2.5 px-3 py-3 transition hover:bg-[#97a7d3]/10 sm:px-4"
                >
                  <div className="flex w-8 shrink-0 justify-center">
                    {entry.rank <= 3 ? (
                      <Medal
                        size={21}
                        className={
                          entry.rank === 1
                            ? 'text-[#536b9b]'
                            : entry.rank === 2
                              ? 'text-[#8799bd]'
                              : 'text-[#a77b68]'
                        }
                      />
                    ) : (
                      <span className="text-sm font-semibold tabular-nums text-white/40">
                        {entry.rank}
                      </span>
                    )}
                  </div>

                  <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#97a7d3]/30 bg-[#97a7d3]/15">
                    {entry.user.avatar ? (
                      <img
                        src={entry.user.avatar}
                        alt={entry.user.username}
                        className="h-full w-full rounded-full object-cover"
                      />
                    ) : (
                      <span className="font-semibold text-[#536b9b]">
                        {entry.user.username.charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[#263653]">
                      {entry.user.username}
                    </p>
                    <p className="mt-1 text-[10px] text-[#64718a]">
                      Level {entry.user.level}
                    </p>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="text-sm font-bold text-[#34496f]">
                      {category === 'donator' ? 'Kontributor' : entry.score.toLocaleString('id-ID')}
                    </p>
                    <p className="text-[9px] text-[#8793a8]">
                      {category === 'reader' ? 'AKTIVITAS BACA' : category === 'creator-translator' ? 'KONTRIBUSI' : category === 'donator' ? 'DUKUNGAN' : 'POIN KOMUNITAS'}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        <p className="mt-4 text-center text-[10px] leading-relaxed text-[#8793a8]">
          Ranking diperbarui berdasarkan data aktivitas 7 hari terakhir. Ranking donatur diurutkan berdasarkan total Top Up berhasil; nominal pribadi tidak ditampilkan.
        </p>
      </div>
    </main>
  )
}
