'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'

type UserMission = { id: string; progress: number; completed: boolean; completedAt: string | null }
type Mission = {
  id: string
  title: string
  description: string | null
  type: string
  requirement: number
  rewardCoins: number
  rewardExp: number
  rewardItem: string | null
  rewardFrame: string | null
  rewardTitle: string | null
  rewardBanner: string | null
  rewardDetails?: { item: string | null; frame: string | null; title: string | null; banner: string | null }
  userMissions: UserMission[]
}
type Tab = 'ALL' | 'DAILY' | 'WEEKLY' | 'SPECIAL'

export default function MissionsPage() {
  const [missions, setMissions] = useState<Mission[]>([])
  const [tab, setTab] = useState<Tab>('ALL')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')

  const loadMissions = useCallback(async (refresh = false) => {
    try {
      if (refresh) setRefreshing(true)
      else setLoading(true)
      setError('')
      const response = await fetch('/api/missions?type=ALL', { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal memuat misi.')
      setMissions(Array.isArray(result.data) ? result.data : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => { void loadMissions() }, [loadMissions])

  const visibleMissions = useMemo(() => {
    if (tab === 'ALL') return missions
    if (tab === 'DAILY' || tab === 'WEEKLY') return missions.filter((mission) => mission.type === tab)
    return missions.filter((mission) => mission.type !== 'DAILY' && mission.type !== 'WEEKLY')
  }, [missions, tab])

  const completedCount = missions.filter((mission) => mission.userMissions[0]?.completed).length
  const tabs: { id: Tab; label: string }[] = [
    { id: 'ALL', label: 'Semua' },
    { id: 'DAILY', label: 'Harian' },
    { id: 'WEEKLY', label: 'Mingguan' },
    { id: 'SPECIAL', label: 'Khusus' },
  ]

  return (
    <main className="min-h-screen bg-[#211923] px-3 py-5 text-white">
      <div className="mx-auto max-w-4xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/coins" className="text-sm text-white/55 transition hover:text-white">← Kembali ke Coin Center</Link>
          <button type="button" onClick={() => void loadMissions(true)} disabled={refreshing || loading} className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-[#f3dce8] transition hover:bg-white/[0.08] disabled:opacity-50">
            {refreshing ? 'Memperbarui...' : 'Perbarui Misi'}
          </button>
        </div>

        <section className="mt-6 overflow-hidden rounded-2xl border border-[#e7a9c6]/15 bg-[#382c39]/75">
          <div className="border-b border-white/[0.06] bg-gradient-to-br from-[#e7a9c6]/15 via-[#4b3947] to-[#211923] px-4 py-6 sm:px-8">
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[#f3dce8]/80">ELLARIA REWARDS</p>
            <h1 className="mt-3 font-[Cambria,Georgia,serif] text-2xl font-bold tracking-tight">Misi Ellaria</h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-white/55">
              Selesaikan aktivitas di Ellaria untuk mendapatkan Coin, EXP, dan hadiah koleksi seperti item, avatar frame, title, atau banner. Progres tersimpan otomatis selama kamu menggunakan akun yang sama.
            </p>
            <div className="mt-6 grid max-w-sm grid-cols-2 gap-3">
              <div className="rounded-2xl border border-white/10 bg-black/10 p-3">
                <p className="text-xs text-white/45">Misi tersedia</p><p className="mt-1 font-[Cambria,Georgia,serif] text-2xl font-bold">{missions.length}</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-black/10 p-3">
                <p className="text-xs text-white/45">Selesai</p><p className="mt-1 font-[Cambria,Georgia,serif] text-2xl font-bold text-[#f3dce8]">{completedCount}</p>
              </div>
            </div>
          </div>

          <div className="p-3 sm:p-3">
            <div className="flex gap-2 overflow-x-auto pb-2">
              {tabs.map((item) => (
                <button key={item.id} type="button" onClick={() => setTab(item.id)} className={`shrink-0 rounded-xl border px-3 py-2 text-xs font-medium transition ${tab === item.id ? 'border-[#e7a9c6]/30 bg-[#e7a9c6]/10 text-[#f3dce8]' : 'border-white/10 bg-white/[0.03] text-white/55 hover:text-white'}`}>
                  {item.label}
                </button>
              ))}
            </div>

            {loading ? (
              <div className="py-16 text-center text-sm text-white/45">Memuat misi...</div>
            ) : error ? (
              <div className="mt-5 rounded-2xl border border-red-400/20 bg-red-400/5 p-3 text-center">
                <p className="text-sm text-red-200">{error}</p>
                <button type="button" onClick={() => void loadMissions()} className="mt-4 rounded-xl bg-white/10 px-3 py-2 text-xs transition hover:bg-white/15">Coba Lagi</button>
              </div>
            ) : visibleMissions.length === 0 ? (
              <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.02] px-5 py-12 text-center">
                <p className="font-semibold">Belum ada misi di kategori ini</p>
                <p className="mt-2 text-sm text-white/45">Misi baru akan muncul di sini saat tersedia.</p>
              </div>
            ) : (
              <div className="mt-5 grid gap-3">
                {visibleMissions.map((mission) => {
                  const userMission = mission.userMissions[0]
                  const progress = Math.max(0, userMission?.progress ?? 0)
                  const requirement = Math.max(1, mission.requirement)
                  const percent = Math.min(100, Math.round((progress / requirement) * 100))
                  const completed = Boolean(userMission?.completed)
                  return (
                    <article key={mission.id} className="rounded-2xl border border-white/10 bg-white/[0.025] p-3 sm:p-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-semibold">{mission.title}</h2>
                            <span className="rounded-full border border-[#e7a9c6]/15 bg-[#e7a9c6]/[0.06] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#f3dce8]/75">
                              {mission.type === 'DAILY' ? 'Harian' : mission.type === 'WEEKLY' ? 'Mingguan' : mission.type}
                            </span>
                          </div>
                          {mission.description && <p className="mt-2 text-sm leading-6 text-white/50">{mission.description}</p>}
                        </div>
                        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${completed ? 'bg-emerald-400/10 text-emerald-200' : 'bg-white/[0.06] text-white/55'}`}>
                          {completed ? 'Selesai' : 'Berlangsung'}
                        </span>
                      </div>
                      <div className="mt-4">
                        <div className="mb-2 flex items-center justify-between text-xs">
                          <span className="text-white/45">Progres</span>
                          <span className="tabular-nums text-white/70">{Math.min(progress, requirement)} / {requirement}</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-white/[0.07]">
                          <div className="h-full rounded-full bg-gradient-to-r from-[#e7a9c6] to-[#f3dce8] transition-all" style={{ width: `${percent}%` }} />
                        </div>
                      </div>
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/55">
                          {mission.rewardCoins > 0 && <span>+{mission.rewardCoins} Coin</span>}
                          {mission.rewardExp > 0 && <span>+{mission.rewardExp} EXP</span>}
                          {mission.rewardItem && <span>Item: {mission.rewardDetails?.item || 'Item inventori'}</span>}
                          {mission.rewardFrame && <span>Frame: {mission.rewardDetails?.frame || 'Avatar Frame'}</span>}
                          {mission.rewardTitle && <span>Title: {mission.rewardDetails?.title || 'Title profil'}</span>}
                          {mission.rewardBanner && <span>Banner: {mission.rewardDetails?.banner || 'Profile Banner'}</span>}
                          {mission.rewardCoins <= 0 && mission.rewardExp <= 0 && !mission.rewardItem && !mission.rewardFrame && !mission.rewardTitle && !mission.rewardBanner && <span>Reward khusus</span>}
                        </div>
                        <span className="text-[11px] text-[#f3dce8]/50">{completed ? 'Hadiah sudah diberikan' : 'Hadiah otomatis saat selesai'}</span>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
            <p className="mt-6 text-center text-xs leading-5 text-white/35">
              Progres dan hadiah diproses oleh server. Memuat ulang halaman tidak menggandakan reward.
            </p>
          </div>
        </section>
      </div>
    </main>
  )
}
