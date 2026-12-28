'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, BadgeCheck, Coins, Frame, Package, Search, Sparkles } from 'lucide-react'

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
  const loadRequestRef=useRef(0)
  const [search,setSearch]=useState('')
  const [category,setCategory]=useState('ALL')
  async function load(silent = false){
    const requestId=++loadRequestRef.current
    if(!silent)setLoading(true);setError('')
    try{
      const response=await fetch('/api/shop/cosmetics',{cache:'no-store'})
      const result=await response.json()
      if(response.status===401){window.location.href='/login';return}
      if(!response.ok||!result.success)throw new Error(result.message||'Gagal memuat Shop.')
      if(requestId===loadRequestRef.current)setCatalog(result.data)
    }catch(cause){if(requestId===loadRequestRef.current)setError(cause instanceof Error?cause.message:'Terjadi kesalahan.')}
    finally{if(requestId===loadRequestRef.current&&!silent)setLoading(false)}
  }
  useEffect(()=>{void load()},[])
  const products = catalog ? [
    ...catalog.frames.map(item=>({kind:'frame' as const,item,category:'FRAME'})),
    ...catalog.bannerEffects.map(item=>({kind:'bannerEffect' as const,item,category:'EFFECT'})),
    ...catalog.chatBubbles.map(item=>({kind:'chatBubble' as const,item,category:'CHAT'})),
    ...catalog.banners.map(item=>({kind:'banner' as const,item,category:'BANNER'})),
    ...catalog.titles.map(item=>({kind:'title' as const,item,category:'TITLE'})),
    ...catalog.items.map(item=>({kind:'item' as const,item,category:'ITEM'})),
  ].filter(({item,category:kind}) => (category==='ALL'||category===kind) && `${item.name} ${item.description||''}`.toLowerCase().includes(search.trim().toLowerCase())) : []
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
  return <main className="min-h-screen bg-[#29242e] px-3 pb-28 pt-3 text-white sm:px-5 sm:pt-5">
    <div className="mx-auto max-w-7xl">
      <section className="relative overflow-hidden rounded-2xl border border-[#D0B9CC]/15 bg-gradient-to-br from-[#493b49]/90 via-[#342b38]/90 to-[#29242e]/95 p-3 shadow-md shadow-black/10 sm:p-4">
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-[#D0B9CC]/10 blur-3xl"/>
        <div className="relative max-w-2xl"><p className="text-[10px] font-semibold uppercase tracking-[.22em] text-[#E8DDE8]/70">Ellaria ecosystem</p><h1 className="font-['Cambria'] mt-2 text-2xl font-bold sm:text-3xl">Ellaria Shop</h1><p className="mt-1.5 text-xs leading-5 text-white/65">Koleksi kosmetik, Coin, dan layanan akun dalam satu tempat.</p><div className="mt-3 flex flex-wrap gap-2"><Link href="/coins" className="inline-flex items-center gap-2 rounded-xl bg-[#D0B9CC] px-3 py-2.5 text-[11px] font-bold text-[#192838]"><Coins size={15}/> Coin Center</Link><Link href="/inventory" className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[.06] px-4 py-3 text-xs font-semibold text-white/85"><Package size={15}/> Inventory</Link></div></div>
        <div className="relative mt-3 inline-flex items-center gap-2 rounded-xl border border-white/10 bg-black/10 px-4 py-3"><Coins size={17} className="text-[#E8DDE8]"/><span className="text-xs text-white/55">Saldo</span><strong className="text-sm tabular-nums">{catalog?.isUnlimited ? '∞' : money(catalog?.balance||0)} Coins</strong></div>
      </section>
      <section className="mt-3 grid gap-2.5 sm:grid-cols-3">{destinations.map(item=>{const Icon=item.icon;return <article key={item.href} className="liquid-glass rounded-xl border border-white/10 bg-[rgba(55,78,104,0.45)] p-3 shadow-sm shadow-black/10"><div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#D0B9CC]/20 bg-[#D0B9CC]/[.09] text-[#E8DDE8]"><Icon size={21}/></div><h2 className="mt-2 text-sm font-semibold">{item.title}</h2><p className="mt-2 min-h-10 text-[11px] leading-4 text-white/55">{item.description}</p><Link href={item.href} className="mt-3 inline-flex items-center gap-2 rounded-xl border border-[#D0B9CC]/20 bg-[#D0B9CC]/[.08] px-4 py-2.5 text-xs font-semibold text-[#E8DDE8]">{item.action}<ArrowRight size={14}/></Link></article>})}</section>
      {error&&<p role="alert" className="mt-5 rounded-xl border border-red-300/20 bg-red-300/[.06] p-3 text-xs text-red-100">{error}</p>}
      {notice&&<p role="status" className="mt-5 rounded-xl border border-emerald-300/20 bg-emerald-300/[.06] p-3 text-xs text-emerald-100">{notice}</p>}
      <section className="mt-4">
        <div className="mb-3 flex items-center gap-2"><Sparkles size={17} className="text-[#D9C8D8]"/><div><h2 className="font-['Cambria'] text-lg font-bold">Katalog Ellaria</h2><p className="text-[11px] text-white/45">Cari dan pilih kosmetik atau item yang ingin dikumpulkan.</p></div></div>
        {!loading && catalog && (
          <div className="mb-4 space-y-3">
            <div className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/35"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Cari nama item..." className="w-full rounded-xl border border-white/10 bg-[#211d27]/80 py-2.5 pl-9 pr-3 text-xs text-white outline-none placeholder:text-white/30 focus:border-[#D0B9CC]/35"/></div>
            <div className="flex gap-2 overflow-x-auto pb-1">{[{value:'ALL',label:'Semua'},{value:'FRAME',label:'Frame'},{value:'BANNER',label:'Banner'},{value:'EFFECT',label:'Efek'},{value:'CHAT',label:'Chat Bubble'},{value:'TITLE',label:'Title'},{value:'ITEM',label:'Item'}].map(tab=><button key={tab.value} type="button" onClick={()=>setCategory(tab.value)} className={`shrink-0 rounded-lg border px-3 py-2 text-[11px] font-semibold ${category===tab.value?'border-[#D0B9CC]/35 bg-[#D0B9CC]/15 text-[#E8DDE8]':'border-white/10 bg-white/[.03] text-white/50'}`}>{tab.label}</button>)}</div>
          </div>
        )}
        {loading?<p className="rounded-xl border border-white/10 bg-white/[.03] p-7 text-center text-xs text-white/45">Memuat katalog...</p>:!catalog||products.length===0?<div className="rounded-xl border border-dashed border-white/10 bg-white/[.02] p-7 text-center"><p className="text-xs text-white/55">{catalog && (catalog.frames.length+catalog.titles.length+catalog.banners.length+catalog.bannerEffects.length+catalog.chatBubbles.length+catalog.items.length)>0?'Tidak ada item yang cocok.':'Belum ada kosmetik yang tersedia.'}</p></div>:<div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{products.map(({kind,item})=><ProductCard key={kind+item.id} kind={kind} item={item} busy={busy===item.id} disabled={Boolean(busy)} isUnlimited={Boolean(catalog.isUnlimited)} onBuy={buy}/>)}</div>}
      </section>
    </div>
  </main>
}

function ProductCard({kind,item,busy,disabled,isUnlimited,onBuy}:{kind:'frame'|'title'|'banner'|'bannerEffect'|'chatBubble'|'item';item:Product;busy:boolean;disabled:boolean;isUnlimited:boolean;onBuy:(kind:'frame'|'title'|'banner'|'bannerEffect'|'chatBubble'|'item',id:string)=>void}){
  return (
    <article className="grid min-w-0 grid-cols-[48px_minmax(0,1fr)_82px] items-center gap-2 rounded-xl border border-[#D0B9CC]/12 bg-[#332b36]/75 p-2.5 sm:grid-cols-[56px_minmax(0,1fr)_96px] sm:gap-3">
      <div className="row-span-3 flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#D0B9CC]/20 bg-[#29242e] sm:h-14 sm:w-14">
        {(kind==='frame'||kind==='banner')&&item.image?<img src={item.image} alt="" className="h-full w-full object-contain"/>:kind==='frame'?<Frame size={23} className="text-[#D9C8D8]"/>:kind==='item'?<Package size={23} className="text-[#D9C8D8]"/>:kind==='bannerEffect'||kind==='chatBubble'?<Sparkles size={23} className="text-[#D9C8D8]"/>:<BadgeCheck size={23} style={{color:item.color||'#C3D9EF'}}/>}
      </div>
      <div className="min-w-0 self-end">
        <h3 className="break-words text-xs font-semibold leading-4 text-[#F0E8F0]">{item.name}</h3>
        <p className="mt-1 text-[9px] uppercase tracking-wide text-white/40">{kind==='frame'?'Avatar Frame':kind==='banner'?'Profile Banner':kind==='bannerEffect'?'Banner Effect':kind==='chatBubble'?'Chat Bubble':kind==='item'?'Item Ellaria':'Title'}</p>
      </div>
      <div className="row-span-3 flex min-w-0 flex-col items-stretch justify-center gap-2">
        <span className="text-center text-[10px] font-semibold leading-4 text-[#E8DDE8] sm:text-xs">{isUnlimited?'Akses Founder':money(item.price)}</span>
        <button type="button" onClick={()=>onBuy(kind,item.id)} disabled={item.owned||disabled} className="w-full rounded-lg border border-[#D0B9CC]/20 bg-[#D0B9CC]/[.09] px-1.5 py-2 text-[10px] font-semibold text-[#E8DDE8] disabled:opacity-45">{busy?'Memproses...':item.owned?'Dimiliki':isUnlimited?'Ambil':'Beli'}</button>
      </div>
      <div className="min-w-0 self-start">
        {item.description&&<p className="line-clamp-2 break-words text-[10px] leading-4 text-white/55">{item.description}</p>}
        {kind==='chatBubble'&&<div className={`chat-bubble-preview chat-bubble--${item.style||'ice-glass'} mt-2 max-w-full`}>Contoh pesan Ellaria</div>}
      </div>
    </article>
  )
}
