'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { ArrowLeft, CalendarDays, Gift, Save, ShieldCheck, ToggleLeft } from 'lucide-react'

type Mission = {
  id: string; title: string; description: string | null; type: 'DAILY' | 'WEEKLY' | 'SPECIAL' | string
  requirement: number; rewardCoins: number; rewardExp: number; rewardItem: string | null; rewardFrame: string | null; rewardTitle: string | null; rewardBanner: string | null; isActive: boolean
}
type DailyReward = { id: string; day: number; coins: number; exp: number; item: string | null; frame: string | null; title: string | null; banner: string | null }
type InventoryItem = { id: string; name: string; description: string | null; type: string; price: number; isAvailable: boolean; isTransferable: boolean }
type FormState = {
  title: string; description: string; type: 'DAILY' | 'WEEKLY' | 'SPECIAL'; requirement: number
  rewardCoins: number; rewardExp: number; rewardItem: string; rewardFrame: string; rewardTitle: string; rewardBanner: string; isActive: boolean
}
const EMPTY_FORM: FormState = { title: '', description: '', type: 'DAILY', requirement: 1, rewardCoins: 0, rewardExp: 0, rewardItem: '', rewardFrame: '', rewardTitle: '', rewardBanner: '', isActive: true }
const field = 'w-full rounded-xl border border-white/10 bg-[#211923]/80 px-3 py-2.5 text-sm text-white outline-none transition focus:border-[#e7a9c6]/50'
const panel = 'rounded-2xl border border-[#f3dce8]/10 bg-[#382c39]/75 p-4 shadow-[0_12px_40px_rgba(20,12,20,0.18)]'

export default function FounderRewardsPage() {
  const [missions, setMissions] = useState<Mission[]>([])
  const [rewards, setRewards] = useState<DailyReward[]>([])
  const [items, setItems] = useState<InventoryItem[]>([])
  const [frames, setFrames] = useState<Array<{ id: string; name: string }>>([])
  const [titles, setTitles] = useState<Array<{ id: string; name: string }>>([])
  const [banners, setBanners] = useState<Array<{ id: string; name: string }>>([])
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const EMPTY_ITEM_DRAFT = { name: '', description: '', type: 'COLLECTIBLE', price: 0, isAvailable: false, isTransferable: false }
  const [itemDraft, setItemDraft] = useState(EMPTY_ITEM_DRAFT)
  const [editingItemId, setEditingItemId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [dailyDraft, setDailyDraft] = useState<Record<number, { coins: number; exp: number; item: string; frame: string; title: string; banner: string }>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const response = await fetch('/api/founder/rewards', { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal memuat data.')
      setMissions(result.data.missions); setRewards(result.data.dailyRewards); setItems(result.data.inventoryItems); setFrames(result.data.avatarFrames || []); setTitles(result.data.titles || []); setBanners(result.data.profileBanners || [])
      const draft: Record<number, { coins: number; exp: number; item: string; frame: string; title: string; banner: string }> = {}
      for (let day = 1; day <= 7; day++) {
        const reward = result.data.dailyRewards.find((entry: DailyReward) => entry.day === day)
        draft[day] = { coins: reward?.coins ?? 0, exp: reward?.exp ?? 0, item: reward?.item ?? '', frame: reward?.frame ?? '', title: reward?.title ?? '', banner: reward?.banner ?? '' }
      }
      setDailyDraft(draft)
    } catch (err) { setError(err instanceof Error ? err.message : 'Terjadi kesalahan.') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { void load() }, [load])

  async function send(method: 'POST' | 'PATCH', body: unknown) {
    const response = await fetch('/api/founder/rewards', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const result = await response.json()
    if (!response.ok || !result.success) throw new Error(result.message || 'Gagal menyimpan.')
    return result
  }

  async function saveInventoryItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(''); setMessage('')
    try {
      const data = { ...itemDraft, name: itemDraft.name.trim(), description: itemDraft.description.trim() || null, itemId: null, value: null }
      await send(editingItemId ? 'PATCH' : 'POST', { kind: 'inventoryItem', ...(editingItemId ? { id: editingItemId } : {}), data })
      setMessage(editingItemId ? 'Item hadiah berhasil diperbarui.' : 'Item hadiah berhasil ditambahkan.')
      setItemDraft(EMPTY_ITEM_DRAFT); setEditingItemId(null); await load()
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal menyimpan item.') }
    finally { setSaving(false) }
  }

  async function saveMission(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(''); setMessage('')
    try {
      const data = { ...form, title: form.title.trim(), description: form.description.trim() || null, rewardItem: form.rewardItem || null, rewardFrame: form.rewardFrame || null, rewardTitle: form.rewardTitle || null, rewardBanner: form.rewardBanner || null }
      await send(editingId ? 'PATCH' : 'POST', { kind: 'mission', ...(editingId ? { id: editingId } : {}), data })
      setMessage(editingId ? 'Misi berhasil diperbarui.' : 'Misi berhasil dibuat.')
      setForm(EMPTY_FORM); setEditingId(null); await load()
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal menyimpan misi.') }
    finally { setSaving(false) }
  }

  function editMission(mission: Mission) {
    setEditingId(mission.id)
    setForm({
      title: mission.title, description: mission.description || '',
      type: mission.type === 'WEEKLY' || mission.type === 'SPECIAL' ? mission.type : 'DAILY',
      requirement: mission.requirement, rewardCoins: mission.rewardCoins, rewardExp: mission.rewardExp,
      rewardItem: mission.rewardItem || '', rewardFrame: mission.rewardFrame || '', rewardTitle: mission.rewardTitle || '', rewardBanner: mission.rewardBanner || '', isActive: mission.isActive,
    })
    setMessage(''); setError('')
  }

  async function saveDailyReward(day: number) {
    setSaving(true); setError(''); setMessage('')
    try {
      const existing = rewards.find((reward) => reward.day === day)
      const data = { day, coins: dailyDraft[day]?.coins ?? 0, exp: dailyDraft[day]?.exp ?? 0, item: dailyDraft[day]?.item || null, frame: dailyDraft[day]?.frame || null, title: dailyDraft[day]?.title || null, banner: dailyDraft[day]?.banner || null }
      await send(existing ? 'PATCH' : 'POST', { kind: 'dailyReward', ...(existing ? { id: existing.id } : {}), data })
      setMessage('Hadiah hari ke-' + day + ' berhasil disimpan.'); await load()
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal menyimpan hadiah harian.') }
    finally { setSaving(false) }
  }

  if (loading) return <main className="mx-auto max-w-5xl px-3 py-5 text-white"><div className="animate-pulse rounded-xl border border-white/10 bg-white/[0.04] p-4">Memuat pengaturan hadiah...</div></main>

  return (
    <main className="mx-auto min-h-[75vh] max-w-5xl px-3 py-5 text-white">
      <Link href="/founder" className="mb-5 inline-flex items-center gap-2 text-sm text-white/55 hover:text-white"><ArrowLeft size={16} /> Founder Control</Link>
      <header className="mb-5">
        <div className="flex items-center gap-2 text-[#e7a9c6]"><ShieldCheck size={18} /><span className="text-xs font-semibold uppercase tracking-[0.16em]">Founder Control</span></div>
        <h1 className="mt-1 font-[Cambria,Georgia,serif] text-xl font-bold">Misi &amp; Daily Reward</h1>
        <p className="mt-1 text-sm text-white/50">Atur target, hadiah, dan status misi Ellaria tanpa mengubah database secara manual.</p>
      </header>
      {error && <p role="alert" className="mb-4 rounded-xl border border-red-300/20 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
      {message && <p role="status" className="mb-4 rounded-xl border border-emerald-300/20 bg-emerald-400/10 p-3 text-sm text-emerald-200">{message}</p>}

      <section className={panel + ' mb-5'}>
        <div className="mb-4 flex items-center gap-2"><Gift className="text-[#e7a9c6]" size={19} /><div><h2 className="font-[Cambria,Georgia,serif] font-semibold">Katalog Item Hadiah</h2><p className="text-xs text-white/45">Buat item yang bisa dipilih sebagai hadiah misi dan Daily Reward.</p></div></div>
        <form onSubmit={saveInventoryItem} className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-white/50">Nama item<input className={field + ' mt-1'} required minLength={2} maxLength={80} value={itemDraft.name} onChange={e => setItemDraft({ ...itemDraft, name: e.target.value })} placeholder="Contoh: Tiket Bonus" /></label>
          <label className="text-xs text-white/50">Jenis item<input className={field + ' mt-1'} required minLength={2} maxLength={40} value={itemDraft.type} onChange={e => setItemDraft({ ...itemDraft, type: e.target.value })} placeholder="COLLECTIBLE" /></label>
          <label className="text-xs text-white/50 sm:col-span-2">Deskripsi<textarea className={field + ' mt-1'} rows={2} maxLength={300} value={itemDraft.description} onChange={e => setItemDraft({ ...itemDraft, description: e.target.value })} placeholder="Keterangan item yang tampil di Inventory" /></label>
          <label className="text-xs text-white/50">Harga Shop (Coins)<input className={field + ' mt-1'} type="number" min={0} max={100000000} value={itemDraft.price} onChange={e => setItemDraft({ ...itemDraft, price: Math.max(0, Number(e.target.value) || 0) })} /></label>
          <label className="flex items-center gap-2 text-xs text-white/60"><input type="checkbox" checked={itemDraft.isAvailable} onChange={e => setItemDraft({ ...itemDraft, isAvailable: e.target.checked })} className="accent-rose-400" /> Tampilkan dan jual di Shop</label>
          <label className="flex items-center gap-2 text-xs text-white/60"><input type="checkbox" checked={itemDraft.isTransferable} onChange={e => setItemDraft({ ...itemDraft, isTransferable: e.target.checked })} className="accent-rose-400" /> Bisa dibagikan melalui Sharing</label>
          <div className="flex flex-wrap gap-2"><button disabled={saving} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-500 px-4 py-2.5 text-xs font-semibold disabled:opacity-50"><Save size={14} />{saving ? 'Menyimpan...' : editingItemId ? 'Simpan Item' : 'Tambah Item'}</button>{editingItemId && <button type="button" onClick={() => { setEditingItemId(null); setItemDraft(EMPTY_ITEM_DRAFT) }} className="rounded-xl border border-white/10 px-3 text-xs text-white/70">Batal</button>}</div>
        </form>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">{items.length ? items.map(item => <article key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.025] p-3"><div className="min-w-0"><p className="truncate text-sm font-medium">{item.name}</p><p className="mt-1 text-[10px] text-white/40">{item.type} · {item.isAvailable ? 'Dijual di Shop' : 'Hadiah saja'} · {item.price.toLocaleString('id-ID')} Coins{item.isTransferable ? ' · Bisa dibagikan' : ' · Tidak dapat dibagikan'}</p></div><button type="button" onClick={() => { setEditingItemId(item.id); setItemDraft({ name: item.name, description: item.description || '', type: item.type, price: item.price, isAvailable: item.isAvailable, isTransferable: item.isTransferable }) }} className="shrink-0 rounded-lg border border-[#e7a9c6]/20 px-3 py-2 text-xs text-[#f3dce8]">Edit</button></article>) : <p className="text-xs text-white/40 sm:col-span-2">Belum ada item. Tambahkan item di atas agar bisa dipilih sebagai hadiah.</p>}</div>
      </section>

      <section className={panel}>
        <div className="mb-4 flex items-center gap-2"><CalendarDays className="text-[#e7a9c6]" size={19} /><div><h2 className="font-[Cambria,Georgia,serif] font-semibold">Daily Reward</h2><p className="text-xs text-white/45">Hadiah streak untuk tujuh hari.</p></div></div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 7 }, (_, index) => {
            const day = index + 1
            return <div key={day} className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
              <div className="mb-3 flex items-center justify-between"><span className="text-sm font-semibold">Hari {day}</span><span className="text-[11px] text-white/35">{rewards.some((r) => r.day === day) ? 'Tersimpan' : 'Belum diatur'}</span></div>
              <label className="mb-1 block text-xs text-white/50">Coins</label>
              <input className={field} type="number" min={0} max={100000000} value={dailyDraft[day]?.coins ?? 0} onChange={(e) => setDailyDraft((current) => ({ ...current, [day]: { ...current[day], coins: Math.max(0, Number(e.target.value) || 0) } }))} />
              <label className="mb-1 mt-3 block text-xs text-white/50">EXP</label>
              <input className={field} type="number" min={0} max={100000000} value={dailyDraft[day]?.exp ?? 0} onChange={(e) => setDailyDraft((current) => ({ ...current, [day]: { ...current[day], exp: Math.max(0, Number(e.target.value) || 0) } }))} />
              <label className="mb-1 mt-3 block text-xs text-white/50">Hadiah item (opsional)</label>
              <select className={field} value={dailyDraft[day]?.item ?? ''} onChange={(e) => setDailyDraft((current) => ({ ...current, [day]: { ...current[day], item: e.target.value } }))}>
                <option value="">Tidak memberi item</option>
                {items.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.type}</option>)}
              </select>
              <label className="mb-1 mt-3 block text-xs text-white/50">Avatar Frame (opsional)</label>
              <select className={field} value={dailyDraft[day]?.frame ?? ''} onChange={(e) => setDailyDraft((current) => ({ ...current, [day]: { ...current[day], frame: e.target.value } }))}>
                <option value="">Tanpa Avatar Frame</option>{frames.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              <label className="mb-1 mt-3 block text-xs text-white/50">Title (opsional)</label>
              <select className={field} value={dailyDraft[day]?.title ?? ''} onChange={(e) => setDailyDraft((current) => ({ ...current, [day]: { ...current[day], title: e.target.value } }))}>
                <option value="">Tanpa Title</option>{titles.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              <label className="mb-1 mt-3 block text-xs text-white/50">Profile Banner (opsional)</label>
              <select className={field} value={dailyDraft[day]?.banner ?? ''} onChange={(e) => setDailyDraft((current) => ({ ...current, [day]: { ...current[day], banner: e.target.value } }))}>
                <option value="">Tanpa Profile Banner</option>{banners.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              <button type="button" onClick={() => void saveDailyReward(day)} disabled={saving} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#e7a9c6]/20 bg-rose-400/10 px-3 py-2 text-xs font-semibold text-[#f3dce8] hover:bg-rose-400/15 disabled:opacity-50"><Save size={14} /> Simpan Hari {day}</button>
            </div>
          })}
        </div>
      </section>

      <section className={panel + ' mt-5'}>
        <div className="mb-4 flex items-center gap-2"><Gift className="text-[#e7a9c6]" size={19} /><div><h2 className="font-[Cambria,Georgia,serif] font-semibold">{editingId ? 'Edit Misi' : 'Buat Misi Baru'}</h2><p className="text-xs text-white/45">Hadiah otomatis diberikan oleh sistem ketika target tercapai.</p></div></div>
        <form onSubmit={saveMission} className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className="mb-1 block text-xs text-white/50">Nama misi</label><input className={field} required minLength={3} maxLength={100} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Contoh: Baca 3 chapter" /></div>
          <div className="sm:col-span-2"><label className="mb-1 block text-xs text-white/50">Deskripsi</label><textarea className={field} rows={2} maxLength={500} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Jelaskan target misi..." /></div>
          <div><label className="mb-1 block text-xs text-white/50">Kategori</label><select className={field} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as FormState['type'] })}><option value="DAILY">Harian</option><option value="WEEKLY">Mingguan</option><option value="SPECIAL">Khusus</option></select></div>
          <div><label className="mb-1 block text-xs text-white/50">Target progres</label><input className={field} type="number" min={1} max={1000000} required value={form.requirement} onChange={(e) => setForm({ ...form, requirement: Number(e.target.value) })} /></div>
          <div><label className="mb-1 block text-xs text-white/50">Reward Coins</label><input className={field} type="number" min={0} max={100000000} value={form.rewardCoins} onChange={(e) => setForm({ ...form, rewardCoins: Number(e.target.value) })} /></div>
          <div><label className="mb-1 block text-xs text-white/50">Reward EXP</label><input className={field} type="number" min={0} max={100000000} value={form.rewardExp} onChange={(e) => setForm({ ...form, rewardExp: Number(e.target.value) })} /></div>
          <div><label className="mb-1 block text-xs text-white/50">Hadiah item (opsional)</label><select className={field} value={form.rewardItem} onChange={(e) => setForm({ ...form, rewardItem: e.target.value })}><option value="">Tanpa item</option>{items.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.type}</option>)}</select></div>
          <div><label className="mb-1 block text-xs text-white/50">Reward Avatar Frame</label><select className={field} value={form.rewardFrame} onChange={(e) => setForm({ ...form, rewardFrame: e.target.value })}><option value="">Tanpa Avatar Frame</option>{frames.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
          <div><label className="mb-1 block text-xs text-white/50">Reward Title</label><select className={field} value={form.rewardTitle} onChange={(e) => setForm({ ...form, rewardTitle: e.target.value })}><option value="">Tanpa Title</option>{titles.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
          <div><label className="mb-1 block text-xs text-white/50">Reward Profile Banner</label><select className={field} value={form.rewardBanner} onChange={(e) => setForm({ ...form, rewardBanner: e.target.value })}><option value="">Tanpa Profile Banner</option>{banners.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
          <label className="flex items-center gap-2 self-end pb-2 text-sm text-white/70"><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} className="accent-rose-400" /> Misi aktif</label>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button disabled={saving} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-500 px-4 py-3 text-sm font-semibold text-white hover:bg-rose-400 disabled:opacity-50"><Save size={16} /> {saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Buat Misi'}</button>
            {editingId && <button type="button" onClick={() => { setEditingId(null); setForm(EMPTY_FORM) }} className="rounded-xl border border-white/10 px-4 py-3 text-sm text-white/70">Batal Edit</button>}
          </div>
        </form>
      </section>

      <section className={panel + ' mt-5'}>
        <div className="mb-4 flex items-center gap-2"><ToggleLeft className="text-[#e7a9c6]" size={19} /><div><h2 className="font-[Cambria,Georgia,serif] font-semibold">Daftar Misi</h2><p className="text-xs text-white/45">{missions.length} misi terdaftar · pilih edit untuk mengubah hadiah atau status.</p></div></div>
        {missions.length === 0 ? <p className="py-6 text-center text-sm text-white/40">Belum ada misi. Buat misi pertama di atas.</p> : <div className="space-y-2">
          {missions.map((mission) => <article key={mission.id} className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.025] p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-medium">{mission.title}</h3><span className="rounded-full bg-[#e7a9c6]/10 px-2 py-0.5 text-[10px] text-[#f3dce8]">{mission.type}</span><span className={'rounded-full px-2 py-0.5 text-[10px] ' + (mission.isActive ? 'bg-emerald-300/10 text-emerald-200' : 'bg-white/10 text-white/45')}>{mission.isActive ? 'Aktif' : 'Nonaktif'}</span></div><p className="mt-1 text-xs text-white/45">Target {mission.requirement} · {mission.rewardCoins} Coins · {mission.rewardExp} EXP{mission.rewardItem ? ' · Item' : ''}{mission.rewardFrame ? ' · Avatar Frame' : ''}{mission.rewardTitle ? ' · Title' : ''}{mission.rewardBanner ? ' · Profile Banner' : ''}</p></div>
            <button type="button" onClick={() => editMission(mission)} className="rounded-lg border border-[#e7a9c6]/20 px-3 py-2 text-xs font-semibold text-[#f3dce8] hover:bg-rose-400/10">Edit Misi</button>
          </article>)}
        </div>}
      </section>
      <p className="mt-5 text-xs leading-5 text-white/35">Perubahan hanya memengaruhi konfigurasi hadiah ke depan. Klaim Daily Reward yang sudah tercatat tidak dihapus, dan misi yang dinonaktifkan tetap menyimpan riwayat progres pengguna.</p>
    </main>
  )
}
