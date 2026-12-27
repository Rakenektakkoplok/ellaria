'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, BadgeCheck, Coins, Frame, Package, Sparkles } from 'lucide-react'

type Product = { id: string; name: string; description: string | null; price: number; image?: string | null; color?: string | null; style?: string; owned: boolean }
type Catalog = { frames: Product[]; titles: Product[]; banners: Product[]; bannerEffects: Product[]; chatBubbles: Product[]; items: Product[]; balance: number; isUnlimited?: boolean }
const destinations = [
  { title: 'Coin Center', description: 'Isi saldo Ellaria Coin untuk membuka chapter premium dan fitur berbayar.', href: '/coins', action: 'Buka Coin Center', icon: Coins },
  { title: 'VIP', description: 'Lihat paket VIP dan keuntungan yang tersedia di Ellaria.', href: '/vip', action: 'Lihat VIP', icon: BadgeCheck },
  { title: 'Inventory', description: 'Kelola avatar frame, title, dan item yang sudah kamu kumpulkan.', href: '/inventory', action: 'Buka Inventory', icon: Package },
]
function money(value:number){return value.toLocaleString('id-ID')}

export default function ShopPage() {
  const [catalog,setCatalog]=useState<Catalog|null>(null)
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState('')
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  async function load(silent = false){
    if(!silent)setLoading(true);setError('')
    try{
      const response=await fetch('/api/shop/cosmetics',{cache:'no-store'})
      const result=await response.json()
      if(response.status===401){window.location.href='/login';return}
      if(!response.ok||!result.success)throw new Error(result.message||'Gagal memuat Shop.')
      setCatalog(result.data)
    }catch(cause){setError(cause instanceof Error?cause.message:'Terjadi kesalahan.')}
    finally{if(!silent)setLoading(false)}
  }
  useEffect(()=>{void load()},[])
  async function buy(kind:'frame'|'title'|'banner'|'bannerEffect'|'chatBubble'|'item',id:string){
    if(busy)return
    setBusy(id);setError('');setNotice('')
    try{
      const response=await fetch('/api/shop/cosmetics',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,id})})
      const result=await response.json()
      if(!response.ok||!result.success)throw new Error(result.message||'Pembelian gagal.')
      setNotice(result.message)
      await load(true)
    }catch(cause){setError(cause instanceof Error?cause.message:'Pembelian gagal.')}
    finally{setBusy('')}
  }
  return <main className="min-h-screen bg-[#192838] px-4 pb-28 pt-6 text-white sm:px-6">
    <div className="mx-auto max-w-6xl">
      <section className="relative overflow-hidden rounded-3xl border border-[#A8C9EE]/15 bg-gradient-to-br from-[#29445F] via-[#22364B] to-[#1B2B3D] p-6 shadow-xl shadow-black/10 sm:p-9">
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-[#A8C9EE]/10 blur-3xl"/>
        <div className="relative max-w-2xl"><p className="text-[10px] font-semibold uppercase tracking-[.22em] text-[#D6E8FA]/70">Ellaria ecosystem</p><h1 className="mt-3 text-3xl font-bold sm:text-4xl">Ellaria Shop</h1><p className="mt-3 text-sm leading-6 text-white/65">Koleksi kosmetik, Coin, dan layanan akun dalam satu tempat.</p><div className="mt-5 flex flex-wrap gap-2"><Link href="/coins" className="inline-flex items-center gap-2 rounded-xl bg-[#A8C9EE] px-4 py-3 text-xs font-bold text-[#192838]"><Coins size={15}/> Coin Center</Link><Link href="/inventory" className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[.06] px-4 py-3 text-xs font-semibold text-white/85"><Package size={15}/> Inventory</Link></div></div>
        <div className="relative mt-5 inline-flex items-center gap-2 rounded-xl border border-white/10 bg-black/10 px-4 py-3"><Coins size={17} className="text-[#D6E8FA]"/><span className="text-xs text-white/55">Saldo</span><strong className="text-sm tabular-nums">{catalog?.isUnlimited ? '∞' : money(catalog?.balance||0)} Coins</strong></div>
      </section>
      <section className="mt-6 grid gap-4 md:grid-cols-3">{destinations.map(item=>{const Icon=item.icon;return <article key={item.href} className="liquid-glass rounded-2xl border border-white/10 bg-[#22364B]/75 p-5 shadow-lg shadow-black/10 sm:p-6"><div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#A8C9EE]/20 bg-[#A8C9EE]/[.09] text-[#D6E8FA]"><Icon size={21}/></div><h2 className="mt-4 text-lg font-semibold">{item.title}</h2><p className="mt-2 min-h-12 text-xs leading-5 text-white/50">{item.description}</p><Link href={item.href} className="mt-5 inline-flex items-center gap-2 rounded-xl border border-[#A8C9EE]/20 bg-[#A8C9EE]/[.08] px-4 py-2.5 text-xs font-semibold text-[#D6E8FA]">{item.action}<ArrowRight size={14}/></Link></article>})}</section>
      {error&&<p role="alert" className="mt-5 rounded-xl border border-red-300/20 bg-red-300/[.06] p-3 text-xs text-red-100">{error}</p>}
      {notice&&<p role="status" className="mt-5 rounded-xl border border-emerald-300/20 bg-emerald-300/[.06] p-3 text-xs text-emerald-100">{notice}</p>}
      <section className="mt-8"><div className="mb-4 flex items-center gap-2"><Sparkles size={18} className="text-[#C3D9EF]"/><div><h2 className="text-lg font-bold">Kosmetik Ellaria</h2><p className="text-xs text-white/45">Beli menggunakan Ellaria Coin. Produk yang sudah dimiliki tidak bisa dibeli dua kali.</p></div></div>
        {loading?<p className="rounded-2xl border border-white/10 bg-white/[.03] p-8 text-center text-sm text-white/45">Memuat katalog...</p>:!catalog||(!catalog.frames.length&&!catalog.titles.length&&!catalog.banners.length&&!catalog.bannerEffects.length&&!catalog.chatBubbles.length&&!catalog.items.length)?<div className="rounded-2xl border border-dashed border-white/10 bg-white/[.02] p-8 text-center"><p className="text-sm text-white/55">Belum ada kosmetik yang tersedia.</p><p className="mt-2 text-xs text-white/35">Katalog akan muncul setelah Founder mengaktifkan produk.</p></div>:<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {catalog.frames.map(item=><ProductCard key={'f'+item.id} kind="frame" item={item} busy={busy===item.id} disabled={Boolean(busy)} isUnlimited={Boolean(catalog.isUnlimited)} onBuy={buy}/>)}
          {catalog.bannerEffects.map(item=><ProductCard key={'e'+item.id} kind='bannerEffect' item={item} busy={busy===item.id} disabled={Boolean(busy)} isUnlimited={Boolean(catalog.isUnlimited)} onBuy={buy}/>)}
          {catalog.chatBubbles.map(item=><ProductCard key={'cb'+item.id} kind='chatBubble' item={item} busy={busy===item.id} disabled={Boolean(busy)} isUnlimited={Boolean(catalog.isUnlimited)} onBuy={buy}/>)}
          {catalog.banners.map(item=><ProductCard key={'b'+item.id} kind="banner" item={item} busy={busy===item.id} disabled={Boolean(busy)} isUnlimited={Boolean(catalog.isUnlimited)} onBuy={buy}/>)}
          {catalog.titles.map(item=><ProductCard key={'t'+item.id} kind="title" item={item} busy={busy===item.id} disabled={Boolean(busy)} isUnlimited={Boolean(catalog.isUnlimited)} onBuy={buy}/>)}
          {catalog.items.length>0&&<div className="sm:col-span-2 lg:col-span-3 mt-5"><h2 className="mb-3 text-lg font-bold">Item Ellaria</h2><p className="mb-3 text-xs text-white/45">Koleksi item umum yang dapat dibeli dan disimpan di Inventory.</p><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{catalog.items.map(item=><ProductCard key={'i'+item.id} kind="item" item={item} busy={busy===item.id} disabled={Boolean(busy)} isUnlimited={Boolean(catalog.isUnlimited)} onBuy={buy}/>)}</div></div>}
        </div>}
      </section>
    </div>
  </main>
}

function ProductCard({kind,item,busy,disabled,isUnlimited,onBuy}:{kind:'frame'|'title'|'banner'|'bannerEffect'|'chatBubble'|'item';item:Product;busy:boolean;disabled:boolean;isUnlimited:boolean;onBuy:(kind:'frame'|'title'|'banner'|'bannerEffect'|'chatBubble'|'item',id:string)=>void}){
  return <article className="rounded-2xl border border-[#A8C9EE]/12 bg-[#22364B]/80 p-4"><div className="flex items-center gap-3"><div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl border border-[#A8C9EE]/20 bg-[#192838]">{(kind==='frame'||kind==='banner')&&item.image?<img src={item.image} alt="" className="h-full w-full object-contain"/>:kind==='frame'?<Frame size={23} className="text-[#C3D9EF]"/>:kind==='item'?<Package size={23} className="text-[#C3D9EF]"/>:kind==='bannerEffect'||kind==='chatBubble'?<Sparkles size={23} className="text-[#C3D9EF]"/>:<BadgeCheck size={23} style={{color:item.color||'#C3D9EF'}}/>}</div><div className="min-w-0 flex-1"><h3 className="truncate text-sm font-semibold">{item.name}</h3><p className="mt-1 text-[10px] uppercase tracking-wide text-white/40">{kind==='frame'?'Avatar Frame':kind==='banner'?'Profile Banner':kind==='bannerEffect'?'Banner Effect':kind==='chatBubble'?'Chat Bubble':kind==='item'?'Item Ellaria':'Title'}</p></div></div>{kind==='chatBubble'&&<div className={`chat-bubble-preview chat-bubble--${item.style||'ice-glass'} mt-3`}>Contoh pesan Ellaria</div>}{item.description&&<p className="mt-3 min-h-10 text-xs leading-5 text-white/50">{item.description}</p>}<div className="mt-4 flex items-center justify-between gap-2"><span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D6E8FA]"><Coins size={14}/>{isUnlimited?'Akses Founder':money(item.price)}</span><button type="button" onClick={()=>onBuy(kind,item.id)} disabled={item.owned||disabled} className="rounded-xl border border-[#A8C9EE]/20 bg-[#A8C9EE]/[.09] px-3 py-2 text-xs font-semibold text-[#D6E8FA] disabled:opacity-45">{busy?'Memproses...':item.owned?'Dimiliki':isUnlimited?'Ambil':'Beli'}</button></div></article>
}
