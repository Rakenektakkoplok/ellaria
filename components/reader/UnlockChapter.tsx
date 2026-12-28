'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Lock, Coins, Loader2, AlertCircle, CheckCircle2, Clock3 } from 'lucide-react'

type Props = {
  chapterId: string
  coinPrice: number
  waitEnabled?: boolean
  waitSeconds?: number
}

function formatTime(total: number) {
  const value = Math.max(0, total)
  const hours = Math.floor(value / 3600)
  const minutes = Math.floor((value % 3600) / 60)
  const seconds = value % 60
  return hours > 0
    ? [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':')
    : [minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':')
}

export default function UnlockChapter({ chapterId, coinPrice, waitEnabled = false, waitSeconds = 0 }: Props) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [remaining, setRemaining] = useState(0)
  const [waitToken, setWaitToken] = useState('')
  const waitStorageKey = `ellaria:chapter-wait:${chapterId}`
  const [error, setError] = useState('')
  const [needsLogin, setNeedsLogin] = useState(false)
  const [success, setSuccess] = useState(false)

  const claimWait = useCallback(async () => {
    if (loading || success) return
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/chapters/wait', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chapterId, action: 'claim', token: waitToken }),
      })
      const result = await response.json()
      if (response.status === 401) {
        setNeedsLogin(true)
        throw new Error('Masuk ke akun Ellaria untuk melanjutkan.')
      }
      if (response.status === 425) {
        setRemaining(Math.max(1, Number(result.remainingSeconds) || 1))
        return
      }
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal membuka chapter.')
      window.localStorage.removeItem(waitStorageKey)
      setWaitToken('')
      setWaiting(false)
      setSuccess(true)
      router.refresh()
    } catch (err) {
      setWaiting(false)
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan.')
    } finally {
      setLoading(false)
    }
  }, [chapterId, loading, router, success, waitStorageKey, waitToken])

  useEffect(() => {
    if (!waitEnabled) return
    let active = true
    async function loadWait() {
      try {
        const savedToken = window.localStorage.getItem(waitStorageKey)
        if (!savedToken) return
        const response = await fetch('/api/chapters/wait', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chapterId, action: 'status', token: savedToken }),
        })
        const result = await response.json()
        if (!active) return
        if (!response.ok || !result.success || !result.waiting) {
          window.localStorage.removeItem(waitStorageKey)
          return
        }
        setWaitToken(savedToken)
        setWaiting(true)
        setRemaining(Math.max(0, Number(result.remainingSeconds) || 0))
      } catch {
        // A failed status lookup does not erase the locally saved wait token.
      }
    }
    void loadWait()
    return () => { active = false }
  }, [chapterId, waitEnabled, waitStorageKey])

  useEffect(() => {
    if (!waiting || remaining <= 0) return
    const timer = window.setTimeout(() => setRemaining((value) => Math.max(0, value - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [waiting, remaining])

  useEffect(() => {
    if (waiting && remaining === 0 && !loading && !success) void claimWait()
  }, [waiting, remaining, loading, success, claimWait])

  async function unlock() {
    setLoading(true)
    setError('')
    setNeedsLogin(false)
    try {
      const response = await fetch('/api/chapters/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chapterId }),
      })
      const result = await response.json()
      if (response.status === 401) {
        setNeedsLogin(true)
        throw new Error('Masuk ke akun Ellaria untuk membuka chapter.')
      }
      if (response.status === 402) throw new Error('Coin kamu tidak cukup. Kamu bisa menunggu gratis atau mengisi saldo Coin.')
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal membuka chapter.')
      setSuccess(true)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan.')
    } finally {
      setLoading(false)
    }
  }

  async function startWait() {
    setLoading(true)
    setError('')
    setNeedsLogin(false)
    try {
      const response = await fetch('/api/chapters/wait', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chapterId, action: 'start' }),
      })
      const result = await response.json()
      if (response.status === 401) {
        setNeedsLogin(true)
        throw new Error('Masuk ke akun Ellaria untuk menggunakan waktu tunggu.')
      }
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal memulai waktu tunggu.')
      if (typeof result.token !== 'string' || !result.token) throw new Error('Sesi waktu tunggu tidak valid.')
      window.localStorage.setItem(waitStorageKey, result.token)
      setWaitToken(result.token)
      setWaiting(true)
      setRemaining(Math.max(0, Number(result.remainingSeconds) || 0))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="flex min-h-[75vh] items-center justify-center bg-[#241d27] px-5 py-12 text-white">
      <section className="w-full max-w-md rounded-3xl border border-rose-100/10 bg-white/[0.04] p-6 text-center backdrop-blur-xl sm:p-7">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-rose-100/10 bg-rose-200/10 text-rose-200"><Lock size={30} /></div>
        <h1 className="mt-5 text-xl font-bold">Chapter Premium</h1>
        <p className="mt-2 text-sm leading-6 text-white/50">Buka chapter menggunakan Ellaria Coins atau gunakan waktu tunggu gratis jika tersedia.</p>

        <div className="my-6 flex items-center justify-center gap-2 rounded-xl border border-rose-100/15 bg-rose-100/[0.06] px-4 py-4">
          <Coins className="text-[#f3c1d7]" size={21} />
          <span className="text-lg font-bold text-[#f3c1d7]">{coinPrice} Coin</span>
        </div>

        {error && <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-300/20 bg-red-400/10 p-3 text-left text-sm text-red-200"><AlertCircle size={17} className="mt-0.5 shrink-0" /><span>{error}</span></div>}
        {success && <div className="mb-4 flex items-center justify-center gap-2 text-sm text-emerald-200"><CheckCircle2 size={17} />Chapter berhasil dibuka.</div>}

        {needsLogin ? (
          <Link href="/login" className="block w-full rounded-xl bg-[#f3c1d7] px-4 py-3 font-semibold text-black">Masuk ke Ellaria</Link>
        ) : (
          <>
            <button type="button" onClick={unlock} disabled={loading || success || waiting} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#f3c1d7] px-4 py-3 font-semibold text-black transition hover:bg-rose-100 disabled:opacity-50">
              {loading && !waiting && <Loader2 size={17} className="animate-spin" />}
              {loading && !waiting ? 'Memproses...' : 'Buka dengan Coin'}
            </button>

            {waitEnabled && !success && (
              <div className="mt-3 rounded-2xl border border-rose-100/15 bg-rose-100/[0.04] p-4 text-left">
                <div className="flex items-center gap-2 text-sm font-semibold text-rose-100"><Clock3 size={17} />Buka gratis dengan waktu tunggu</div>
                <p className="mt-1 text-xs leading-5 text-white/45">Tunggu sampai hitung mundur selesai. Chapter terbuka tanpa memotong Coin.</p>
                {waiting ? (
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <span className="text-sm text-white/65">Sisa waktu</span>
                    <span className="font-mono text-lg font-bold tabular-nums text-rose-100">{formatTime(remaining)}</span>
                  </div>
                ) : waitToken ? (
                  <button type="button" onClick={claimWait} disabled={loading} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200/25 bg-rose-200/10 px-4 py-3 text-sm font-semibold text-rose-100 transition hover:bg-rose-200/15 disabled:opacity-50">
                    {loading ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                    Coba buka chapter lagi
                  </button>
                ) : (
                  <button type="button" onClick={startWait} disabled={loading} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200/25 bg-rose-200/10 px-4 py-3 text-sm font-semibold text-rose-100 transition hover:bg-rose-200/15 disabled:opacity-50">
                    {loading ? <Loader2 size={16} className="animate-spin" /> : <Clock3 size={16} />}
                    Mulai waktu tunggu ({formatTime(waitSeconds)})
                  </button>
                )}
              </div>
            )}
          </>
        )}

        <Link href="/coins" className="mt-4 block text-sm text-white/45 transition hover:text-[#f3c1d7]">Buka Coin Center</Link>
      </section>
    </main>
  )
}
