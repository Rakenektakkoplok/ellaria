'use client'

import { ChangeEvent, FormEvent, useEffect, useState } from 'react'

type SeriesOption = { id: string; title: string; slug: string; type?: string; published?: boolean }

type Banner = {
  id: string
  title: string | null
  description: string | null
  image: string
  link: string | null
  order: number
  isActive: boolean
  isPinned: boolean
}

export default function AdminBannersPage() {
  const [banners, setBanners] = useState<Banner[]>([])
  const [seriesOptions, setSeriesOptions] = useState<SeriesOption[]>([])
  const [seriesLoading, setSeriesLoading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState('')

  const [form, setForm] = useState({
    title: '',
    description: '',
    image: '',
    link: '',
    order: '0',
    isPinned: false,
  })

  async function loadBanners() {
    try {
      setLoading(true)

      const response = await fetch(
        '/api/admin/banners',
        { cache: 'no-store' }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Gagal mengambil banner'
        )
      }

      setBanners(result.data || [])
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan'
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadBanners()
    void loadSeriesOptions()
  }, [])

  async function loadSeriesOptions() {
    try {
      setSeriesLoading(true)
      const response = await fetch('/api/admin/series?limit=100', { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal memuat daftar series.')
      setSeriesOptions(Array.isArray(result.data) ? result.data.filter((item: SeriesOption) => item.published === true).map((item: SeriesOption) => ({
        id: item.id,
        title: item.title,
        slug: item.slug,
        type: item.type,
        published: item.published,
      })) : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar series.')
    } finally {
      setSeriesLoading(false)
    }
  }

  async function uploadBannerImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Gunakan gambar JPG, PNG, atau WEBP.')
      event.target.value = ''
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Ukuran gambar maksimal 5 MB.')
      event.target.value = ''
      return
    }
    setError('')
    setImageFile(file)
    setImagePreview(URL.createObjectURL(file))
    setUploading(true)
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
          const value = String(reader.result || '')
          const encoded = value.split(',')[1]
          if (!encoded) reject(new Error('Gagal membaca gambar.'))
          else resolve(encoded)
        }
        reader.onerror = () => reject(new Error('Gagal membaca gambar.'))
        reader.readAsDataURL(file)
      })
      const response = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file: base64, fileName: file.name, mimeType: file.type, folder: 'banners' }),
      })
      const result = await response.json()
      if (!response.ok || !result.success || !result.data?.url) throw new Error(result.message || 'Upload banner gagal.')
      setForm(current => ({ ...current, image: result.data.url }))
    } catch (err) {
      setImageFile(null)
      setImagePreview('')
      setError(err instanceof Error ? err.message : 'Upload banner gagal.')
    } finally {
      setUploading(false)
    }
  }

  async function updateBannerStatus(id: string, isActive: boolean) {
    try {
      const response = await fetch('/api/admin/banners', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, isActive }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal memperbarui banner.')
      await loadBanners()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui banner.')
    }
  }

  async function deleteBanner(id: string) {
    if (!window.confirm('Hapus banner ini?')) return
    try {
      const response = await fetch(`/api/admin/banners?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal menghapus banner.')
      await loadBanners()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus banner.')
    }
  }

  function startEditing(banner: Banner) {
    setEditingId(banner.id)
    setForm({
      title: banner.title || '',
      description: banner.description || '',
      image: banner.image,
      link: banner.link || '',
      order: String(banner.order ?? 0),
      isPinned: banner.isPinned,
    })
    setImageFile(null)
    setImagePreview('')
    setError('')
    setShowForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function resetForm() {
    setEditingId(null)
    setForm({ title: '', description: '', image: '', link: '', order: '0', isPinned: false })
    setImageFile(null)
    setImagePreview('')
  }

  async function createBanner(event: FormEvent) {
    event.preventDefault()
    if (!form.image) {
      setError('Unggah gambar banner terlebih dahulu.')
      return
    }
    if (!/^\/series\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.link)) {
      setError('Pilih komik atau novel yang sudah dipublikasikan untuk tombol Baca Sekarang.')
      return
    }

    try {
      setSaving(true)

      const response = await fetch(
        '/api/admin/banners',
        {
          method: editingId ? 'PATCH' : 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(editingId ? { id: editingId, ...form } : form),
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Gagal membuat banner'
        )
      }

      resetForm()
      setShowForm(false)

      await loadBanners()
    } catch (err) {
      alert(
        err instanceof Error
          ? err.message
          : 'Gagal membuat banner'
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="min-h-screen bg-[#172536] px-3 py-4 text-white md:px-6">
      <div className="mx-auto max-w-7xl">

        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-[Cambria,Georgia,serif] text-2xl font-bold">
              Admin Banners
            </h1>

            <p className="mt-1 text-sm text-white/45">
              Kelola banner utama Ellaria.
            </p>
          </div>

          <button
            onClick={() => {
              if (showForm) resetForm()
              setShowForm(current => !current)
            }}
            className="rounded-xl border border-[#9FB8D4]/20 bg-[#9FB8D4]/10 px-5 py-3 text-sm font-semibold text-[#DCE7F2] transition hover:bg-[#9FB8D4]/15"
          >
            {showForm
              ? 'Tutup Form'
              : '+ Tambah Banner'}
          </button>
        </div>

        {showForm && (
          <form
            onSubmit={createBanner}
            className="mb-4 rounded-xl border border-white/10 bg-white/[0.03] p-4"
          >
            <h2 className="mb-3 text-base font-semibold">
              {editingId ? 'Edit Banner' : 'Tambah Banner'}
            </h2>

            <div className="grid gap-3">

              <input
                value={form.title}
                onChange={event =>
                  setForm(current => ({
                    ...current,
                    title: event.target.value,
                  }))
                }
                placeholder="Judul banner"
                className="rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm outline-none"
              />

              <textarea
                value={form.description}
                maxLength={280}
                onChange={event => setForm(current => ({ ...current, description: event.target.value }))}
                placeholder="Deskripsi singkat komik/novel (maks. 280 karakter)"
                rows={3}
                className="rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm outline-none"
              />
              <p className="-mt-3 text-right text-xs text-white/40">{form.description.length}/280</p>

              <div className="rounded-lg border border-white/10 bg-[#172536]/70 p-3">
                <label className="mb-2 block text-sm font-medium text-[#DCE7F2]">Gambar banner</label>
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={uploadBannerImage} disabled={uploading || saving} className="block w-full text-sm text-[#9FB8D4] file:mr-3 file:rounded-lg file:border-0 file:bg-[#9FB8D4]/10 file:px-3 file:py-2 file:text-[#DCE7F2]" />
                <p className="mt-2 text-xs text-[#B8CDE2]">JPG, PNG, atau WEBP · Maksimal 5 MB.</p>
                {uploading && <p className="mt-2 text-xs text-[#9FB8D4]">Mengunggah gambar...</p>}
                {imagePreview && <img src={imagePreview} alt="Pratinjau banner" className="mt-3 aspect-video max-h-56 w-full rounded-lg object-cover" />}
                {form.image && !imagePreview && <p className="mt-2 break-all text-xs text-emerald-300">Gambar berhasil diunggah.</p>}
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-[#DCE7F2]">Tujuan tombol “Baca Sekarang”</label>
                <select
                  value={form.link}
                  onChange={event => setForm(current => ({ ...current, link: event.target.value }))}
                  disabled={seriesLoading}
                  className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-white outline-none disabled:opacity-60"
                >
                  <option value="">Pilih komik/novel tujuan</option>
                  {seriesOptions.map(series => (
                    <option key={series.id} value={`/series/${series.slug}`}>
                      {series.title}{series.type ? ` · ${series.type}` : ''}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-white/40">
                  Tombol akan langsung membuka halaman detail series yang dipilih.
                </p>
                {seriesOptions.length === 0 && !seriesLoading && (
                  <p className="mt-1 text-xs text-amber-200/80">Belum ada series yang tersedia. Tambahkan series terlebih dahulu.</p>
                )}
              </div>

              <label className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-[#DCE7F2]">
                <input type="checkbox" checked={form.isPinned} onChange={event => setForm(current => ({ ...current, isPinned: event.target.checked }))} className="h-4 w-4 accent-[#9FB8D4]" />
                <span>Prioritaskan banner ini di Home</span>
              </label>

              <input
                type="number"
                value={form.order}
                onChange={event =>
                  setForm(current => ({
                    ...current,
                    order: event.target.value,
                  }))
                }
                placeholder="Urutan"
                className="rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm outline-none"
              />

            </div>

            <button
              type="submit"
              disabled={saving || uploading || !form.image}
              className="mt-5 rounded-xl bg-[#9FB8D4] px-6 py-3 text-sm font-semibold text-[#172536] disabled:opacity-50"
            >
              {saving
                ? 'Menyimpan...'
                : editingId ? 'Simpan Perubahan' : 'Simpan Banner'}
            </button>
          </form>
        )}

        {error && (
          <div className="mb-5 rounded-xl bg-red-500/10 p-4 text-sm text-red-300">
            {error}
          </div>
        )}

        <div className="grid gap-5 md:grid-cols-2">

          {loading ? (
            <div className="text-white/45">
              Memuat banner...
            </div>
          ) : banners.length === 0 ? (
            <div className="text-white/45">
              Belum ada banner.
            </div>
          ) : (
            banners.map(banner => (
              <div
                key={banner.id}
                className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]"
              >
                <div className="aspect-video bg-black">
                  <img
                    src={banner.image}
                    alt={banner.title || 'Banner Ellaria'}
                    className="h-full w-full object-cover"
                  />
                </div>

                <div className="p-4">
                  <h3 className="font-semibold">
                    {banner.title || 'Tanpa judul'}
                  </h3>

                  {banner.description && <p className="mt-2 line-clamp-2 text-sm text-[#9FB8D4]">{banner.description}</p>}
                  <p className="mt-1 text-xs text-white/35">Tujuan: {banner.link || 'Belum diatur'}</p>
                  <p className="mt-1 text-xs text-white/35">
                    Order: {banner.order}
                  </p>

                  <p className="mt-1 text-xs text-white/35">Prioritas: {banner.isPinned ? 'Diprioritaskan' : 'Normal'}</p>
                  <p className="mt-1 text-xs text-white/35">
                    {banner.isActive
                      ? 'Aktif'
                      : 'Nonaktif'}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => startEditing(banner)}
                      className="rounded-lg border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-semibold text-white/90 transition hover:bg-white/10"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => updateBannerStatus(banner.id, !banner.isActive)}
                      className="rounded-lg border border-[#9FB8D4]/20 bg-[#9FB8D4]/10 px-3 py-2 text-xs font-semibold text-[#DCE7F2] transition hover:bg-[#9FB8D4]/15"
                    >
                      {banner.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteBanner(banner.id)}
                      className="rounded-lg border border-red-300/20 bg-red-400/10 px-3 py-2 text-xs font-semibold text-red-200 transition hover:bg-red-400/15"
                    >
                      Hapus
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}

        </div>

      </div>
    </main>
  )
}
