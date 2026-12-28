'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Download, FileSpreadsheet, Upload, ShieldCheck } from 'lucide-react'

type Kind = 'missions' | 'dailyRewards' | 'inventoryItems' | 'titles' | 'frames' | 'bannerEffects' | 'chatBubbles' | 'profileBanners'
const templates: Record<Kind, string> = {
  missions: 'title,description,type,requirement,rewardCoins,rewardExp,rewardItem,rewardFrame,rewardTitle,rewardBanner,isActive\nBaca 3 chapter,Selesaikan membaca tiga chapter,DAILY,3,20,10,,,,true',
  dailyRewards: 'day,coins,exp,item,frame,title,banner\n1,10,5,,,,\n2,15,8,,,,\n3,20,10,,,,\n4,25,12,,,,\n5,30,15,,,,\n6,40,20,,,,\n7,75,35,,,,',
  inventoryItems: 'name,description,type,itemId,value,price,isAvailable,isTransferable\nTiket Nama,Ganti nama profil,PROFILE_TICKET,,,100,false,false',
  titles: 'name,description,color,price,isAvailable\nPenjelajah Bintang,Gelar untuk profil,#E8DDE8,50,true',
  frames: 'name,description,category,price,isAvailable\nKupu Kupu Cahaya,Frame kupu kupu,ANIMAL,100,true',
  bannerEffects: 'name,description,style,price,isAvailable\nAurora,Efek aurora di pinggir banner,aurora,150,true',
  chatBubbles: 'name,description,style,price,isAvailable\nIce Glass,Bubble chat kaca es,ice-glass,75,true',
  profileBanners: 'name,description,imageFile,price,isAvailable\nAurora Sky,Banner langit aurora,aurora-sky.gif,150,true',
}
const labels: Record<Kind, string> = { missions: 'Misi', dailyRewards: 'Daily Reward', inventoryItems: 'Item hadiah / Inventory', titles: 'Title', frames: 'Avatar Frame', bannerEffects: 'Banner Effect', chatBubbles: 'Chat Bubble', profileBanners: 'Profile Banner' }

function readCsvColumn(input: string, columnIndex: number): string[] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < input.length; i++) {
    const char = input[i]
    if (char === '"') {
      if (quoted && input[i + 1] === '"') { cell += '"'; i++ }
      else quoted = !quoted
    } else if (char === ',' && !quoted) {
      row.push(cell.trim()); cell = ''
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && input[i + 1] === '\n') i++
      row.push(cell.trim()); cell = ''
      if (row.some(value => value.length)) rows.push(row)
      row = []
    } else cell += char
  }
  row.push(cell.trim())
  if (row.some(value => value.length)) rows.push(row)
  return rows.slice(1).map(values => values[columnIndex] || '').filter(Boolean)
}

export default function FounderBulkImportPage() {
  const [kind, setKind] = useState<Kind>('missions')
  const [csv, setCsv] = useState('')
  const [fileName, setFileName] = useState('')
  const [assetFiles, setAssetFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ message: string; imported?: number; skipped?: number; errors?: string[] } | null>(null)
  const [error, setError] = useState('')

  const rows = useMemo(() => csv.split(/\r?\n/).filter(line => line.trim()).length - 1, [csv])
  function downloadTemplate() {
    const blob = new Blob([templates[kind]], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url; anchor.download = `ellaria-${kind}-template.csv`; anchor.click()
    URL.revokeObjectURL(url)
  }
  async function importCsv() {
    setBusy(true); setError(''); setResult(null)
    try {
      const assets: { fileName: string; url: string }[] = []
      if (kind === 'profileBanners') {
        const expectedFiles = readCsvColumn(csv, 2)
        const uniqueNames = Array.from(new Set(expectedFiles))
        for (const name of uniqueNames) {
          const file = assetFiles.find(item => item.name === name)
          if (!file) throw new Error(`File aset "${name}" belum dipilih.`)
          if (!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type) || file.size > 3 * 1024 * 1024) {
            throw new Error(`Aset ${name} harus JPG, PNG, WebP, atau GIF maksimal 3 MB.`)
          }
          const base64 = await new Promise<string>((resolve,reject) => {
            const reader = new FileReader()
            reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Gagal membaca aset.'))
            reader.onerror = () => reject(new Error('Gagal membaca aset.'))
            reader.readAsDataURL(file)
          })
          const uploadResponse = await fetch('/api/upload', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({file:base64,fileName:file.name,mimeType:file.type,folder:'banners'}) })
          const uploadData = await uploadResponse.json()
          if (!uploadResponse.ok || !uploadData.success || !uploadData.data?.url) throw new Error(uploadData.message || `Upload aset ${name} gagal.`)
          assets.push({fileName:name,url:uploadData.data.url})
        }
      }
      const response = await fetch('/api/founder/bulk-import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, csv, assets }) })
      const data = await response.json()
      if (!response.ok || !data.success) throw new Error(data.message || 'Import gagal.')
      setResult(data); setCsv(''); setFileName(''); setAssetFiles([])
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Import gagal.') }
    finally { setBusy(false) }
  }

  return <main className="mx-auto min-h-[75vh] max-w-4xl px-3 py-5 pb-28 text-white">
    <Link href="/founder" className="mb-5 inline-flex items-center gap-2 text-sm text-white/55 hover:text-white"><ArrowLeft size={16}/> Founder Control</Link>
    <header className="mb-4"><div className="flex items-center gap-2 text-rose-300"><ShieldCheck size={18}/><span className="text-xs font-semibold uppercase tracking-[.18em]">Founder Control</span></div><h1 className="mt-1 font-[Cambria,Georgia,serif] text-xl font-bold">Bulk Import Center</h1><p className="mt-2 text-sm leading-6 text-white/50">Masukkan banyak data sekaligus melalui CSV. Data akan divalidasi sebelum disimpan; format yang salah tidak akan diimpor sebagian.</p></header>
    <section className="rounded-xl border border-rose-200/10 bg-[#241d27]/80 p-3 sm:p-4">
      <label className="block text-xs font-medium text-white/60">Kategori data</label>
      <select value={kind} onChange={e=>{setKind(e.target.value as Kind);setCsv('');setFileName('');setAssetFiles([]);setResult(null);setError('')}} className="mt-2 w-full rounded-xl border border-white/10 bg-[#1b1720]/90 px-3 py-2.5 text-sm text-white outline-none focus:border-rose-300/50">
        <option value="missions">Misi</option><option value="dailyRewards">Daily Reward</option><option value="inventoryItems">Item hadiah / Inventory</option><option value="titles">Title</option><option value="frames">Avatar Frame (tanpa gambar)</option><option value="bannerEffects">Banner Effect</option><option value="chatBubbles">Chat Bubble</option><option value="profileBanners">Profile Banner + gambar</option>
      </select>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[.025] p-3">
        <div className="flex items-center gap-3"><FileSpreadsheet className="text-rose-200" size={20}/><div><p className="text-sm font-medium">Template {labels[kind]}</p><p className="mt-1 text-xs text-white/40">Unduh CSV agar nama kolom sesuai format sistem.</p></div></div>
        <button type="button" onClick={downloadTemplate} className="inline-flex items-center gap-2 rounded-lg border border-rose-200/20 px-3 py-2 text-xs font-semibold text-rose-100"><Download size={14}/> Template</button>
      </div>
      <label className="mt-5 block text-xs font-medium text-white/60">Pilih file CSV</label>
      <input type="file" accept=".csv,text/csv" className="mt-2 block w-full text-xs text-white/60 file:mr-3 file:rounded-lg file:border-0 file:bg-rose-300/15 file:px-3 file:py-2 file:text-xs file:text-rose-100" onChange={async e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>1024*1024){setError('CSV maksimal 1 MB.');return}setFileName(file.name);setCsv(await file.text());setError('');setResult(null)}}/>
      {fileName && <p className="mt-2 text-xs text-rose-200">{fileName} · {Math.max(0,rows)} baris data</p>}
      {kind === 'profileBanners' && <>
        <label className="mt-4 block text-xs font-medium text-white/60">Pilih aset Profile Banner</label>
        <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple onChange={e=>setAssetFiles(Array.from(e.target.files ?? []))} className="mt-2 block w-full text-xs text-white/60 file:mr-3 file:rounded-lg file:border-0 file:bg-rose-300/15 file:px-3 file:py-2 file:text-xs file:text-rose-100"/>
        <p className="mt-1 text-xs text-white/40">{assetFiles.length} file dipilih. Nama file harus sama persis dengan kolom imageFile di CSV; maksimal 3 MB per gambar.</p>
      </>}
      <label className="mt-4 block text-xs font-medium text-white/60">Atau tempel isi CSV</label>
      <textarea value={csv} onChange={e=>setCsv(e.target.value)} rows={9} spellCheck={false} placeholder={templates[kind].split('\n')[0]} className="mt-2 w-full rounded-xl border border-white/10 bg-[#1b1720]/90 px-3 py-3 font-mono text-xs leading-5 text-white outline-none focus:border-rose-300/50"/>
      <p className="mt-2 text-xs leading-5 text-white/40">Gunakan UTF-8. Jangan mengubah nama kolom. ID hadiah kosmetik/item bersifat opsional, tetapi jika diisi harus cocok dengan kategori data yang benar.</p>
      {error && <p role="alert" className="mt-4 rounded-xl border border-rose-300/20 bg-rose-300/5 p-3 text-sm text-rose-200">{error}</p>}
      {result && <div role="status" className="mt-4 rounded-xl border border-emerald-300/20 bg-emerald-300/5 p-3 text-sm text-emerald-100"><p className="font-semibold">{result.message}</p><p className="mt-1 text-xs text-emerald-100/70">Berhasil: {result.imported ?? 0} · Dilewati karena duplikat: {result.skipped ?? 0}</p></div>}
      <button type="button" disabled={busy || !csv.trim() || rows<1} onClick={()=>void importCsv()} className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-rose-300 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-rose-200 disabled:cursor-not-allowed disabled:opacity-40"><Upload size={16}/>{busy?'Memvalidasi & mengimpor...':'Validasi dan Import'}</button>
    </section>
    <section className="mt-4 rounded-xl border border-white/10 bg-white/[.025] p-4"><h2 className="text-sm font-semibold">Catatan import tahap ini</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-white/45"><li>Saat ini mendukung Misi, Daily Reward, Item hadiah, Title, Avatar Frame, Banner Effect, Chat Bubble, dan Profile Banner dengan aset gambar.</li><li>Daily Reward akan memperbarui hari yang sudah ada; misi dan item yang terdeteksi duplikat akan dilewati.</li><li>Profile Banner menggunakan file gambar yang dipilih dari perangkat; import karya komik/novel dan gambar chapter masih memerlukan alur media khusus.</li><li>Import hanya tersedia untuk Founder dan seluruh batch divalidasi sebelum transaksi database.</li></ul></section>
  </main>
}
