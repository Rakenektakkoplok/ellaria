'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { ArrowLeft, Frame, BadgeCheck, Save, RefreshCw } from 'lucide-react'

type Cosmetic = { id: string; name: string; description: string | null; price: number; isAvailable: boolean; category?: string; color?: string | null }
type Kind = 'frame' | 'title'
type Draft = { kind: Kind; name: string; description: string; category: string; color: string; price: number; isAvailable: boolean }
const empty: Draft = { kind: 'frame', name: '', description: '', category: 'GENERAL', color: '#C3D9EF', price: 0, isAvailable: false }
const field = 'w-full rounded-xl border border-white/10 bg-slate-950/50 px-3 py-2.5 text-sm text-white outline-none focus:border-sky-300/50'

export default function FounderCosmeticsPage() {
  const [frames, setFrames] = useState<Cosmetic[]>([])
  const [titles, setTitles] = useState<Cosmetic[]>([])
  const [draft, setDraft] = useState<Draft>(empty)
  const [editing, setEditing] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const response = await fetch('/api/founder/cosmetics', { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal memuat katalog.')
      setFrames(result.data.frames); setTitles(result.data.titles)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Terjadi kesalahan.') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { void load() }, [load])

  function edit(kind: Kind, item: Cosmetic) {
    setEditing(item.id)
    setDraft({ kind, name: item.name, description: item.description || '', category: item.category || 'GENERAL', color: item.color || '#C3D9EF', price: item.price, isAvailable: item.isAvailable })
    setNotice(''); setError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('')
    try {
      const payload = { kind: draft.kind, name: draft.name.trim(), description: draft.description.trim() || null, category: draft.category, color: draft.color, price: draft.price, isAvailable: draft.isAvailable }
      const response = await fetch('/api/founder/cosmetics', { method: editing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(editing ? { id: editing, data: payload } : payload) })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal menyimpan kosmetik.')
      setNotice(result.message || 'Berhasil disimpan.'); setDraft(empty); setEditing(null); await load()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Terjadi kesalahan.') }
    finally { setSaving(false) }
  }

  return <main className="mx-auto min-h-screen max-w-5xl px-4 py-8 text-white">
    <Link href="/founder" className="mb-5 inline-flex items-center gap-2 text-sm text-white/55 hover:text-white"><ArrowLeft size={16}/> Founder Control</Link>
    <header className="mb-6"><p className="text-xs font-semibold uppercase tracking-[.18em] text-sky-300">Founder Control</p><h1 className="mt-2 text-2xl font-bold">Shop & Kosmetik</h1><p className="mt-2 text-sm text-white/50">Atur katalog Avatar Frame dan Title, harga Ellaria Coin, serta ketersediaan di Shop.</p></header>
    {error && <p role="alert" className="mb-4 rounded-xl border border-red-300/20 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
    {notice && <p role="status" className="mb-4 rounded-xl border border-emerald-300/20 bg-emerald-400/10 p-3 text-sm text-emerald-200">{notice}</p>}
    <section className="rounded-2xl border border-sky-200/10 bg-slate-900/55 p-4">
      <h2 className="mb-4 font-semibold">{editing ? 'Edit kosmetik' : 'Tambah kosmetik'}</h2>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-white/55">Jenis<select className={field+' mt-1'} value={draft.kind} onChange={e=>setDraft({...draft,kind:e.target.value as Kind})}><option value="frame">Avatar Frame</option><option value="title">Title</option></select></label>
        <label className="text-xs text-white/55">Nama<input required minLength={2} maxLength={80} className={field+' mt-1'} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
        <label className="text-xs text-white/55 sm:col-span-2">Deskripsi<textarea rows={2} maxLength={300} className={field+' mt-1'} value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/></label>
        {draft.kind === 'frame' ? <label className="text-xs text-white/55">Kategori<input className={field+' mt-1'} value={draft.category} onChange={e=>setDraft({...draft,category:e.target.value})}/></label> : <label className="text-xs text-white/55">Warna Title<input type="color" className={field+' mt-1 h-10'} value={draft.color} onChange={e=>setDraft({...draft,color:e.target.value})}/></label>}
        <label className="text-xs text-white/55">Harga (Coins)<input type="number" min={0} max={100000000} required className={field+' mt-1'} value={draft.price} onChange={e=>setDraft({...draft,price:Math.max(0,Number(e.target.value)||0)})}/></label>
        <label className="flex items-center gap-2 self-end pb-2 text-sm text-white/70"><input type="checkbox" checked={draft.isAvailable} onChange={e=>setDraft({...draft,isAvailable:e.target.checked})} className="accent-sky-400"/> Tampilkan di Shop</label>
        <div className="flex gap-2 sm:col-span-2"><button disabled={saving} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-3 text-sm font-semibold disabled:opacity-50"><Save size={15}/>{saving?'Menyimpan...':editing?'Simpan perubahan':'Tambah ke katalog'}</button>{editing && <button type="button" onClick={()=>{setEditing(null);setDraft(empty)}} className="rounded-xl border border-white/10 px-4 text-sm text-white/70">Batal</button>}</div>
      </form>
    </section>
    <div className="mt-5 flex items-center justify-between"><h2 className="font-semibold">Katalog terdaftar</h2><button onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 text-xs text-white/55"><RefreshCw size={13}/> Segarkan</button></div>
    {loading ? <p className="py-8 text-center text-sm text-white/45">Memuat katalog...</p> : <div className="mt-3 grid gap-4 md:grid-cols-2">
      <Catalog title="Avatar Frame" icon="frame" items={frames} onEdit={item=>edit('frame',item)}/>
      <Catalog title="Title" icon="title" items={titles} onEdit={item=>edit('title',item)}/>
    </div>}
    <p className="mt-5 text-xs leading-5 text-white/35">Produk baru disembunyikan dari Shop secara default. Aktifkan ketersediaan setelah harga dan aset kosmetik siap. Item yang sudah dibeli tetap tersimpan di Inventory meskipun katalog dinonaktifkan.</p>
  </main>
}

function Catalog({title,icon,items,onEdit}:{title:string;icon:'frame'|'title';items:Cosmetic[];onEdit:(item:Cosmetic)=>void}) {
  const Icon = icon === 'frame' ? Frame : BadgeCheck
  return <section className="rounded-2xl border border-white/10 bg-slate-900/45 p-4"><div className="mb-3 flex items-center gap-2"><Icon size={17} className="text-sky-300"/><h3 className="font-semibold">{title}</h3><span className="text-xs text-white/35">{items.length}</span></div>{items.length===0?<p className="py-5 text-center text-xs text-white/40">Belum ada produk.</p>:<div className="space-y-2">{items.map(item=><article key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[.025] p-3"><div className="min-w-0"><p className="truncate text-sm font-medium">{item.name}</p><p className="mt-1 text-[11px] text-white/45">{item.price.toLocaleString('id-ID')} Coins · {item.isAvailable?'Tampil di Shop':'Disembunyikan'}</p></div><button onClick={()=>onEdit(item)} className="rounded-lg border border-sky-300/20 px-3 py-2 text-xs text-sky-100">Edit</button></article>)}</div>}</section>
}
