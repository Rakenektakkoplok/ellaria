
'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Gift, Plus, RefreshCw, ToggleLeft, ToggleRight } from 'lucide-react'

type Voucher = {
  id: string
  code: string
  type: string
  value: { coins?: number }
  maxUses: number
  usedCount: number
  expiresAt: string | null
  isActive: boolean
  createdAt: string
  _count: { redemptions: number }
}

function formatDate(value: string | null) {
  if (!value) return 'Tidak kedaluwarsa'
  return new Date(value).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
}

export default function AdminVouchersPage() {
  const [items, setItems] = useState<Voucher[]>([])
  const [code, setCode] = useState('')
  const [coins, setCoins] = useState('100')
  const [maxUses, setMaxUses] = useState('1')
  const [expiresAt, setExpiresAt] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/admin/vouchers', { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal memuat kode.')
      setItems(result.data || [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat kode.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  async function createVoucher(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/admin/vouchers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, coins, maxUses, expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal membuat kode.')
      setNotice('Kode redeem berhasil dibuat.')
      setCode('')
      setExpiresAt('')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat kode.')
    } finally {
      setSaving(false)
    }
  }

  async function toggle(item: Voucher) {
    if (busyId) return
    setBusyId(item.id)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/admin/vouchers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, isActive: !item.isActive }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal mengubah status.')
      setNotice(result.message)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <main className="min-h-screen px-3 py-5 text-white">
      <div className="mx-auto max-w-5xl">
        <Link href="/admin/dashboard" className="mb-6 inline-flex items-center gap-2 text-sm text-rose-200/70 hover:text-rose-100">
          <ArrowLeft className="h-4 w-4" /> Admin Dashboard
        </Link>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-rose-200/50">Admin / Founder</p>
            <h1 className="mt-1 font-[Cambria,Georgia,serif] text-xl font-bold">Kelola Redeem Code</h1>
            <p className="mt-1 text-sm text-white/45">Buat kode hadiah Coin, atur kuota, dan nonaktifkan kode kapan saja.</p>
          </div>
          <button onClick={load} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-sm text-white/70 hover:bg-white/5 disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        <form onSubmit={createVoucher} className="mb-5 rounded-xl border border-rose-300/15 bg-[#241d27]/85 p-4 shadow-md shadow-rose-950/10 backdrop-blur-md sm:p-5">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-400/10 text-rose-200"><Plus className="h-5 w-5" /></div>
            <div><h2 className="font-semibold">Buat kode baru</h2><p className="text-xs text-white/40">Kode akan langsung aktif setelah dibuat.</p></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs text-white/55">Kode
              <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32))} minLength={4} maxLength={32} required placeholder="ELLARIA-2026" className="mt-2 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-3 text-sm font-semibold tracking-wider text-white outline-none focus:border-rose-300/50" />
            </label>
            <label className="text-xs text-white/55">Hadiah Coin
              <input type="number" min="1" max="1000000000" step="1" required value={coins} onChange={(e) => setCoins(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-3 text-sm text-white outline-none focus:border-rose-300/50" />
            </label>
            <label className="text-xs text-white/55">Batas penggunaan
              <input type="number" min="1" max="1000000" step="1" required value={maxUses} onChange={(e) => setMaxUses(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-3 text-sm text-white outline-none focus:border-rose-300/50" />
            </label>
            <label className="text-xs text-white/55">Kedaluwarsa (opsional)
              <input type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} min={new Date(Date.now() + 60000).toISOString().slice(0, 16)} className="mt-2 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-3 text-sm text-white outline-none focus:border-rose-300/50" />
            </label>
          </div>
          <button type="submit" disabled={saving || code.trim().length < 4} className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl bg-rose-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-rose-400 disabled:opacity-50">
            {saving ? <><RefreshCw className="h-4 w-4 animate-spin" /> Membuat...</> : <><Gift className="h-4 w-4" /> Buat Redeem Code</>}
          </button>
        </form>

        {notice && <p className="mb-4 rounded-xl border border-emerald-400/20 bg-emerald-400/[0.07] p-3 text-sm text-emerald-200">{notice}</p>}
        {error && <p role="alert" className="mb-4 rounded-xl border border-red-400/20 bg-red-400/[0.07] p-3 text-sm text-red-200">{error}</p>}

        <section className="overflow-hidden rounded-xl border border-white/10 bg-[#211a24]/80 backdrop-blur-xl">
          <div className="border-b border-white/10 px-5 py-4"><h2 className="font-semibold">Daftar kode</h2><p className="mt-1 text-xs text-white/40">Menampilkan hingga 100 kode terbaru.</p></div>
          {loading ? <div className="p-10 text-center text-sm text-white/45">Memuat kode...</div> : items.length === 0 ? <div className="p-10 text-center text-sm text-white/45">Belum ada redeem code.</div> : (
            <div className="divide-y divide-white/[0.06]">
              {items.map((item) => {
                const coinsValue = Number(item.value?.coins || 0)
                const exhausted = item.usedCount >= item.maxUses
                return <div key={item.id} className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="break-all font-mono text-sm font-bold tracking-wider text-rose-100">{item.code}</p>
                      <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${item.isActive && !exhausted ? 'bg-emerald-400/10 text-emerald-200' : 'bg-white/10 text-white/40'}`}>{!item.isActive ? 'Nonaktif' : exhausted ? 'Kuota habis' : 'Aktif'}</span>
                    </div>
                    <p className="mt-2 text-sm text-white/70">+{coinsValue.toLocaleString('id-ID')} Coin <span className="text-white/30">·</span> {item.usedCount}/{item.maxUses} digunakan</p>
                    <p className="mt-1 text-xs text-white/35">Kedaluwarsa: {formatDate(item.expiresAt)} <span className="text-white/20">·</span> Dibuat {formatDate(item.createdAt)}</p>
                  </div>
                  <button onClick={() => toggle(item)} disabled={busyId === item.id || (exhausted && !item.isActive)} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-xs font-semibold text-white/70 transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-35">
                    {busyId === item.id ? <RefreshCw className="h-4 w-4 animate-spin" /> : item.isActive ? <ToggleRight className="h-4 w-4 text-emerald-300" /> : <ToggleLeft className="h-4 w-4" />}
                    {item.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                </div>
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
