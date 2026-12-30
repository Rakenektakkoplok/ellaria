'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Coins, RefreshCw, Search } from 'lucide-react'

type Transaction = {
  id: string
  type: string
  amount: number
  balance: number
  referenceId: string | null
  description: string | null
  createdAt: string
  user: { id: string; username: string; email: string }
}
type Pagination = { page: number; limit: number; total: number; totalPages: number }

const labels: Record<string, string> = {
  TOPUP: 'Top up', PURCHASE: 'Pembelian', REWARD: 'Reward',
  ADMIN_GRANT: 'Pemberian Admin', REFUND: 'Refund', BONUS: 'Bonus',
}
function number(value: number) { return new Intl.NumberFormat('id-ID').format(value) }

export default function AdminCoinTransactionsPage() {
  const [items, setItems] = useState<Transaction[]>([])
  const [pagination, setPagination] = useState<Pagination>({ page: 1, limit: 30, total: 0, totalPages: 1 })
  const [type, setType] = useState('ALL')
  const [draftQuery, setDraftQuery] = useState('')
  const [query, setQuery] = useState('')
  const [netAmount, setNetAmount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async (page = 1) => {
    setLoading(true); setError('')
    try {
      const params = new URLSearchParams({ page: String(page), limit: '30', type })
      if (query) params.set('q', query)
      const response = await fetch('/api/admin/coins/transactions?' + params.toString(), { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal memuat transaksi.')
      setItems(Array.isArray(result.data) ? result.data : [])
      setPagination(result.pagination || { page, limit: 30, total: 0, totalPages: 1 })
      setNetAmount(result.summary?.netAmount ?? 0)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal memuat transaksi.')
      setItems([])
    } finally { setLoading(false) }
  }, [type, query])

  useEffect(() => { void load(1) }, [load])

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-3 pb-24 pt-4 text-white sm:px-5">
      <Link href="/founder" className="mb-5 inline-flex items-center gap-2 text-sm text-white/55 hover:text-white"><ArrowLeft size={16}/> Founder Control</Link>
      <header className="mb-5">
        <div className="flex items-center gap-2 text-[#B8CDE2]"><Coins size={18}/><span className="text-xs font-semibold uppercase tracking-[0.16em]">Keuangan Ellaria</span></div>
        <h1 className="mt-2 text-2xl font-semibold">Riwayat Coins</h1>
        <p className="mt-1 text-sm text-white/50">Telusuri perubahan saldo, sumber transaksi, dan saldo setelah setiap transaksi.</p>
      </header>

      <section className="mb-4 grid gap-3 rounded-2xl border border-white/10 bg-white/[0.035] p-3 sm:grid-cols-[1fr_190px_auto]">
        <label className="block"><span className="mb-1 block text-xs text-white/45">Cari pengguna, referensi, atau deskripsi</span><input value={draftQuery} onChange={event => setDraftQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') setQuery(draftQuery.trim()) }} placeholder="Username / email / ID referensi" className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm outline-none focus:border-[#9FB8D4]/50"/></label>
        <label className="block"><span className="mb-1 block text-xs text-white/45">Jenis transaksi</span><select value={type} onChange={event => setType(event.target.value)} className="w-full rounded-xl border border-white/10 bg-[#182435] px-3 py-2.5 text-sm outline-none"><option value="ALL">Semua jenis</option><option value="TOPUP">Top up</option><option value="PURCHASE">Pembelian</option><option value="REWARD">Reward</option><option value="ADMIN_GRANT">Pemberian Admin</option><option value="REFUND">Refund</option><option value="BONUS">Bonus</option></select></label>
        <button type="button" onClick={() => setQuery(draftQuery.trim())} disabled={loading} className="mt-auto inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#9FB8D4] px-4 py-2.5 text-sm font-semibold text-[#101b2b] disabled:opacity-50"><Search size={15}/> Cari</button>
      </section>

      <section className="mb-4 grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-white/[0.035] p-3"><p className="text-xs text-white/45">Jumlah catatan sesuai filter</p><p className="mt-1 text-xl font-semibold">{number(pagination.total)}</p></div>
        <div className="rounded-xl border border-white/10 bg-white/[0.035] p-3"><p className="text-xs text-white/45">Akumulasi nominal transaksi sesuai filter</p><p className="mt-1 text-xl font-semibold">{netAmount < 0 ? '−' : '+'}{number(Math.abs(netAmount))} Coins</p></div>
      </section>

      {error && <p role="alert" className="mb-3 rounded-xl border border-red-300/20 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
      <div className="mb-3 flex justify-end"><button type="button" onClick={() => void load(pagination.page)} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-white/65 disabled:opacity-40"><RefreshCw size={14} className={loading ? 'animate-spin' : ''}/> Segarkan</button></div>
      {loading ? <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center text-sm text-white/45">Memuat transaksi...</div> : items.length === 0 ? <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center text-sm text-white/45">Belum ada transaksi yang cocok.</div> : (
        <div className="space-y-2">{items.map(item => <article key={item.id} className="rounded-2xl border border-white/10 bg-white/[0.035] p-3 sm:p-4">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
            <div className="min-w-0"><p className="text-sm font-semibold">{labels[item.type] || item.type} · <span className={item.amount >= 0 ? 'text-emerald-200' : 'text-rose-200'}>{item.amount >= 0 ? '+' : ''}{number(item.amount)} Coins</span></p><p className="mt-1 text-xs text-white/55">@{item.user.username} · Saldo setelah transaksi: {number(item.balance)} Coins</p><p className="mt-1 break-words text-xs text-white/40">{item.description || 'Tanpa deskripsi'}{item.referenceId ? ' · Ref: ' + item.referenceId : ''}</p></div>
            <time className="shrink-0 text-xs text-white/35">{new Date(item.createdAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</time>
          </div>
        </article>)}</div>
      )}
      <footer className="mt-5 flex flex-col items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:flex-row"><p className="text-xs text-white/45">Halaman {pagination.page} dari {Math.max(1, pagination.totalPages)}</p><div className="flex gap-2"><button type="button" onClick={() => void load(pagination.page - 1)} disabled={loading || pagination.page <= 1} className="rounded-xl border border-white/10 px-4 py-2 text-xs text-white/70 disabled:opacity-35">Sebelumnya</button><button type="button" onClick={() => void load(pagination.page + 1)} disabled={loading || pagination.page >= pagination.totalPages} className="rounded-xl border border-white/10 px-4 py-2 text-xs text-white/70 disabled:opacity-35">Berikutnya</button></div></footer>
    </main>
  )
}
