'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { ArrowLeft, Plus, RefreshCw, Save, Tags } from 'lucide-react'

type Genre = {
  id: string
  name: string
  slug: string
  isActive: boolean
  createdAt: string
  _count?: { series: number }
}

function makeSlug(value: string) {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export default function AdminGenresPage() {
  const [genres, setGenres] = useState<Genre[]>([])
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [customSlug, setCustomSlug] = useState(false)
  const [editingId, setEditingId] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/admin/genres', { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal memuat genre.')
      setGenres(Array.isArray(result.data) ? result.data : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat genre.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  function resetForm() {
    setName('')
    setSlug('')
    setCustomSlug(false)
    setEditingId('')
  }

  function beginEdit(item: Genre) {
    setEditingId(item.id)
    setName(item.name)
    setSlug(item.slug)
    setCustomSlug(true)
    setNotice('')
    setError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/admin/genres', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          name: name.trim(),
          slug: (customSlug ? slug : makeSlug(name)).trim(),
        }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal menyimpan genre.')
      setNotice(result.message || 'Genre berhasil disimpan.')
      resetForm()
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan genre.')
    } finally {
      setSaving(false)
    }
  }

  async function toggleActive(item: Genre) {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/admin/genres', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, isActive: !item.isActive }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal mengubah status genre.')
      setNotice(result.message || 'Status genre diperbarui.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status genre.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-5xl px-3 pb-24 pt-4 text-white sm:px-5">
      <Link href="/admin/dashboard" className="mb-5 inline-flex items-center gap-2 text-sm text-white/55 transition hover:text-white">
        <ArrowLeft size={16} /> Admin Dashboard
      </Link>

      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[#B8CDE2]">
            <Tags size={18} />
            <span className="text-xs font-semibold uppercase tracking-[0.16em]">Content Management</span>
          </div>
          <h1 className="mt-2 text-2xl font-semibold">Manajemen Genre</h1>
          <p className="mt-1 text-sm text-white/50">Buat, edit, dan aktifkan genre untuk pengelompokan karya Ellaria.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading || saving} className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm text-white/70 hover:bg-white/[0.08] disabled:opacity-40">
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </header>

      <form onSubmit={save} className="mb-5 rounded-2xl border border-white/10 bg-white/[0.035] p-4">
        <h2 className="text-sm font-semibold">{editingId ? 'Edit Genre' : 'Tambah Genre'}</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs text-white/45">Nama genre</span>
            <input required maxLength={40} value={name} onChange={(event) => {
              const value = event.target.value
              setName(value)
              if (!customSlug) setSlug(makeSlug(value))
            }} placeholder="Contoh: Fantasi" className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-3 text-sm text-white outline-none focus:border-[#9FB8D4]/50" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-white/45">Slug URL</span>
            <input required maxLength={50} value={slug} onChange={(event) => {
              setCustomSlug(true)
              setSlug(makeSlug(event.target.value))
            }} placeholder="fantasi" className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-3 text-sm text-white outline-none focus:border-[#9FB8D4]/50" />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="submit" disabled={saving || !name.trim() || !slug.trim()} className="inline-flex items-center gap-2 rounded-xl bg-[#9FB8D4] px-4 py-2.5 text-sm font-semibold text-[#101b2b] disabled:opacity-40">
            {editingId ? <Save size={15} /> : <Plus size={15} />}
            {saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Tambah Genre'}
          </button>
          {editingId && <button type="button" onClick={resetForm} disabled={saving} className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-white/65">Batal Edit</button>}
        </div>
      </form>

      {error && <p role="alert" className="mb-3 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
      {notice && <p role="status" className="mb-3 rounded-xl border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-200">{notice}</p>}

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Daftar Genre</h2>
          <span className="text-xs text-white/40">{genres.length} genre</span>
        </div>
        {loading ? (
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-7 text-center text-sm text-white/45">Memuat genre...</div>
        ) : genres.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-7 text-center text-sm text-white/45">Belum ada genre.</div>
        ) : genres.map((item) => (
          <article key={item.id} className="flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.035] p-3 sm:flex-row sm:items-center sm:p-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-[#E5EDF4]">{item.name}</h3>
                <span className={item.isActive ? 'rounded-full bg-emerald-400/10 px-2 py-1 text-[11px] text-emerald-200' : 'rounded-full bg-white/10 px-2 py-1 text-[11px] text-white/45'}>{item.isActive ? 'Aktif' : 'Nonaktif'}</span>
              </div>
              <p className="mt-1 break-all text-xs text-white/40">/{item.slug} · {item._count?.series ?? 0} karya</p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button type="button" onClick={() => beginEdit(item)} disabled={saving} className="rounded-xl border border-white/10 px-3 py-2 text-xs text-white/70 hover:bg-white/5 disabled:opacity-40">Edit</button>
              <button type="button" onClick={() => void toggleActive(item)} disabled={saving} className="rounded-xl border border-[#9FB8D4]/20 bg-[#9FB8D4]/10 px-3 py-2 text-xs text-[#DCE9F7] hover:bg-[#9FB8D4]/15 disabled:opacity-40">{item.isActive ? 'Nonaktifkan' : 'Aktifkan'}</button>
            </div>
          </article>
        ))}
      </section>
    </main>
  )
}
