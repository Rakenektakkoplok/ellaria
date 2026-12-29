'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { ArrowLeft, Bell, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react'

type Announcement = { id: string; content: string; isActive: boolean; createdAt: string; updatedAt: string }
const field = 'w-full rounded-xl border border-white/10 bg-[#172638] px-4 py-3 text-sm text-white outline-none focus:border-[#9FB8D4]/50'

export default function AdminAnnouncementsPage() {
  const [items, setItems] = useState<Announcement[]>([])
  const [content, setContent] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [isActive, setIsActive] = useState(true)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const response = await fetch('/api/admin/announcements', { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal memuat pengumuman.')
      setItems(Array.isArray(result.data) ? result.data : [])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Terjadi kesalahan.')
    } finally { setLoading(false) }
  }, [])

  useEffect(() => { void load() }, [load])

  function resetForm() { setEditingId(null); setContent(''); setIsActive(true) }

  function edit(item: Announcement) {
    setEditingId(item.id); setContent(item.content); setIsActive(item.isActive); setNotice(''); setError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!content.trim()) { setError('Isi pengumuman wajib diisi.'); return }
    setSaving(true); setError(''); setNotice('')
    try {
      const response = await fetch('/api/admin/announcements', {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...(editingId ? { id: editingId } : {}), content: content.trim(), isActive }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal menyimpan pengumuman.')
      setNotice(editingId ? 'Pengumuman berhasil diperbarui.' : 'Pengumuman berhasil dibuat.')
      resetForm()
      await load()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Terjadi kesalahan.') }
    finally { setSaving(false) }
  }

  async function toggle(item: Announcement) {
    setError(''); setNotice('')
    try {
      const response = await fetch('/api/admin/announcements', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id, isActive: !item.isActive }) })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal mengubah status.')
      await load()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Terjadi kesalahan.') }
  }

  async function remove(item: Announcement) {
    if (!window.confirm('Hapus pengumuman ini? Tindakan tidak dapat dibatalkan.')) return
    setError(''); setNotice('')
    try {
      const response = await fetch('/api/admin/announcements?id=' + encodeURIComponent(item.id), { method: 'DELETE' })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal menghapus pengumuman.')
      setNotice('Pengumuman berhasil dihapus.')
      if (editingId === item.id) resetForm()
      await load()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Terjadi kesalahan.') }
  }

  return (
    <main className="min-h-screen bg-[#101b2b] px-3 py-5 text-white sm:px-5">
      <div className="mx-auto max-w-4xl">
        <Link href="/admin/dashboard" className="mb-5 inline-flex items-center gap-2 text-sm text-[#DCE9F7]"><ArrowLeft size={16}/> Dashboard</Link>
        <header className="mb-4"><div className="flex items-center gap-2 text-[#DCE9F7]"><Bell size={18}/><span className="text-xs font-semibold uppercase tracking-widest">Admin Control</span></div><h1 className="mt-1 font-[Cambria,Georgia,serif] text-xl font-bold">Pengumuman Berjalan</h1><p className="mt-1 text-sm text-white/55">Buat, edit, aktifkan, nonaktifkan, dan hapus pengumuman yang tampil di Ellaria.</p></header>
        {(error || notice) && <p role={error ? 'alert' : 'status'} className={`mb-4 rounded-xl border p-3 text-sm ${error ? 'border-red-300/20 bg-red-400/10 text-red-200' : 'border-emerald-300/20 bg-emerald-400/10 text-emerald-200'}`}>{error || notice}</p>}
        <form onSubmit={save} className="mb-4 space-y-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3"><h2 className="font-[Cambria,Georgia,serif] font-semibold">{editingId ? 'Edit Pengumuman' : 'Buat Pengumuman'}</h2>{editingId && <button type="button" onClick={resetForm} className="inline-flex items-center gap-1 text-xs text-white/60"><X size={14}/> Batal edit</button>}</div>
          <textarea className={field} rows={4} maxLength={2000} value={content} onChange={e=>setContent(e.target.value)} placeholder="Tulis informasi atau pengumuman untuk pengguna Ellaria..." />
          <div className="flex flex-wrap items-center justify-between gap-3"><label className="flex items-center gap-2 text-sm text-white/70"><input type="checkbox" checked={isActive} onChange={e=>setIsActive(e.target.checked)} className="accent-rose-200"/> Tampilkan pengumuman</label><button disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-[#9FB8D4] px-5 py-3 text-sm font-semibold text-[#101b2b] disabled:opacity-50"><Plus size={16}/>{saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Terbitkan Pengumuman'}</button></div>
        </form>
        <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
          <div className="flex items-center justify-between border-b border-white/10 p-4"><h2 className="font-[Cambria,Georgia,serif] font-semibold">Daftar Pengumuman ({items.length})</h2><button onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 text-xs text-[#DCE9F7] disabled:opacity-50"><RefreshCw size={14} className={loading ? 'animate-spin' : ''}/> Muat ulang</button></div>
          {loading ? <p className="p-8 text-center text-sm text-white/50">Memuat...</p> : items.length === 0 ? <p className="p-8 text-center text-sm text-white/50">Belum ada pengumuman.</p> : <div className="divide-y divide-white/10">{items.map(item=><article key={item.id} className="space-y-3 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><span className={`rounded-full border px-3 py-1 text-xs ${item.isActive ? 'border-emerald-300/20 bg-emerald-300/10 text-emerald-200' : 'border-white/10 bg-white/5 text-white/50'}`}>{item.isActive ? 'Sedang ditampilkan' : 'Nonaktif'}</span><time className="text-xs text-white/40">{new Date(item.updatedAt || item.createdAt).toLocaleString('id-ID')}</time></div><p className="whitespace-pre-wrap break-words text-sm leading-6 text-white/80">{item.content}</p><div className="flex flex-wrap gap-2"><button onClick={()=>edit(item)} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-white/75 hover:bg-white/5"><Pencil size={14}/> Edit</button><button onClick={()=>void toggle(item)} className="rounded-lg border border-[#9FB8D4]/20 px-3 py-2 text-xs text-[#DCE9F7] hover:bg-[#9FB8D4]/10">{item.isActive ? 'Nonaktifkan' : 'Tampilkan'}</button><button onClick={()=>void remove(item)} className="inline-flex items-center gap-2 rounded-lg border border-red-300/20 px-3 py-2 text-xs text-red-200 hover:bg-red-400/10"><Trash2 size={14}/> Hapus</button></div></article>)}</div>}
        </section>
      </div>
    </main>
  )
}
