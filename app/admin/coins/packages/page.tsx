'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Coins, Plus, RefreshCw, Save, ToggleLeft } from 'lucide-react'

type CoinPackage = {
  id: string
  name: string
  description: string | null
  coins: number
  price: number
  isActive: boolean
  createdAt: string
  _count: { payments: number }
}

type PackageForm = {
  name: string
  description: string
  coins: string
  price: string
}

const emptyForm: PackageForm = { name: '', description: '', coins: '', price: '' }

function rupiah(value: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value)
}

function coinNumber(value: number) {
  return new Intl.NumberFormat('id-ID').format(value)
}

export default function AdminCoinPackagesPage() {
  const [packages, setPackages] = useState<CoinPackage[]>([])
  const [form, setForm] = useState<PackageForm>(emptyForm)
  const [editingId, setEditingId] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const loadPackages = useCallback(async () => {
    try {
      setLoading(true)
      setError('')
      const response = await fetch('/api/admin/coins/packages', { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal memuat paket koin.')
      }
      setPackages(Array.isArray(result.data) ? result.data : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat paket koin.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadPackages()
  }, [loadPackages])

  function resetForm() {
    setForm(emptyForm)
    setEditingId('')
  }

  function editPackage(item: CoinPackage) {
    setEditingId(item.id)
    setForm({
      name: item.name,
      description: item.description || '',
      coins: String(item.coins),
      price: String(item.price),
    })
    setError('')
    setMessage('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function savePackage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      setSaving(true)
      setError('')
      setMessage('')
      const response = await fetch('/api/admin/coins/packages', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(editingId ? { id: editingId, isActive: packages.find((item) => item.id === editingId)?.isActive ?? true } : {}),
          name: form.name,
          description: form.description,
          coins: Number(form.coins),
          price: Number(form.price),
        }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal menyimpan paket.')
      }
      setMessage(result.message || 'Paket berhasil disimpan.')
      resetForm()
      await loadPackages()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan paket.')
    } finally {
      setSaving(false)
    }
  }

  async function toggleActive(item: CoinPackage) {
    try {
      setSaving(true)
      setError('')
      setMessage('')
      const response = await fetch('/api/admin/coins/packages', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: item.id,
          name: item.name,
          description: item.description || '',
          coins: item.coins,
          price: item.price,
          isActive: !item.isActive,
        }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal mengubah status paket.')
      }
      setMessage(result.message || 'Status paket diperbarui.')
      await loadPackages()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status paket.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="min-h-screen bg-[#241d27] px-3 py-4 text-white md:px-6">
      <div className="mx-auto max-w-6xl">
        <Link href="/admin/dashboard" className="mb-5 inline-flex items-center gap-2 text-sm text-rose-200/70 transition hover:text-rose-100">
          <ArrowLeft className="h-4 w-4" /> Kembali ke Dashboard
        </Link>

        <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-rose-200/55">Ellaria Finance</p>
            <h1 className="mt-1 font-[Cambria,Georgia,serif] text-xl font-bold tracking-tight md:text-2xl">Kelola Paket Coin</h1>
            <p className="mt-2 max-w-2xl text-sm text-rose-200/60">Atur jumlah koin, harga Rupiah, dan ketersediaan paket yang tampil di Coin Center.</p>
          </div>
          <button type="button" onClick={loadPackages} disabled={loading || saving} className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm text-rose-100 transition hover:bg-white/[0.08] disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </header>

        {error && <div className="mb-5 rounded-xl border border-rose-300/15 bg-rose-400/10 p-4 text-sm text-rose-200">{error}</div>}
        {message && <div className="mb-5 rounded-xl border border-emerald-300/15 bg-emerald-400/10 p-4 text-sm text-emerald-200">{message}</div>}

        <section className="mb-5 rounded-xl border border-rose-200/10 bg-gradient-to-br from-rose-300/[0.08] to-rose-500/[0.03] p-4 shadow-md shadow-black/10">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-200/10 bg-rose-300/10 text-rose-200"><Coins className="h-5 w-5" /></div>
            <div>
              <h2 className="font-semibold">{editingId ? 'Edit Paket' : 'Buat Paket Baru'}</h2>
              <p className="text-xs text-rose-200/50">Harga disimpan sebagai Rupiah utuh, tanpa desimal.</p>
            </div>
          </div>

          <form onSubmit={savePackage} className="grid gap-4 md:grid-cols-2">
            <label className="space-y-2 text-sm text-rose-100/75">
              Nama paket
              <input required maxLength={80} value={form.name} onChange={(e) => setForm((v) => ({ ...v, name: e.target.value }))} placeholder="Contoh: Paket Pemula" className="w-full rounded-xl border border-white/10 bg-[#160f18]/80 px-4 py-3 text-white outline-none transition focus:border-rose-300/40" />
            </label>
            <label className="space-y-2 text-sm text-rose-100/75">
              Deskripsi
              <input maxLength={240} value={form.description} onChange={(e) => setForm((v) => ({ ...v, description: e.target.value }))} placeholder="Keterangan singkat (opsional)" className="w-full rounded-xl border border-white/10 bg-[#160f18]/80 px-4 py-3 text-white outline-none transition focus:border-rose-300/40" />
            </label>
            <label className="space-y-2 text-sm text-rose-100/75">
              Jumlah Coin
              <input required type="number" min="1" step="1" value={form.coins} onChange={(e) => setForm((v) => ({ ...v, coins: e.target.value }))} placeholder="100" className="w-full rounded-xl border border-white/10 bg-[#160f18]/80 px-4 py-3 text-white outline-none transition focus:border-rose-300/40" />
            </label>
            <label className="space-y-2 text-sm text-rose-100/75">
              Harga (Rupiah)
              <input required type="number" min="1" step="1" value={form.price} onChange={(e) => setForm((v) => ({ ...v, price: e.target.value }))} placeholder="10000" className="w-full rounded-xl border border-white/10 bg-[#160f18]/80 px-4 py-3 text-white outline-none transition focus:border-rose-300/40" />
            </label>
            <div className="flex flex-wrap gap-2 md:col-span-2">
              <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-500/90 px-5 py-3 text-sm font-semibold text-white transition hover:bg-rose-400 disabled:opacity-50">
                {saving ? <RefreshCw className="h-4 w-4 animate-spin" /> : editingId ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                {saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Tambah Paket'}
              </button>
              {editingId && <button type="button" onClick={resetForm} className="rounded-xl border border-white/10 px-5 py-3 text-sm text-rose-200 transition hover:bg-white/5">Batal Edit</button>}
            </div>
          </form>
        </section>

        <section className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.025]">
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
            <div>
              <h2 className="font-semibold">Daftar Paket</h2>
              <p className="mt-1 text-xs text-rose-200/45">{packages.length} paket terdaftar</p>
            </div>
          </div>
          {loading ? (
            <div className="p-10 text-center text-sm text-rose-200/50">Memuat paket...</div>
          ) : packages.length === 0 ? (
            <div className="p-10 text-center text-sm text-rose-200/50">Belum ada paket. Buat paket pertama di atas.</div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {packages.map((item) => (
                <article key={item.id} className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold">{item.name}</h3>
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${item.isActive ? 'bg-emerald-300/10 text-emerald-200' : 'bg-rose-200/10 text-rose-200/55'}`}>{item.isActive ? 'Aktif' : 'Nonaktif'}</span>
                    </div>
                    <p className="mt-1 text-sm text-rose-200/55">{item.description || 'Tanpa deskripsi'}</p>
                    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                      <span className="font-semibold text-rose-200">{coinNumber(item.coins)} Coin</span>
                      <span className="text-rose-100/75">{rupiah(item.price)}</span>
                      <span className="text-xs text-rose-200/40">{item._count.payments} pembayaran terkait</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button type="button" onClick={() => editPackage(item)} disabled={saving} className="rounded-xl border border-white/10 px-4 py-2.5 text-xs font-semibold text-rose-100 transition hover:bg-white/5 disabled:opacity-50">Edit</button>
                    <button type="button" onClick={() => toggleActive(item)} disabled={saving} className="inline-flex items-center gap-2 rounded-xl border border-rose-200/15 px-4 py-2.5 text-xs font-semibold text-rose-100 transition hover:bg-rose-200/10 disabled:opacity-50">
                      <ToggleLeft className="h-4 w-4" /> {item.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
        <p className="mt-4 text-xs leading-5 text-rose-200/40">Catatan: paket tidak dihapus permanen agar riwayat pembayaran lama tetap utuh. Harga dan jumlah coin tidak dapat diubah saat masih ada pembayaran yang menunggu.</p>
      </div>
    </main>
  )
}
