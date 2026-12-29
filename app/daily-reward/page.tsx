
'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

type Reward = {
  id: string
  day: number
  coins: number
  exp: number
  item: string | null
  frame: string | null
  title: string | null
  banner: string | null
}

type RewardData = {
  claimed: boolean
  streak: number
  day?: number
  reward: Reward | null
  rewardDetails?: { item: string | null; frame: string | null; title: string | null; banner: string | null } | null
}

export default function DailyRewardPage() {
  const router = useRouter()
  const [data, setData] = useState<RewardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [claiming, setClaiming] = useState(false)
  const [error, setError] = useState('')

  const loadReward = useCallback(async () => {
    try {
      setError('')

      const response = await fetch('/api/daily-reward', {
        method: 'GET',
        cache: 'no-store',
      })

      if (response.status === 401) {
        router.replace('/login')
        return
      }
      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal memuat daily reward.')
      }

      setData(result.data)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Terjadi kesalahan.'
      )
    } finally {
      setLoading(false)
    }
  }, [router])

  useEffect(() => {
    loadReward()
  }, [loadReward])

  async function handleClaim() {
    if (claiming || data?.claimed || !data?.reward) return

    try {
      setClaiming(true)
      setError('')

      const response = await fetch('/api/daily-reward', {
        method: 'POST',
      })

      if (response.status === 401) {
        router.replace('/login')
        return
      }
      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal mengklaim reward.')
      }

      setData({
        claimed: true,
        streak: result.data.streak,
        day: result.data.day,
        reward: result.data.reward,
        rewardDetails: result.data.rewardDetails ?? null,
      })
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Terjadi kesalahan.'
      )
      await loadReward()
    } finally {
      setClaiming(false)
    }
  }

  const currentDay = data?.day ?? (
    data ? ((data.streak - 1) % 7) + 1 : 1
  )

  return (
    <main className="min-h-screen bg-[#211923] px-3 py-5 text-white">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/profile"
          className="inline-flex items-center gap-2 text-sm text-white/50 transition hover:text-white"
        >
          <span aria-hidden="true">←</span>
          Kembali ke Profil
        </Link>
        <Link href="/missions" className="mt-3 inline-flex text-sm font-semibold text-[#f3dce8] transition hover:text-[#f3dce8]">
          Lihat Misi Ellaria →
        </Link>

        <section className="liquid-glass mt-6 overflow-hidden rounded-2xl border border-[#e7a9c6]/10 bg-[#382c39]/75 shadow-[0_10px_28px_rgba(3,12,24,0.24)]">
          <div className="relative overflow-hidden bg-gradient-to-br from-[#e7a9c6]/20 via-[#4b3947] to-[#211923] px-4 py-6 text-center">
            <div className="absolute -right-16 -top-20 h-48 w-48 rounded-full bg-[#e7a9c6]/10 blur-3xl" />
            <div className="absolute -bottom-20 -left-16 h-48 w-48 rounded-full bg-[#e7a9c6]/10 blur-3xl" />

            <div className="relative">
              <p className="text-xs font-semibold uppercase tracking-[0.3em] text-[#f3dce8]">
                ELLARIA REWARDS
              </p>

              <h1 className="mt-3 font-[Cambria,Georgia,serif] text-2xl font-bold tracking-tight">
                Daily Reward
              </h1>

              <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-white/55">
                Klaim hadiah harian dan bangun streak untuk mendapatkan
                reward yang lebih besar.
              </p>
            </div>
          </div>

          <div className="p-4 sm:p-4">
            {loading ? (
              <div className="py-16 text-center">
                <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#e7a9c6]/20 border-t-[#e7a9c6]" />
                <p className="mt-4 text-sm text-white/50">
                  Memuat hadiah...
                </p>
              </div>
            ) : error && !data ? (
              <div className="rounded-2xl border border-red-400/20 bg-red-400/5 p-4 text-center">
                <p className="text-sm text-red-300">{error}</p>
                <button
                  onClick={() => {
                    setLoading(true)
                    loadReward()
                  }}
                  className="mt-4 rounded-xl bg-white/10 px-5 py-2 text-sm transition hover:bg-white/15"
                >
                  Coba Lagi
                </button>
              </div>
            ) : data ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <p className="text-xs text-white/45">Current Streak</p>
                    <p className="mt-2 font-[Cambria,Georgia,serif] text-2xl font-bold text-[#f3dce8]">
                      {data.streak} Hari
                    </p>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <p className="text-xs text-white/45">Reward Hari Ini</p>
                    <p className="mt-2 font-[Cambria,Georgia,serif] text-2xl font-bold">
                      Hari {currentDay}
                    </p>
                  </div>
                </div>

                <div className="mt-7">
                  <div className="flex items-center justify-between">
                    <h2 className="font-semibold">Hadiah Mingguan</h2>
                    <span className="text-xs text-white/40">
                      {currentDay}/7
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-7 gap-2">
                    {Array.from({ length: 7 }, (_, index) => {
                      const day = index + 1
                      const active = day === currentDay
                      const completed = data.claimed
                        ? day <= currentDay
                        : day < currentDay

                      return (
                        <div
                          key={day}
                          className={`flex min-w-0 flex-col items-center rounded-xl border px-1 py-3 ${
                            active
                              ? 'border-[#e7a9c6]/50 bg-[#e7a9c6]/[0.13]'
                              : completed
                                ? 'border-[#e7a9c6]/20 bg-[#e7a9c6]/[0.06]'
                                : 'border-white/10 bg-white/[0.02]'
                          }`}
                        >
                          <span className="text-[10px] text-white/45">
                            DAY
                          </span>
                          <span className={`mt-1 text-sm font-bold ${
                            active ? 'text-[#f3dce8]' : 'text-white/75'
                          }`}>
                            {day}
                          </span>
                          <span className="mt-1 text-[10px] text-white/40">
                            {completed ? 'Selesai' : active ? 'Hari ini' : 'Belum'}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>

                <div className="mt-7 rounded-2xl border border-[#e7a9c6]/20 bg-gradient-to-br from-[#e7a9c6]/[0.10] to-transparent p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#f3dce8]">
                    {data.claimed ? 'Hadiah sudah diklaim' : 'Hadiah tersedia'}
                  </p>

                  {data.reward ? (
                    <>
                      <div className="mt-4 grid grid-cols-2 gap-3">
                        <div>
                          <p className="text-xs text-white/45">Coins</p>
                          <p className="mt-1 font-[Cambria,Georgia,serif] text-2xl font-bold">
                            +{data.reward.coins}
                          </p>
                        </div>

                        <div>
                          <p className="text-xs text-white/45">Experience</p>
                          <p className="mt-1 font-[Cambria,Georgia,serif] text-2xl font-bold">
                            +{data.reward.exp} EXP
                          </p>
                        </div>
                      </div>
                      {(data.reward.item || data.reward.frame || data.reward.title || data.reward.banner) && <div className="mt-4 space-y-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-3 text-sm text-white/75">{data.reward.item && <p>Item: {data.rewardDetails?.item || 'Item inventori'}</p>}{data.reward.frame && <p>Avatar Frame: {data.rewardDetails?.frame || 'Frame profil'}</p>}{data.reward.title && <p>Title: {data.rewardDetails?.title || 'Title profil'}</p>}{data.reward.banner && <p>Profile Banner: {data.rewardDetails?.banner || 'Banner profil'}</p>}</div>}
                    </>
                  ) : (
                    <p className="mt-3 text-sm text-white/50">
                      Data hadiah belum tersedia.
                    </p>
                  )}

                  <button
                    onClick={handleClaim}
                    disabled={
                      claiming ||
                      data.claimed ||
                      !data.reward
                    }
                    className="mt-6 w-full rounded-xl bg-[#e7a9c6] px-5 py-3 font-semibold text-[#211923] transition hover:bg-[#f3dce8] disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/40"
                  >
                    {claiming
                      ? 'Memproses...'
                      : data.claimed
                        ? 'Sudah Diklaim Hari Ini'
                        : 'Klaim Daily Reward'}
                  </button>

                  {data.claimed && (
                    <p className="mt-3 text-center text-xs text-emerald-300">
                      Hadiah hari ini berhasil diklaim.
                    </p>
                  )}
                </div>

                {error && (
                  <p className="mt-4 text-center text-sm text-red-300">
                    {error}
                  </p>
                )}

                <p className="mt-5 text-center text-xs leading-5 text-white/35">
                  Reward dapat diklaim satu kali setiap hari mengikuti
                  zona waktu akunmu.
                </p>
              </>
            ) : null}
          </div>
        </section>
      </div>
    </main>
  )
}
