'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import {
  ArrowLeft,
  Image as ImageIconPlaceholder,
  MessageCircle,
  BadgeCheck,
  Check,
  Coins,
  Frame,
  Loader2,
  Package,
  RefreshCw,
  Sparkles,
  Tag,
  Share2,
} from 'lucide-react'

type InventoryData = {
  items: Array<{
    id: string
    isActive: boolean
    acquiredAt: string
    item: {
      id: string
      name: string
      description: string | null
      type: string
      itemId: string | null
      value: string | null
      isTransferable: boolean
    }
  }>
  frames: Array<{
    id: string
    frameId: string
    isActive: boolean
    awardedAt: string
    frame: {
      id: string
      name: string
      image: string | null
      description: string | null
      category: string
    }
  }>
  banners: Array<{ id: string; bannerId: string; isActive: boolean; awardedAt: string; banner: { id: string; name: string; image: string; description: string | null } }>
  bannerEffects: Array<{ id: string; effectId: string; isActive: boolean; awardedAt: string; effect: { id: string; name: string; description: string | null; style: string } }>
  chatBubbles: Array<{ id: string; bubbleId: string; isActive: boolean; awardedAt: string; bubble: { id: string; name: string; description: string | null; style: string } }>
  titles: Array<{
    id: string
    titleId: string
    isActive: boolean
    awardedAt: string
    title: {
      id: string
      name: string
      description: string | null
      color: string | null
    }
  }>
  balance: number
}

type Tab = 'all' | 'frames' | 'banners' | 'bannerEffects' | 'chatBubbles' | 'titles' | 'items'

const tabs: Array<{ id: Tab; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'frames', label: 'Avatar Frame' },
  { id: 'banners', label: 'Profile Banner' },
  { id: 'bannerEffects', label: 'Banner Effects' },
  { id: 'chatBubbles', label: 'Chat Bubble' },
  { id: 'titles', label: 'Title' },
  { id: 'items', label: 'Item' },
]

function number(value: number) {
  return value.toLocaleString('id-ID')
}

function date(value: string) {
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime())
    ? '-'
    : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(parsed)
}

export default function InventoryPage() {
  const router = useRouter()
  const { status } = useSession()
  const [data, setData] = useState<InventoryData | null>(null)
  const [tab, setTab] = useState<Tab>('all')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [saving, setSaving] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadInventory = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true)
    else setLoading(true)
    setError('')

    try {
      const response = await fetch('/api/inventory', { cache: 'no-store' })
      const result = await response.json()

      if (response.status === 401) {
        router.replace('/login')
        return
      }
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal memuat inventory.')
      }
      setData(result.data)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Terjadi kesalahan.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [router])

  useEffect(() => {
    if (status === 'authenticated') void loadInventory()
    if (status === 'unauthenticated') router.replace('/login')
  }, [status, loadInventory, router])

  const total = useMemo(() => {
    if (!data) return 0
    return data.items.length + data.frames.length + data.titles.length + data.banners.length + data.bannerEffects.length + data.chatBubbles.length
  }, [data])

  async function equip(kind: 'frames' | 'titles' | 'banners' | 'bannerEffects' | 'chatBubbles', id: string | null) {
    if (saving) return
    setSaving(id ?? '__unequip__')
    setError('')
    setNotice('')

    try {
      const response = await fetch(kind === 'frames' ? '/api/frames' : kind === 'titles' ? '/api/titles' : kind === 'banners' ? '/api/profile-banners' : kind === 'bannerEffects' ? '/api/banner-effects' : '/api/chat-bubbles', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(kind === 'frames' ? { frameId: id } : kind === 'titles' ? { titleId: id } : kind === 'banners' ? { bannerId: id } : kind === 'bannerEffects' ? { effectId: id } : { bubbleId: id }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal mengaktifkan kosmetik.')
      }

      setData(current => {
        if (!current) return current
        if (kind === 'frames') {
          return {
            ...current,
            frames: current.frames.map(item => ({
              ...item,
              isActive: id !== null && item.frameId === id,
            })),
          }
        }
        if (kind === 'titles') return {
          ...current,
          titles: current.titles.map(item => ({ ...item, isActive: id !== null && item.titleId === id })),
        }
        if (kind === 'banners') return { ...current, banners: current.banners.map(item => ({ ...item, isActive: id !== null && item.bannerId === id })) }
        if (kind === 'bannerEffects') return { ...current, bannerEffects: current.bannerEffects.map(item => ({ ...item, isActive: id !== null && item.effectId === id })) }
        return { ...current, chatBubbles: current.chatBubbles.map(item => ({ ...item, isActive: id !== null && item.bubbleId === id })) }
      })
      setNotice(id === null ? (kind === 'frames' ? 'Avatar frame dilepas.' : kind === 'titles' ? 'Title dilepas.' : kind === 'banners' ? 'Banner profil dilepas.' : kind === 'bannerEffects' ? 'Efek banner dilepas.' : 'Chat bubble dilepas.') : (kind === 'frames' ? 'Avatar frame berhasil dipakai.' : kind === 'titles' ? 'Title berhasil dipakai.' : kind === 'banners' ? 'Banner profil berhasil dipakai.' : kind === 'bannerEffects' ? 'Efek banner berhasil dipakai.' : 'Chat bubble berhasil dipakai.'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Terjadi kesalahan.')
    } finally {
      setSaving('')
    }
  }

  const showFrames = tab === 'all' || tab === 'frames'
  const showBanners = tab === 'all' || tab === 'banners'
  const showBannerEffects = tab === 'all' || tab === 'bannerEffects'
  const showChatBubbles = tab === 'all' || tab === 'chatBubbles'
  const showTitles = tab === 'all' || tab === 'titles'
  const showItems = tab === 'all' || tab === 'items'

  if (status === 'loading' || loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#241d27] text-white">
        <div className="flex items-center gap-3 text-sm text-white/55">
          <Loader2 className="h-5 w-5 animate-spin text-[#d9b8cf]" />
          Memuat inventory...
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#241d27] px-3 pb-24 pt-4 text-white sm:px-5">
      <div className="mx-auto max-w-5xl">
        <Link href="/shop" className="mb-5 inline-flex items-center gap-2 text-xs text-[#e5cddd]/75 transition hover:text-white">
          <ArrowLeft size={15} /> Kembali ke Shop
        </Link>

        <section className="overflow-hidden rounded-2xl border border-[#d9b8cf]/15 bg-gradient-to-br from-[#4b3947]/85 via-[#382c39]/90 to-[#2b222d] p-4 shadow-md shadow-black/10 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#e5cddd]/70">Koleksi akun</p>
              <h1 className="mt-1 text-xl font-bold sm:text-2xl">Inventory</h1>
              <p className="mt-2 max-w-xl text-xs leading-5 text-white/60 sm:text-sm">
                Kelola avatar frame, title, dan item yang sudah kamu miliki.
              </p>
            </div>
            <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-black/10 px-4 py-3">
              <Coins size={18} className="text-[#f3e4ee]" />
              <div>
                <p className="text-[9px] text-white/45">Saldo Ellaria Coin</p>
                <p className="text-sm font-bold tabular-nums">{number(data?.balance || 0)}</p>
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-white/55">{number(total)} koleksi tersimpan</p>
            <button type="button" onClick={() => void loadInventory(true)} disabled={refreshing} className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.07] px-3 py-2 text-xs font-medium text-white/80 transition hover:bg-white/[0.12] disabled:opacity-40">
              <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} /> Segarkan
            </button>
          </div>
        </section>

        <div className="mt-4 flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
          {tabs.map(item => (
            <button key={item.id} type="button" onClick={() => setTab(item.id)} className={`shrink-0 rounded-xl border px-4 py-2.5 text-xs font-semibold transition ${tab === item.id ? 'border-[#d9b8cf]/35 bg-[#d9b8cf]/15 text-[#f3dce8]' : 'border-white/10 bg-white/[0.035] text-white/55 hover:bg-white/[0.07]'}`}>
              {item.label}
            </button>
          ))}
        </div>

        {error && <div role="alert" className="mt-4 rounded-xl border border-red-300/20 bg-red-300/[0.06] p-3 text-xs text-red-100">{error}</div>}
        {notice && <div role="status" className="mt-4 rounded-xl border border-emerald-300/20 bg-emerald-300/[0.06] p-3 text-xs text-emerald-100">{notice}</div>}

        {showFrames && (
          <section className="mt-5">
            <div className="mb-3 flex items-center gap-2">
              <Frame size={17} className="text-[#e5cddd]" />
              <h2 className="text-sm font-bold">Avatar Frame</h2>
              <span className="text-[10px] text-white/35">{data?.frames.length || 0}</span>
            </div>
            {!data?.frames.length ? (
              <Empty text="Belum ada avatar frame di koleksimu." />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.frames.map(item => (
                  <article key={item.id} className="rounded-2xl border border-[#d9b8cf]/12 bg-[#382c39]/80 p-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#d9b8cf]/20 bg-[#241d27]">
                        {item.frame.image ? <img src={item.frame.image} alt="" className="h-full w-full object-contain" /> : <Frame size={22} className="text-[#d9b8cf]" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-sm font-semibold">{item.frame.name}</h3>
                        <p className="mt-1 text-[10px] text-white/40">{item.frame.category}</p>
                      </div>
                    </div>
                    {item.frame.description && <p className="mt-3 text-xs leading-5 text-white/50">{item.frame.description}</p>}
                    <button type="button" onClick={() => void equip('frames', item.frameId)} disabled={item.isActive || Boolean(saving)} className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[#d9b8cf]/20 bg-[#d9b8cf]/[0.08] text-xs font-semibold text-[#f3e4ee] transition hover:bg-[#d9b8cf]/[0.15] disabled:cursor-default disabled:opacity-60">
                      {saving === item.frameId ? <Loader2 size={14} className="animate-spin" /> : item.isActive ? <Check size={14} /> : <Sparkles size={14} />}
                      {item.isActive ? 'Sedang dipakai' : 'Pakai frame'}
                    </button>
                    {item.isActive && (
                      <button type="button" onClick={() => void equip('frames', null)} disabled={Boolean(saving)} className="mt-2 h-9 w-full rounded-xl border border-white/10 bg-white/[0.035] text-[11px] font-medium text-white/55 transition hover:bg-white/[0.07] disabled:opacity-40">
                        Lepas frame
                      </button>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {showBanners && (
          <section className="mt-5">
            <div className="mb-3 flex items-center gap-2"><ImageIconPlaceholder /><h2 className="text-sm font-bold">Profile Banner</h2><span className="text-[10px] text-white/35">{data?.banners.length || 0}</span></div>
            {!data?.banners.length ? <Empty text="Belum ada banner profil di koleksimu." /> : (
              <div className="grid gap-3 sm:grid-cols-2">
                {data.banners.map(item => <article key={item.id} className="rounded-2xl border border-[#d9b8cf]/12 bg-[#382c39]/80 p-4">
                  <img src={item.banner.image} alt={item.banner.name} className="h-28 w-full rounded-xl object-cover" />
                  <h3 className="mt-3 text-sm font-semibold">{item.banner.name}</h3>
                  {item.banner.description && <p className="mt-1 text-xs text-white/50">{item.banner.description}</p>}
                  <button type="button" onClick={() => void equip('banners', item.bannerId)} disabled={item.isActive || Boolean(saving)} className="mt-3 h-10 w-full rounded-xl border border-[#d9b8cf]/20 bg-[#d9b8cf]/[0.08] text-xs font-semibold text-[#f3e4ee] disabled:opacity-60">{item.isActive ? 'Sedang dipakai' : 'Pakai banner'}</button>
                  {item.isActive && <button type="button" onClick={() => void equip('banners', null)} disabled={Boolean(saving)} className="mt-2 h-9 w-full rounded-xl border border-white/10 text-[11px] text-white/55">Lepas banner</button>}
                </article>)}
              </div>
            )}
          </section>
        )}


        {showBannerEffects && (
          <section className="mt-5">
            <div className="mb-3 flex items-center gap-2"><Sparkles size={17} className="text-[#e5cddd]" /><h2 className="text-sm font-bold">Banner Effects</h2><span className="text-[10px] text-white/35">{data?.bannerEffects.length || 0}</span></div>
            {!data?.bannerEffects.length ? <Empty text="Belum ada efek banner di koleksimu." /> : (
              <div className="grid gap-3 sm:grid-cols-2">
                {data.bannerEffects.map(item => <article key={item.id} className="rounded-2xl border border-[#d9b8cf]/12 bg-[#382c39]/80 p-4">
                  <div className={"profile-banner profile-banner--"+item.effect.style+" relative h-20 overflow-hidden rounded-xl border border-white/10 bg-gradient-to-r from-[#4b3947] to-[#d9a0bd]"} />
                  <h3 className="mt-3 text-sm font-semibold">{item.effect.name}</h3>
                  {item.effect.description && <p className="mt-1 text-xs text-white/50">{item.effect.description}</p>}
                  <button type="button" onClick={() => void equip('bannerEffects', item.effectId)} disabled={item.isActive || Boolean(saving)} className="mt-3 h-10 w-full rounded-xl border border-[#d9b8cf]/20 bg-[#d9b8cf]/[0.08] text-xs font-semibold text-[#f3e4ee] disabled:opacity-60">{item.isActive ? 'Sedang dipakai' : 'Pakai efek'}</button>
                  {item.isActive && <button type="button" onClick={() => void equip('bannerEffects', null)} disabled={Boolean(saving)} className="mt-2 h-9 w-full rounded-xl border border-white/10 text-[11px] text-white/55">Lepas efek</button>}
                </article>)}
              </div>
            )}
          </section>
        )}

        {showChatBubbles && (
          <section className="mt-5">
            <div className="mb-3 flex items-center gap-2"><MessageCircle size={17} className="text-[#e5cddd]" /><h2 className="text-sm font-bold">Chat Bubble</h2><span className="text-[10px] text-white/35">{data?.chatBubbles.length || 0}</span></div>
            {!data?.chatBubbles.length ? <Empty text="Belum ada chat bubble di koleksimu." /> : (
              <div className="grid gap-3 sm:grid-cols-2">
                {data.chatBubbles.map(item => <article key={item.id} className="rounded-2xl border border-[#d9b8cf]/12 bg-[#382c39]/80 p-4">
                  <div className={"chat-bubble-preview chat-bubble--"+item.bubble.style}>Contoh pesan Ellaria</div>
                  <h3 className="mt-3 text-sm font-semibold">{item.bubble.name}</h3>
                  {item.bubble.description && <p className="mt-1 text-xs text-white/50">{item.bubble.description}</p>}
                  <button type="button" onClick={() => void equip('chatBubbles', item.bubbleId)} disabled={item.isActive || Boolean(saving)} className="mt-3 h-10 w-full rounded-xl border border-[#d9b8cf]/20 bg-[#d9b8cf]/[0.08] text-xs font-semibold text-[#f3e4ee] disabled:opacity-60">{item.isActive ? 'Sedang dipakai' : 'Pakai bubble'}</button>
                  {item.isActive && <button type="button" onClick={() => void equip('chatBubbles', null)} disabled={Boolean(saving)} className="mt-2 h-9 w-full rounded-xl border border-white/10 text-[11px] text-white/55">Lepas bubble</button>}
                </article>)}
              </div>
            )}
          </section>
        )}

        {showTitles && (
          <section className="mt-5">
            <div className="mb-3 flex items-center gap-2">
              <BadgeCheck size={17} className="text-[#e5cddd]" />
              <h2 className="text-sm font-bold">Title</h2>
              <span className="text-[10px] text-white/35">{data?.titles.length || 0}</span>
            </div>
            {!data?.titles.length ? (
              <Empty text="Belum ada title di koleksimu." />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.titles.map(item => (
                  <article key={item.id} className="rounded-2xl border border-[#d9b8cf]/12 bg-[#382c39]/80 p-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#d9b8cf]/15 bg-[#241d27]">
                        <Tag size={20} style={{ color: item.title.color || '#e5cddd' }} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-sm font-semibold" style={{ color: item.title.color || undefined }}>{item.title.name}</h3>
                        <p className="mt-1 text-[10px] text-white/40">Diperoleh {date(item.awardedAt)}</p>
                      </div>
                    </div>
                    {item.title.description && <p className="mt-3 text-xs leading-5 text-white/50">{item.title.description}</p>}
                    <button type="button" onClick={() => void equip('titles', item.titleId)} disabled={item.isActive || Boolean(saving)} className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[#d9b8cf]/20 bg-[#d9b8cf]/[0.08] text-xs font-semibold text-[#f3e4ee] transition hover:bg-[#d9b8cf]/[0.15] disabled:cursor-default disabled:opacity-60">
                      {saving === item.titleId ? <Loader2 size={14} className="animate-spin" /> : item.isActive ? <Check size={14} /> : <Sparkles size={14} />}
                      {item.isActive ? 'Sedang dipakai' : 'Pakai title'}
                    </button>
                    {item.isActive && (
                      <button type="button" onClick={() => void equip('titles', null)} disabled={Boolean(saving)} className="mt-2 h-9 w-full rounded-xl border border-white/10 bg-white/[0.035] text-[11px] font-medium text-white/55 transition hover:bg-white/[0.07] disabled:opacity-40">
                        Lepas title
                      </button>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {showItems && (
          <section className="mt-5">
            <div className="mb-3 flex items-center gap-2">
              <Package size={17} className="text-[#e5cddd]" />
              <h2 className="text-sm font-bold">Item lainnya</h2>
              <span className="text-[10px] text-white/35">{data?.items.length || 0}</span>
            </div>
            {!data?.items.length ? (
              <Empty text="Belum ada item tambahan di inventory." />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {data.items.map(item => (
                  <article key={item.id} className="rounded-2xl border border-[#d9b8cf]/12 bg-[#382c39]/80 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold">{item.item.name}</h3>
                        <p className="mt-1 text-[10px] uppercase tracking-wide text-[#e5cddd]/60">{item.item.type}</p>
                      </div>
                      {item.isActive && <span className="rounded-full border border-emerald-300/20 bg-emerald-300/[0.07] px-2 py-1 text-[9px] text-emerald-100">Aktif</span>}
                    </div>
                    {item.item.description && <p className="mt-3 text-xs leading-5 text-white/50">{item.item.description}</p>}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[10px] text-white/35">Diperoleh {date(item.acquiredAt)}{item.item.isTransferable ? ' · Dapat dibagikan' : ' · Tidak dapat dipindahtangankan'}</p>
                      {item.item.isTransferable && (
                        <Link
                          href="/discover/sharing/create"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#d9b8cf]/20 bg-[#d9b8cf]/[.07] px-2.5 py-1.5 text-[10px] font-semibold text-[#f3e4ee] transition hover:bg-[#d9b8cf]/[.13]"
                        >
                          <Share2 size={12} /> Bagikan di Sharing
                        </Link>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        <div className="mt-8 rounded-2xl border border-[#d9b8cf]/12 bg-[#382c39]/55 p-4">
          <p className="text-xs leading-5 text-white/50">Kosmetik yang belum kamu miliki akan tersedia melalui Shop setelah katalog dan harga item diaktifkan.</p>
          <Link href="/shop" className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-[#f3e4ee]">Kembali ke Ellaria Shop <ArrowLeft size={13} /></Link>
        </div>
      </div>
    </main>
  )
}

function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-8 text-center text-xs text-white/40">
      {text}
    </div>
  )
}
