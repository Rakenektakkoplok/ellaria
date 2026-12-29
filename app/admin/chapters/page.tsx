
'use client'

import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react'
import {
  ArrowDown, ArrowUp, AlertCircle, Check, FileImage, Loader2,
  Plus, RefreshCw, Trash2, UploadCloud, X, Search,
} from 'lucide-react'

type Series = { id: string; title: string }
type Chapter = {
  id: string
  number?: number
  chapterNumber?: number
  title: string | null
  slug?: string | null
  coinPrice: number
  contentType?: 'IMAGE' | 'NOVEL'
  isPublished?: boolean
  series: Series
}
type UploadedImage = {
  id: string
  pageNumber: number
  url: string | null
  storageKey: string
}
type PendingFile = {
  id: string
  file: File
  preview: string
  status: 'queued' | 'uploading' | 'done' | 'error'
  error?: string
}

const allowed = ['image/jpeg', 'image/png', 'image/webp']
const maxSize = 3 * 1024 * 1024
const chapterNo = (c: Chapter) => c.chapterNumber ?? c.number ?? 0
const glass = 'border border-sky-200/15 bg-white/[0.045] shadow-xl shadow-slate-950/10 backdrop-blur-md'
const inputClass = 'mt-2 w-full min-w-0 rounded-xl border border-sky-200/15 bg-[#172536]/80 px-4 py-3 text-sm text-white outline-none transition placeholder:text-sky-300/50 focus:border-sky-400/60 focus:ring-2 focus:ring-sky-500/15'
const buttonClass = 'rounded-xl bg-sky-200 px-5 py-3 text-sm font-semibold text-[#172536] shadow-lg shadow-slate-950/20 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50'

export default function AdminChaptersPage() {
  const [chapters, setChapters] = useState<Chapter[]>([])
  const [series, setSeries] = useState<Series[]>([])
  const [seriesSearch, setSeriesSearch] = useState('')
  const [seriesLoading, setSeriesLoading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [showUpload, setShowUpload] = useState(false)
  const [search, setSearch] = useState('')
  const [seriesFilter, setSeriesFilter] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [totalChapters, setTotalChapters] = useState(0)
  const [selectedId, setSelectedId] = useState('')
  const [images, setImages] = useState<UploadedImage[]>([])
  const [pending, setPending] = useState<PendingFile[]>([])
  const [error, setError] = useState('')
  const [uploadMessage, setUploadMessage] = useState('')
  const [form, setForm] = useState({ seriesId: '', number: '', title: '', slug: '', coinPrice: '0' })
  const fileRef = useRef<HTMLInputElement>(null)
  const selected = chapters.find(c => c.id === selectedId)
  const selectedSeries = series.find(s => s.id === form.seriesId)

  async function loadSeries(query = '') {
    setSeriesLoading(true)
    try {
      const params = new URLSearchParams({ page: '1', limit: '100' })
      if (query.trim()) params.set('search', query.trim())
      const r = await fetch(`/api/admin/series?${params.toString()}`, { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok || !j.success) throw new Error(j.message || 'Gagal mengambil series')
      setSeries(j.data || [])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal mengambil series')
    } finally {
      setSeriesLoading(false)
    }
  }

  async function loadChapters() {
    setLoading(true)
    setError('')
    try {
      const p = new URLSearchParams()
      if (seriesFilter) p.set('seriesId', seriesFilter)
      if (search.trim()) p.set('search', search.trim())
      p.set('page', String(currentPage))
      p.set('limit', '50')
      const r = await fetch(`/api/admin/chapters?${p}`, { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok || !j.success) throw new Error(j.message || 'Gagal mengambil chapter')
      setChapters(j.data || [])
      setTotalPages(j.pagination?.totalPages || 1)
      setTotalChapters(j.pagination?.total || 0)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal mengambil chapter')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadSeries() }, [])
  useEffect(() => {
    const timer = window.setTimeout(() => loadSeries(seriesSearch), 300)
    return () => window.clearTimeout(timer)
  }, [seriesSearch])
  useEffect(() => { loadChapters() }, [seriesFilter, currentPage])

  async function createChapter(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      if (!form.seriesId) throw new Error('Pilih series terlebih dahulu')
      if (form.number.trim() === '') throw new Error('Nomor chapter wajib diisi')
      const n = Number(form.number)
      if (!Number.isFinite(n) || n < 0) throw new Error('Nomor chapter harus 0 atau lebih')
      const r = await fetch('/api/admin/chapters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seriesId: form.seriesId,
          number: n,
          title: form.title.trim(),
          slug: form.slug.trim(),
          coinPrice: Number(form.coinPrice || 0),
        }),
      })
      const j = await r.json()
      if (!r.ok || !j.success) throw new Error(j.message || 'Gagal membuat chapter')
      const id = j.data?.id
      setForm({ seriesId: '', number: '', title: '', slug: '', coinPrice: '0' })
      setSeriesSearch('')
      setShowForm(false)
      if (currentPage !== 1) setCurrentPage(1)
      else await loadChapters()
      if (id) openUpload(id)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal membuat chapter')
    } finally {
      setSaving(false)
    }
  }

  async function togglePublish(c: Chapter) {
    const next = !(c.isPublished ?? true)
    setError('')
    try {
      const r = await fetch(`/api/admin/chapters/${c.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isPublished: next }),
      })
      const j = await r.json()
      if (!r.ok || !j.success) throw new Error(j.message || 'Gagal mengubah status')
      setChapters(old => old.map(x => x.id === c.id ? { ...x, isPublished: next } : x))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal mengubah status')
    }
  }

  async function deleteChapter(c: Chapter) {
    if (!window.confirm(`Hapus chapter "${c.title || `Chapter ${chapterNo(c)}`}" beserta seluruh halamannya? Tindakan ini tidak dapat dibatalkan.`)) return
    setError('')
    try {
      const r = await fetch(`/api/admin/chapters/${c.id}`, { method: 'DELETE' })
      const j = await r.json()
      if (!r.ok || !j.success) throw new Error(j.message || 'Gagal menghapus chapter')
      if (chapters.length === 1 && currentPage > 1) setCurrentPage(page => page - 1)
      else {
        setChapters(old => old.filter(x => x.id !== c.id))
        setTotalChapters(total => Math.max(0, total - 1))
      }
      if (selectedId === c.id) closeUpload()
      if (j.warning) setError(j.warning)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menghapus chapter')
    }
  }

  async function loadImages(id: string) {
    const r = await fetch(`/api/admin/chapters/${id}/images`, { cache: 'no-store' })
    const j = await r.json()
    if (!r.ok || !j.success) throw new Error(j.message || 'Gagal mengambil halaman')
    setImages(j.data || [])
  }

  async function openUpload(id: string) {
    const c = chapters.find(x => x.id === id)
    if (c?.contentType === 'NOVEL') return
    setSelectedId(id)
    setPending([])
    setImages([])
    setUploadMessage('')
    setShowUpload(true)
    try {
      await loadImages(id)
    } catch (e) {
      setUploadMessage(e instanceof Error ? e.message : 'Gagal mengambil halaman')
    }
  }

  function closeUpload() {
    if (uploading) return
    pending.forEach(x => URL.revokeObjectURL(x.preview))
    setPending([])
    setImages([])
    setSelectedId('')
    setShowUpload(false)
    if (fileRef.current) fileRef.current.value = ''
  }

  function chooseFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || [])
    const valid = files.filter(f => allowed.includes(f.type) && f.size <= maxSize)
    const invalidCount = files.length - valid.length
    const existing = new Set(pending.map(x => `${x.file.name}-${x.file.size}-${x.file.lastModified}`))
    const unique = valid.filter(f => {
      const key = `${f.name}-${f.size}-${f.lastModified}`
      if (existing.has(key)) return false
      existing.add(key)
      return true
    })
    const sorted = unique.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
    setPending(old => [...old, ...sorted.map(file => ({
      id: `${file.name}-${file.size}-${file.lastModified}-${Math.random()}`,
      file,
      preview: URL.createObjectURL(file),
      status: 'queued' as const,
    }))])
    setUploadMessage(invalidCount ? `${invalidCount} file dilewati. Gunakan JPG, PNG, WebP maksimal 3MB.` : '')
    e.target.value = ''
  }

  function movePending(id: string, direction: -1 | 1) {
    setPending(old => {
      const i = old.findIndex(x => x.id === id)
      const to = i + direction
      if (i < 0 || to < 0 || to >= old.length) return old
      const next = [...old]
      const [item] = next.splice(i, 1)
      next.splice(to, 0, item)
      return next
    })
  }

  async function uploadAll() {
    if (!selectedId || uploading) return
    const queue = pending.filter(x => x.status === 'queued' || x.status === 'error')
    if (!queue.length) return
    setUploading(true)
    setUploadMessage('')
    try {
      let nextPage = images.reduce((n, x) => Math.max(n, x.pageNumber), 0) + 1
      for (const item of queue) {
        setPending(old => old.map(x => x.id === item.id ? { ...x, status: 'uploading' } : x))
        try {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Gagal membaca file'))
            reader.onerror = () => reject(new Error('Gagal membaca file'))
            reader.readAsDataURL(item.file)
          })
          const dimensions = await new Promise<{ width: number; height: number }>(resolve => {
            const img = new Image()
            const url = URL.createObjectURL(item.file)
            img.onload = () => { resolve({ width: img.width, height: img.height }); URL.revokeObjectURL(url) }
            img.onerror = () => { resolve({ width: 0, height: 0 }); URL.revokeObjectURL(url) }
            img.src = url
          })
          const up = await fetch('/api/upload', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              file: dataUrl,
              fileName: item.file.name,
              mimeType: item.file.type,
              folder: 'chapters',
              chapterId: selectedId,
            }),
          })
          let uj: { success?: boolean; message?: string; data?: { storageKey?: string } } | null = null
          try {
            uj = await up.json() as { success?: boolean; message?: string; data?: { storageKey?: string } }
          } catch {
            if (up.status === 413) throw new Error('Gambar terlalu besar untuk dikirim ke server. Maksimal 3 MB per halaman.')
            throw new Error('Server tidak memberikan respons upload yang valid.')
          }
          if (!up.ok || !uj?.success) throw new Error(uj?.message || `Gagal upload ${item.file.name}`)
          const uploadedStorageKey = typeof uj.data?.storageKey === 'string' ? uj.data.storageKey : ''
          if (!uploadedStorageKey) throw new Error('Server tidak mengembalikan storage key untuk file ini.')

          const save = await fetch(`/api/admin/chapters/${selectedId}/images`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              storageKey: uploadedStorageKey,
              pageNumber: nextPage,
              width: dimensions.width || null,
              height: dimensions.height || null,
            }),
          })
          let sj: { success?: boolean; message?: string } | null = null
          try { sj = await save.json() as { success?: boolean; message?: string } } catch { sj = null }
          if (!save.ok || !sj?.success) {
            try {
              await fetch(`/api/admin/chapters/${selectedId}/images`, {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ storageKey: uploadedStorageKey }),
              })
            } catch (cleanupError) {
              console.error('ADMIN_CHAPTER_IMAGE_CLEANUP_ERROR:', cleanupError)
            }
            throw new Error(sj?.message || `Gagal menyimpan ${item.file.name}. File sementara sudah dicoba dibersihkan.`)
          }
          nextPage++
          setPending(old => old.map(x => x.id === item.id ? { ...x, status: 'done' } : x))
        } catch (e) {
          setPending(old => old.map(x => x.id === item.id ? {
            ...x,
            status: 'error',
            error: e instanceof Error ? e.message : 'Upload gagal',
          } : x))
        }
      }
      await loadImages(selectedId)
      setUploadMessage('Proses upload selesai. Periksa status file jika ada yang gagal.')
    } catch (e) {
      setUploadMessage(e instanceof Error ? e.message : 'Upload gagal')
    } finally {
      setUploading(false)
    }
  }

  async function moveSaved(id: string, direction: -1 | 1) {
    const i = images.findIndex(x => x.id === id)
    const to = i + direction
    if (i < 0 || to < 0 || to >= images.length || !selectedId) return
    const next = [...images]
    const [item] = next.splice(i, 1)
    next.splice(to, 0, item)
    const ordered = next.map((x, index) => ({ ...x, pageNumber: index + 1 }))
    setImages(ordered)
    try {
      const r = await fetch(`/api/admin/chapters/${selectedId}/images`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pages: ordered.map(x => ({ id: x.id, pageNumber: x.pageNumber })) }),
      })
      const j = await r.json()
      if (!r.ok || !j.success) throw new Error(j.message || 'Gagal menyimpan urutan')
      await loadImages(selectedId)
    } catch (e) {
      setUploadMessage(e instanceof Error ? e.message : 'Gagal menyimpan urutan')
      await loadImages(selectedId)
    }
  }

  async function deleteImage(id: string) {
    if (!selectedId || !window.confirm('Hapus halaman ini?')) return
    try {
      const r = await fetch(`/api/admin/chapters/${selectedId}/images`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageId: id }),
      })
      const j = await r.json()
      if (!r.ok || !j.success) throw new Error(j.message || 'Gagal menghapus halaman')
      await loadImages(selectedId)
    } catch (e) {
      setUploadMessage(e instanceof Error ? e.message : 'Gagal menghapus halaman')
    }
  }

  const queued = pending.filter(x => x.status === 'queued' || x.status === 'error').length

  return (
    <main className="min-h-screen bg-[#172536] px-3 py-4 text-white/90 sm:px-5 md:px-6 md:py-5">
      <div className="pointer-events-none fixed inset-0 -z-0 bg-[radial-gradient(ellipse_at_12%_0%,rgba(168,201,238,0.11),transparent_42%),radial-gradient(ellipse_at_90%_35%,rgba(132,171,211,0.07),transparent_38%)]" />
      <div className="relative z-10 mx-auto max-w-7xl">
        <header className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-sky-200">Studio chapter</p>
            <h1 className="mt-1 font-[Cambria,Georgia,serif] text-xl font-semibold sm:text-2xl">Admin Chapters</h1>
            <p className="mt-2 text-sm text-white/45">Kelola chapter, publikasi, dan halaman komik.</p>
          </div>
          <button type="button" onClick={() => setShowForm(x => !x)} className={buttonClass}>
            <Plus size={16} className="mr-2 inline" />{showForm ? 'Tutup Form' : 'Tambah Chapter'}
          </button>
        </header>

        {showForm && (
          <form onSubmit={createChapter} className={`${glass} mb-6 rounded-xl p-4 sm:p-6`}>
            <div className="mb-5">
              <p className="text-xs font-semibold uppercase tracking-widest text-sky-200">Chapter baru</p>
              <h2 className="mt-1 font-[Cambria,Georgia,serif] text-lg font-semibold">Buat chapter baru</h2>
              <p className="mt-1 text-xs text-white/45">Cari dan pilih series terlebih dahulu, lalu lengkapi detail chapter.</p>
            </div>

            <div className="mb-4">
              <label className="mb-2 block text-sm font-medium text-white/70">Cari series</label>
              <div className="relative">
                <Search size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sky-200" />
                <input
                  value={seriesSearch}
                  onChange={e => setSeriesSearch(e.target.value)}
                  placeholder="Ketik judul series yang ingin dicari..."
                  className="w-full min-w-0 rounded-xl border border-sky-200/20 bg-[#172536]/85 py-3 pl-11 pr-4 text-sm outline-none placeholder:text-sky-300/50 focus:border-sky-400/70 focus:ring-2 focus:ring-sky-500/15"
                />
                {seriesSearch && (
                  <button type="button" onClick={() => setSeriesSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-white/45 hover:text-white" aria-label="Hapus pencarian">
                    <X size={15} />
                  </button>
                )}
              </div>
              <div className="mt-2 max-h-48 overflow-y-auto rounded-xl border border-sky-200/15 bg-[#172536]/75">
                {seriesLoading ? (
                  <p className="p-3 text-sm text-white/45"><Loader2 size={15} className="mr-2 inline animate-spin" />Mencari series...</p>
                ) : series.length === 0 ? (
                  <p className="p-3 text-sm text-sky-300/50">{seriesSearch ? 'Series tidak ditemukan.' : 'Belum ada series.'}</p>
                ) : (
                  series.map(s => (
                    <button
                      type="button"
                      key={s.id}
                      onClick={() => setForm(current => ({ ...current, seriesId: s.id }))}
                      className={`flex w-full items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3 text-left text-sm last:border-0 transition hover:bg-sky-200/10 ${form.seriesId === s.id ? 'bg-sky-400/15 text-slate-100' : 'text-white/70'}`}
                    >
                      <span className="min-w-0 truncate">{s.title}</span>
                      {form.seriesId === s.id && <Check size={16} className="shrink-0 text-sky-200" />}
                    </button>
                  ))
                )}
              </div>
              <p className="mt-2 text-xs text-sky-300/50">
                {selectedSeries ? <>Dipilih: <span className="font-medium text-slate-100">{selectedSeries.title}</span></> : 'Belum ada series yang dipilih.'}
              </p>
            </div>

            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              <label className="block min-w-0 text-sm text-white/70">
                Nomor chapter (0 untuk prolog)
                <input required type="number" min="0" step="any" value={form.number} onChange={e => setForm({ ...form, number: e.target.value })} placeholder="Contoh: 0 atau 12" className={inputClass} />
              </label>
              <label className="block min-w-0 text-sm text-white/70">
                Judul (boleh kosong)
                <input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="Kosong = Prolog / Chapter nomor" className={inputClass} />
              </label>
              <label className="block min-w-0 text-sm text-white/70">
                Slug (opsional)
                <input value={form.slug} onChange={e => setForm({ ...form, slug: e.target.value.toLowerCase().replace(/\s+/g, '-') })} placeholder="chapter-12" className={inputClass} />
              </label>
              <label className="block min-w-0 text-sm text-white/70">
                Harga coin
                <input type="number" min="0" value={form.coinPrice} onChange={e => setForm({ ...form, coinPrice: e.target.value })} className={inputClass} />
              </label>
            </div>
            <button type="submit" disabled={saving || !form.seriesId} className={`${buttonClass} mt-5 w-full sm:w-auto`}>
              {saving ? 'Menyimpan...' : 'Simpan Chapter'}
            </button>
          </form>
        )}

        <div className={`${glass} mb-5 rounded-xl p-3 sm:p-4`}>
          <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(180px,240px)_auto]">
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && (currentPage === 1 ? loadChapters() : setCurrentPage(1))}
              placeholder="Cari chapter..."
              className="w-full min-w-0 rounded-xl border border-sky-200/15 bg-[#172536]/80 px-4 py-3 text-sm outline-none placeholder:text-sky-300/50 focus:border-sky-400/60"
            />
            <select value={seriesFilter} onChange={e => { setSeriesFilter(e.target.value); setCurrentPage(1) }} className="w-full min-w-0 rounded-xl border border-sky-200/15 bg-[#172536]/80 px-4 py-3 text-sm outline-none focus:border-sky-400/60">
              <option value="">Semua series</option>
              {series.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
            </select>
            <button type="button" onClick={() => currentPage === 1 ? loadChapters() : setCurrentPage(1)} className={`${buttonClass} w-full sm:w-auto`}>
              <RefreshCw size={15} className="mr-2 inline" />Cari
            </button>
          </div>
        </div>

        {error && <p className="mb-4 rounded-xl border border-sky-300/20 bg-sky-300/10 p-3 text-sm text-sky-200"><AlertCircle size={15} className="mr-2 inline" />{error}</p>}

        <section className={`${glass} overflow-hidden rounded-xl`}>
          {loading ? (
            <p className="p-8 text-white/45">Memuat chapter...</p>
          ) : chapters.length === 0 ? (
            <p className="p-10 text-center text-white/45">Belum ada chapter.</p>
          ) : chapters.map(c => {
            const n = chapterNo(c)
            const published = c.isPublished ?? true
            return (
              <article key={c.id} className="flex flex-col justify-between gap-4 border-b border-slate-100/[0.07] p-4 last:border-0 sm:flex-row sm:items-center sm:p-4">
                <div className="min-w-0">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-sky-200">CH {String(n).padStart(2, '0')}</span>
                    <span className="rounded-full border border-white/10 px-2 py-1 text-[10px] text-white/45">{c.contentType || 'IMAGE'}</span>
                    <span className={`rounded-full px-2 py-1 text-[10px] ${published ? 'bg-emerald-300/10 text-emerald-200' : 'bg-amber-300/10 text-amber-200'}`}>{published ? 'PUBLISHED' : 'DRAFT'}</span>
                  </div>
                  <p className="break-words font-semibold">{c.title || (n === 0 ? 'Prolog' : `Chapter ${n}`)}</p>
                  <p className="mt-1 break-words text-xs text-sky-300/50">{c.series?.title} {c.slug ? ` · /${c.slug}` : ''} · {c.coinPrice} Coin</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {c.contentType !== 'NOVEL' && <button type="button" onClick={() => openUpload(c.id)} className="rounded-lg border border-sky-200/25 bg-sky-200/10 px-3 py-2 text-sm text-slate-100"><UploadCloud size={15} className="mr-1 inline" />Halaman</button>}
                  <button type="button" onClick={() => togglePublish(c)} className="rounded-lg border border-white/10 px-3 py-2 text-sm hover:bg-white/5">{published ? 'Jadikan Draft' : 'Publikasikan'}</button>
                  <button type="button" onClick={() => deleteChapter(c)} className="rounded-lg border border-sky-300/20 px-3 py-2 text-sm text-sky-200"><Trash2 size={14} className="mr-1 inline" />Hapus</button>
                </div>
              </article>
            )
          })}
        </section>

        {!loading && totalChapters > 0 && (
          <div className={`${glass} mt-4 flex flex-col items-center justify-between gap-3 rounded-xl p-3 sm:flex-row`}>
            <p className="text-xs text-white/50">Menampilkan {chapters.length} dari {totalChapters} chapter · Halaman {currentPage}/{totalPages}</p>
            <div className="flex items-center gap-2">
              <button type="button" disabled={currentPage <= 1} onClick={() => setCurrentPage(page => Math.max(1, page - 1))} className="rounded-lg border border-white/10 px-3 py-2 text-sm disabled:opacity-30">Sebelumnya</button>
              <button type="button" disabled={currentPage >= totalPages} onClick={() => setCurrentPage(page => Math.min(totalPages, page + 1))} className="rounded-lg border border-white/10 px-3 py-2 text-sm disabled:opacity-30">Berikutnya</button>
            </div>
          </div>
        )}

        {showUpload && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 backdrop-blur-sm sm:p-4">
            <div className={`${glass} max-h-[94vh] w-full max-w-5xl overflow-y-auto rounded-xl bg-[#172536]/95 p-4 sm:p-6`}>
              <div className="mb-5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-xl font-semibold">{selected?.title || `Chapter ${selected ? chapterNo(selected) : ''}`}</h2>
                  <p className="text-sm text-white/45">Urutkan file sebelum upload. Urutan bisa diubah manual.</p>
                </div>
                <button type="button" onClick={closeUpload} disabled={uploading} className="shrink-0 rounded-lg border border-white/10 p-2"><X /></button>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-sky-200/25 bg-sky-200/10 px-4 py-3 text-slate-100">
                <Plus size={16} />Pilih gambar
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={chooseFiles} className="sr-only" disabled={uploading} />
              </label>
              <p className="mt-2 text-xs text-sky-300/50">JPG, PNG, WebP · maksimal 3MB per file. Nama file otomatis diurutkan secara numerik saat dipilih.</p>

              {pending.length > 0 && (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {pending.map((x, i) => (
                    <div key={x.id} className="flex min-w-0 gap-3 rounded-xl border border-sky-200/15 bg-white/[0.025] p-3">
                      <img src={x.preview} alt={x.file.name} className="h-24 w-16 shrink-0 rounded-lg object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">{i + 1}. {x.file.name}</p>
                        <p className="mt-1 text-xs text-white/45">{(x.file.size / 1024).toFixed(0)} KB · {x.status}</p>
                        {x.error && <p className="break-words text-xs text-sky-300">{x.error}</p>}
                        <div className="mt-2 flex gap-2">
                          <button type="button" disabled={uploading || i === 0} onClick={() => movePending(x.id, -1)} className="rounded border border-white/10 p-1 disabled:opacity-30"><ArrowUp size={14} /></button>
                          <button type="button" disabled={uploading || i === pending.length - 1} onClick={() => movePending(x.id, 1)} className="rounded border border-white/10 p-1 disabled:opacity-30"><ArrowDown size={14} /></button>
                          <button type="button" disabled={uploading} onClick={() => { URL.revokeObjectURL(x.preview); setPending(old => old.filter(y => y.id !== x.id)) }} className="rounded border border-sky-300/20 p-1 text-sky-200"><Trash2 size={14} /></button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <button type="button" disabled={uploading || queued === 0} onClick={uploadAll} className={`${buttonClass} mt-4 w-full`}>
                {uploading ? <><Loader2 size={16} className="mr-2 inline animate-spin" />Mengupload...</> : `Upload ${queued} halaman`}
              </button>
              {uploadMessage && <p className="mt-3 rounded-xl border border-sky-200/15 bg-white/[0.03] p-3 text-sm text-white/70">{uploadMessage}</p>}

              <div className="mt-7">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h3 className="font-semibold">Halaman tersimpan</h3>
                  <span className="text-xs text-white/45">{images.length} halaman</span>
                </div>
                {images.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-sky-200/20 p-8 text-center text-sm text-sky-300/50"><FileImage className="mx-auto mb-2" />Belum ada halaman tersimpan.</p>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5">
                    {images.map((im, i) => (
                      <div key={im.id} className="overflow-hidden rounded-xl border border-sky-200/15 bg-white/[0.025]">
                        <div className="aspect-[3/4] bg-black/30">{im.url && <img src={im.url} alt={`Halaman ${im.pageNumber}`} className="h-full w-full object-cover" />}</div>
                        <div className="flex items-center justify-between gap-1 p-2">
                          <span className="text-xs">Hal. {im.pageNumber}</span>
                          <div className="flex gap-1">
                            <button type="button" disabled={i === 0} onClick={() => moveSaved(im.id, -1)} className="rounded border border-white/10 p-1 disabled:opacity-30"><ArrowUp size={13} /></button>
                            <button type="button" disabled={i === images.length - 1} onClick={() => moveSaved(im.id, 1)} className="rounded border border-white/10 p-1 disabled:opacity-30"><ArrowDown size={13} /></button>
                            <button type="button" onClick={() => deleteImage(im.id)} className="rounded border border-sky-300/20 p-1 text-sky-200"><Trash2 size={13} /></button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
