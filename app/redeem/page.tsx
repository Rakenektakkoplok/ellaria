
'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Gift, Ticket, Coins, RefreshCw } from 'lucide-react'

export default function RedeemPage() {
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [balance, setBalance] = useState<number | null>(null)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading || !code.trim()) return
    setLoading(true)
    setNotice('')
    setError('')
    try {
      const response = await fetch('/api/vouchers/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Kode gagal ditukarkan.')
      setNotice(result.message)
      setBalance(result.data?.balance ?? null)
      setCode('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan. Coba lagi.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen px-3 py-5 text-white">
      <div className="mx-auto max-w-xl">
        <Link href="/coins" className="mb-5 inline-flex items-center gap-2 text-sm text-rose-200/70 transition hover:text-rose-100">
          <ArrowLeft className="h-4 w-4" /> Kembali ke Coin Center
        </Link>
        <section className="overflow-hidden rounded-2xl border border-rose-300/15 bg-[#241d27]/85 shadow-md shadow-rose-950/15 backdrop-blur-md">
          <div className="border-b border-white/10 bg-gradient-to-br from-rose-400/15 via-rose-500/5 to-transparent p-4 sm:p-5">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-200/20 bg-rose-300/10 text-rose-200">
              <Gift className="h-7 w-7" />
            </div>
            <h1 className="mt-3 text-xl font-bold tracking-tight">Redeem Code</h1>
            <p className="mt-2 max-w-md text-sm leading-6 text-slate-300/65">
              Tukarkan kode hadiah resmi Ellaria untuk mendapatkan Ellaria Coin.
            </p>
          </div>
          <form onSubmit={submit} className="space-y-4 p-4 sm:p-5">
            <label className="block text-sm font-medium text-white/80" htmlFor="redeem-code">Kode hadiah</label>
            <div className="relative">
              <Ticket className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-rose-200/45" />
              <input
                id="redeem-code"
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32))}
                placeholder="MASUKKAN-KODE"
                autoComplete="off"
                maxLength={32}
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-4 pl-12 pr-4 text-base font-semibold tracking-[0.12em] text-white outline-none transition placeholder:text-white/20 focus:border-rose-300/50 focus:bg-rose-300/[0.04]"
              />
            </div>
            <button type="submit" disabled={loading || code.trim().length < 4}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-500 px-5 py-3.5 font-semibold text-white transition hover:bg-rose-400 disabled:cursor-not-allowed disabled:opacity-45">
              {loading ? <><RefreshCw className="h-4 w-4 animate-spin" /> Memproses...</> : <><Coins className="h-4 w-4" /> Tukarkan Kode</>}
            </button>
            {notice && <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/[0.08] p-4 text-sm text-emerald-200">{notice}{balance !== null && <p className="mt-2 font-semibold">Saldo terbaru: {balance.toLocaleString('id-ID')} Coin</p>}</div>}
            {error && <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/[0.07] p-4 text-sm text-red-200">{error}</p>}
            <p className="text-center text-xs leading-5 text-white/35">Setiap kode hanya dapat digunakan satu kali per akun. Kode juga dapat memiliki batas kuota dan tanggal kedaluwarsa.</p>
          </form>
        </section>
      </div>
    </main>
  )
}
