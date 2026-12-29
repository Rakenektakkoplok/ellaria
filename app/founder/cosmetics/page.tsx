'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { ArrowLeft, Frame, BadgeCheck, Save, RefreshCw } from 'lucide-react'

type Cosmetic = { id: string; name: string; description: string | null; price: number; isAvailable: boolean; category?: string; color?: string | null; image?: string | null; style?: string }
type Kind = 'frame' | 'title' | 'banner' | 'bannerEffect' | 'chatBubble'
type Draft = { kind: Kind; name: string; description: string; category: string; color: string; image: string; style: string; price: number; isAvailable: boolean }
const empty: Draft = { kind: 'frame', name: '', description: '', category: 'GENERAL', color: '#F7DCE5', image: '', style: 'aurora', price: 0, isAvailable: false }
const field = 'w-full rounded-xl border border-white/10 bg-[#211923]/80 px-3 py-2.5 text-sm text-white outline-none focus:border-[#e7a9c6]/50'

export default function FounderCosmeticsPage() {
  const [frames, setFrames] = useState<Cosmetic[]>([])
  const [titles, setTitles] = useState<Cosmetic[]>([])
  const [banners, setBanners] = useState<Cosmetic[]>([])
  const [bannerEffects, setBannerEffects] = useState<Cosmetic[]>([])
  const [chatBubbles, setChatBubbles] = useState<Cosmetic[]>([])
  const [draft, setDraft] = useState<Draft>(empty)
  const [editing, setEditing] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const response = await fetch('/api/founder/cosmetics', { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal memuat katalog.')
      setFrames(result.data.frames); setTitles(result.data.titles); setBanners(result.data.banners || []); setBannerEffects(result.data.bannerEffects || []); setChatBubbles(result.data.chatBubbles || [])
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Terjadi kesalahan.') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { void load() }, [load])

  function edit(kind: Kind, item: Cosmetic) {
    setEditing(item.id)
    setDraft({ kind, name: item.name, description: item.description || '', category: item.category || 'GENERAL', color: item.color || '#F7DCE5', image: item.image || '', style: item.style || (kind === 'chatBubble' ? 'ice-glass' : 'aurora'), price: item.price, isAvailable: item.isAvailable })
    setNotice(''); setError('')
  }

  async function uploadFrameImage(file: File) {
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type) || file.size > 3 * 1024 * 1024) {
      setError('Pilih JPG, PNG, WebP, atau GIF maksimal 3 MB.')
      return
    }
    setUploadingImage(true); setError(''); setNotice('')
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Gagal membaca gambar.'))
        reader.onerror = () => reject(new Error('Gagal membaca gambar.'))
        reader.readAsDataURL(file)
      })
      const response = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file: dataUrl, fileName: file.name, mimeType: file.type, folder: 'cosmetics' }),
      })
      const result = await response.json()
      if (!response.ok || !result.success || !result.data?.url) throw new Error(result.message || 'Upload gambar gagal.')
      setDraft(current => ({ ...current, image: result.data.url }))
      setNotice('Gambar frame berhasil diunggah.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Upload gambar gagal.')
    } finally {
      setUploadingImage(false)
    }
  }

  async function archive(kind: Kind, id: string) {
    if (!window.confirm('Arsipkan kosmetik ini dari Shop? Item yang sudah dimiliki pengguna tetap tersimpan.')) return
    setError(''); setNotice('')
    try {
      const response = await fetch('/api/founder/cosmetics', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, id }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal mengarsipkan kosmetik.')
      setNotice(result.message || 'Kosmetik berhasil diarsipkan.')
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal mengarsipkan kosmetik.')
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('')
    try {
      if (draft.kind === 'banner' && !draft.image) { setError('Gambar banner wajib diunggah.'); setSaving(false); return }
      const payload = { kind: draft.kind, name: draft.name.trim(), description: draft.description.trim() || null, category: draft.category, color: draft.color, image: draft.image || null, style: draft.style, price: draft.price, isAvailable: draft.isAvailable }
      const response = await fetch('/api/founder/cosmetics', { method: editing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(editing ? { id: editing, data: payload } : payload) })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal menyimpan kosmetik.')
      setNotice(result.message || 'Berhasil disimpan.'); setDraft(empty); setEditing(null); await load()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Terjadi kesalahan.') }
    finally { setSaving(false) }
  }

  return <main className="mx-auto min-h-screen max-w-5xl px-3 py-5 text-white">
    <Link href="/founder" className="mb-5 inline-flex items-center gap-2 text-sm text-white/55 hover:text-white"><ArrowLeft size={16}/> Founder Control</Link>
    <header className="mb-4"><p className="text-xs font-semibold uppercase tracking-[.18em] text-[#e7a9c6]">Founder Control</p><h1 className="mt-1 font-[Cambria,Georgia,serif] text-xl font-bold">Shop & Kosmetik</h1><p className="mt-2 text-sm text-white/50">Atur katalog Avatar Frame, Profile Banner, Banner Effects, Chat Bubble, dan Title, harga Ellaria Coin, serta ketersediaan di Shop.</p></header>
    {error && <p role="alert" className="mb-4 rounded-xl border border-red-300/20 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
    {notice && <p role="status" className="mb-4 rounded-xl border border-emerald-300/20 bg-emerald-400/10 p-3 text-sm text-emerald-200">{notice}</p>}
    <section className="rounded-xl border border-[#d9a0bd]/10 bg-[#211923]/80 p-3">
      <h2 className="mb-4 font-[Cambria,Georgia,serif] font-semibold">{editing ? 'Edit kosmetik' : 'Tambah kosmetik'}</h2>
      <form onSubmit={submit} className="grid gap-2.5 sm:grid-cols-2">
        <label className="text-xs text-white/55">Jenis<select className={field+' mt-1'} value={draft.kind} onChange={e=>{const kind=e.target.value as Kind;setDraft({...draft,kind,style:kind==='chatBubble'?'ice-glass':kind==='bannerEffect'?'aurora':draft.style})}}><option value="frame">Avatar Frame</option><option value="title">Title</option><option value="banner">Profile Banner</option><option value="bannerEffect">Banner Effect</option><option value="chatBubble">Chat Bubble</option></select></label>
        <label className="text-xs text-white/55">Nama<input required minLength={2} maxLength={80} className={field+' mt-1'} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
        <label className="text-xs text-white/55 sm:col-span-2">Deskripsi<textarea rows={2} maxLength={300} className={field+' mt-1'} value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/></label>
        {draft.kind === 'bannerEffect' || draft.kind === 'chatBubble' ? <label className="text-xs text-white/55">{draft.kind === 'chatBubble' ? 'Gaya border bubble' : 'Jenis animasi'}<select className={field+' mt-1'} value={draft.style} onChange={e=>setDraft({...draft,style:e.target.value})}>{draft.kind === 'chatBubble' ? <><option value="ice-glass">Ice Glass</option><option value="frost-line">Frost Line</option><option value="silver-wave">Silver Wave</option><option value="midnight">Midnight</option></> : <><option value="aurora">Aurora</option><option value="shimmer">Shimmer</option><option value="ice-flow">Ice Flow</option><option value="soft-glow">Soft Glow</option></>}</select></label> : draft.kind === 'frame' ? <label className="text-xs text-white/55">Kategori<input className={field+' mt-1'} value={draft.category} onChange={e=>setDraft({...draft,category:e.target.value})}/></label> : draft.kind === 'title' ? <label className="text-xs text-white/55">Warna Title<input type="color" className={field+' mt-1 h-10'} value={draft.color} onChange={e=>setDraft({...draft,color:e.target.value})}/></label> : <div className="hidden" />}
        {(draft.kind === 'frame' || draft.kind === 'banner') && <div className="text-xs text-white/55 sm:col-span-2"><span>{draft.kind === 'banner' ? 'Gambar Profile Banner' : 'Gambar Avatar Frame'}</span><div className="mt-2 flex flex-wrap items-center gap-3"><div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#211923]/80">{draft.image ? <img src={draft.image} alt="Preview frame" className="h-full w-full object-contain"/> : <Frame size={24} className="text-white/30"/>}</div><div className="min-w-0 flex-1"><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={uploadingImage} className="block w-full text-xs text-white/60 file:mr-3 file:rounded-lg file:border-0 file:bg-[#e7a9c6]/15 file:px-3 file:py-2 file:text-xs file:text-[#f3dce8]" onChange={e=>{const file=e.target.files?.[0];if(file)void uploadFrameImage(file);e.currentTarget.value=''}}/><p className="mt-1 text-[10px] text-white/35">{uploadingImage?'Mengunggah gambar...':'JPG, PNG, WebP, GIF · Maksimal 3 MB'}</p>{draft.image&&<button type="button" onClick={()=>setDraft({...draft,image:''})} className="mt-1 text-[10px] text-red-200/70">Hapus gambar</button>}</div></div></div>}
        <label className="text-xs text-white/55">Harga (Coins)<input type="number" min={0} max={100000000} required className={field+' mt-1'} value={draft.price} onChange={e=>setDraft({...draft,price:Math.max(0,Number(e.target.value)||0)})}/></label>
        <label className="flex items-center gap-2 self-end pb-2 text-sm text-white/70"><input type="checkbox" checked={draft.isAvailable} onChange={e=>setDraft({...draft,isAvailable:e.target.checked})} className="accent-rose-400"/> Tampilkan di Shop</label>
        <div className="flex gap-2 sm:col-span-2"><button disabled={saving} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-500 px-4 py-3 text-sm font-semibold disabled:opacity-50"><Save size={15}/>{saving?'Menyimpan...':editing?'Simpan perubahan':'Tambah ke katalog'}</button>{editing && <button type="button" onClick={()=>{setEditing(null);setDraft(empty)}} className="rounded-xl border border-white/10 px-4 text-sm text-white/70">Batal</button>}</div>
      </form>
    </section>
    <div className="mt-5 flex items-center justify-between"><h2 className="font-[Cambria,Georgia,serif] font-semibold">Katalog terdaftar</h2><button onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 text-xs text-white/55"><RefreshCw size={13}/> Segarkan</button></div>
    {loading ? <p className="py-8 text-center text-sm text-white/45">Memuat katalog...</p> : <div className="mt-3 grid gap-4 md:grid-cols-2">
      <Catalog title="Avatar Frame" kind="frame" icon="frame" items={frames} onEdit={item=>edit('frame',item)} onArchive={archive}/>
      <Catalog title="Title" kind="title" icon="title" items={titles} onEdit={item=>edit('title',item)} onArchive={archive}/>
      <Catalog title="Profile Banner" kind="banner" icon="frame" items={banners} onEdit={item=>edit('banner',item)} onArchive={archive}/>
      <Catalog title="Banner Effects" kind="bannerEffect" icon="frame" items={bannerEffects} onEdit={item=>edit('bannerEffect',item)} onArchive={archive}/>
      <Catalog title="Chat Bubble" kind="chatBubble" icon="frame" items={chatBubbles} onEdit={item=>edit('chatBubble',item)} onArchive={archive}/>
    </div>}
    <p className="mt-5 text-xs leading-5 text-white/35">Produk baru disembunyikan dari Shop secara default. Aktifkan ketersediaan setelah harga dan aset kosmetik siap. Item yang sudah dibeli tetap tersimpan di Inventory meskipun katalog dinonaktifkan.</p>
  </main>
}

function Catalog({title,kind,icon,items,onEdit,onArchive}:{title:string;kind:Kind;icon:'frame'|'title';items:Cosmetic[];onEdit:(item:Cosmetic)=>void;onArchive:(kind:Kind,id:string)=>void}) {
  const Icon = icon === 'frame' ? Frame : BadgeCheck
  return <section className="rounded-2xl border border-white/10 bg-[#382c39]/65 p-4"><div className="mb-3 flex items-center gap-2"><Icon size={17} className="text-[#e7a9c6]"/><h3 className="font-semibold">{title}</h3><span className="text-xs text-white/35">{items.length}</span></div>{items.length===0?<p className="py-5 text-center text-xs text-white/40">Belum ada produk.</p>:<div className="space-y-2">{items.map(item=><article key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[.025] p-3"><div className="min-w-0"><p className="truncate text-sm font-medium">{item.name}</p><p className="mt-1 text-[11px] text-white/45">{item.price.toLocaleString('id-ID')} Coins · {item.isAvailable?'Tampil di Shop':'Disembunyikan'}</p></div><div className="flex shrink-0 gap-2"><button onClick={()=>onEdit(item)} className="rounded-lg border border-[#e7a9c6]/20 px-3 py-2 text-xs text-[#f3dce8]">Edit</button><button onClick={()=>onArchive(kind,item.id)} disabled={!item.isAvailable} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/55 disabled:opacity-30">Arsipkan</button></div></article>)}</div>}</section>
}
