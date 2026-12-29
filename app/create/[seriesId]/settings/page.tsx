
'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft,
  Save,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Settings2,
  ImagePlus,
  X,
} from 'lucide-react'

type Genre = {
  id: string
  name: string
  slug: string
}

type SeriesForm = {
  title: string
  alternativeTitle: string
  description: string
  author: string
  artist: string
  type: string
  status: string
  cover: string
  genres: string[]
}

const initialForm: SeriesForm = {
  title: '',
  alternativeTitle: '',
  description: '',
  author: '',
  artist: '',
  type: 'MANGA',
  status: 'ONGOING',
  cover: '',
  genres: [],
}

const fieldClass =
  'mt-2 w-full rounded-xl border border-white/10 bg-[#382c39] px-4 py-3 text-sm text-white outline-none transition placeholder:text-white/25 focus:border-[#d9a0bd]/50'

export default function SeriesSettingsPage() {
  const params = useParams()
  const seriesId = String(params.seriesId ?? '')

  const [form, setForm] = useState<SeriesForm>(initialForm)
  const [genres, setGenres] = useState<Genre[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true

    async function loadData() {
      try {
        const [seriesResponse, genreResponse] = await Promise.all([
          fetch(`/api/creator/series/${encodeURIComponent(seriesId)}`, {
            cache: 'no-store',
          }),
          fetch('/api/creator/genres', { cache: 'no-store' }),
        ])

        const seriesResult = await seriesResponse.json()
        const genreResult = await genreResponse.json()

        if (!seriesResponse.ok || !seriesResult.success) {
          throw new Error(seriesResult.message || 'Gagal memuat series.')
        }

        if (!genreResponse.ok || !genreResult.success) {
          throw new Error(genreResult.message || 'Gagal memuat genre.')
        }

        if (!active) return

        const item = seriesResult.data

        setForm({
          title: item.title ?? '',
          alternativeTitle: item.alternativeTitle ?? '',
          description: item.description ?? '',
          author: item.author ?? '',
          artist: item.artist ?? '',
          type: item.type ?? 'MANGA',
          status: item.status ?? 'ONGOING',
          cover: item.cover ?? '',
          genres: (item.genres ?? []).map((genre: Genre) => genre.id),
        })

        setGenres(genreResult.data ?? [])
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Gagal memuat pengaturan.'
          )
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    if (seriesId) void loadData()
    else setLoading(false)

    return () => {
      active = false
    }
  }, [seriesId])

  function update<K extends keyof SeriesForm>(
    key: K,
    value: SeriesForm[K]
  ) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function toggleGenre(id: string) {
    setForm((current) => ({
      ...current,
      genres: current.genres.includes(id)
        ? current.genres.filter((item) => item !== id)
        : [...current.genres, id],
    }))
  }

  async function uploadCover(file?: File) {
    if (!file) return

    setError('')
    setSuccess('')

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

    if (!allowedTypes.includes(file.type)) {
      setError('Cover harus berformat JPG, PNG, WEBP, atau GIF.')
      return
    }

    if (file.size > 5 * 1024 * 1024) {
      setError('Ukuran cover maksimal 5 MB.')
      return
    }

    setUploading(true)

    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
          const result = String(reader.result || '')
          resolve(result)
        }
        reader.onerror = () => reject(new Error('Gagal membaca file.'))
        reader.readAsDataURL(file)
      })

      const response = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          file: base64,
          fileName: file.name,
          mimeType: file.type,
          folder: 'covers',
        }),
      })

      const result = await response.json()

      if (!response.ok || !result.success || !result.data?.url) {
        throw new Error(result.message || 'Upload cover gagal.')
      }

      update('cover', result.data.url)
      setSuccess('Cover berhasil diunggah. Tekan Simpan untuk menerapkan.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload cover gagal.')
    } finally {
      setUploading(false)
    }
  }

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSuccess('')

    if (!form.title.trim()) {
      setError('Judul series wajib diisi.')
      return
    }

    setSaving(true)

    try {
      const response = await fetch(
        `/api/creator/series/${encodeURIComponent(seriesId)}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: form.title.trim(),
            alternativeTitle: form.alternativeTitle.trim() || null,
            description: form.description.trim() || null,
            author: form.author.trim() || null,
            artist: form.artist.trim() || null,
            type: form.type,
            status: form.status,
            cover: form.cover || null,
            genres: form.genres,
          }),
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal menyimpan pengaturan.')
      }

      setSuccess('Pengaturan series berhasil disimpan.')
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.'
      )
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#382c39] text-white">
        <Loader2 size={28} className="animate-spin text-[#d9a0bd]" />
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#382c39] px-3 pb-24 pt-4 text-white md:pb-10">
      <div className="mx-auto max-w-3xl">
        <Link
          href={`/create/${seriesId}`}
          className="mb-6 inline-flex items-center gap-2 text-sm text-white/55 transition hover:text-[#d9a0bd]"
        >
          <ArrowLeft size={17} />
          Kembali ke Series
        </Link>

        <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#382c39]/85 shadow-md shadow-black/10">
          <div className="border-b border-white/10 bg-gradient-to-br from-[#d9a0bd]/[0.10] to-transparent p-4 sm:p-5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#d9a0bd]/20 bg-[#d9a0bd]/10 text-[#d9a0bd]">
              <Settings2 size={23} />
            </div>
            <p className="mt-5 text-xs font-semibold tracking-[0.18em] text-[#d9a0bd]/60">
              ELLARIA CREATOR STUDIO
            </p>
            <h1 className="mt-2 text-xl font-bold sm:text-2xl">
              Pengaturan Series
            </h1>
            <p className="mt-2 text-sm leading-6 text-white/45">
              Kelola informasi, cover, dan genre karya kamu.
            </p>
          </div>

          <div className="p-4 sm:p-5">
            {error && (
              <div className="mb-5 flex items-start gap-3 rounded-xl border border-red-300/20 bg-red-400/10 p-4 text-sm text-red-100">
                <AlertCircle size={18} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {success && (
              <div className="mb-5 flex items-start gap-3 rounded-xl border border-emerald-300/20 bg-emerald-400/10 p-4 text-sm text-emerald-100">
                <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
                <span>{success}</span>
              </div>
            )}

            <form onSubmit={saveSettings} className="space-y-4">
              <div>
                <label className="text-sm font-medium text-white/75">
                  Cover Series
                </label>

                <div className="mt-3 flex flex-col gap-4 sm:flex-row">
                  <div className="flex h-44 w-32 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-white/5">
                    {form.cover ? (
                      <img
                        src={form.cover}
                        alt="Cover series"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <ImagePlus size={32} className="text-white/25" />
                    )}
                  </div>

                  <div className="flex flex-col items-start justify-center gap-3">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#d9a0bd]/20 bg-[#d9a0bd]/10 px-4 py-3 text-sm font-semibold text-[#f3dce8] transition hover:bg-[#d9a0bd]/15">
                      {uploading ? (
                        <Loader2 size={17} className="animate-spin" />
                      ) : (
                        <ImagePlus size={17} />
                      )}
                      {uploading ? 'Mengunggah...' : 'Pilih Cover'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="hidden"
                        disabled={uploading}
                        onChange={(event) => {
                          void uploadCover(event.target.files?.[0])
                          event.target.value = ''
                        }}
                      />
                    </label>

                    {form.cover && (
                      <button
                        type="button"
                        onClick={() => update('cover', '')}
                        className="inline-flex items-center gap-2 rounded-xl border border-red-300/15 px-4 py-2.5 text-sm text-red-200/80 hover:bg-red-300/10"
                      >
                        <X size={16} />
                        Hapus cover
                      </button>
                    )}

                    <p className="max-w-xs text-xs leading-5 text-white/35">
                      JPG, PNG, WEBP, atau GIF. Maksimal 5 MB.
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <label className="text-sm font-medium text-white/75">
                  Judul Series
                </label>
                <input
                  required
                  maxLength={160}
                  value={form.title}
                  onChange={(event) => update('title', event.target.value)}
                  placeholder="Masukkan judul series"
                  className={fieldClass}
                />
              </div>

              <div>
                <label className="text-sm font-medium text-white/75">
                  Judul Alternatif
                </label>
                <input
                  maxLength={200}
                  value={form.alternativeTitle}
                  onChange={(event) =>
                    update('alternativeTitle', event.target.value)
                  }
                  placeholder="Judul lain atau judul asli"
                  className={fieldClass}
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-3">
                  <label className="text-sm font-medium text-white/75">
                    Sinopsis
                  </label>
                  <span className="text-xs text-white/30">
                    {form.description.length}/10000
                  </span>
                </div>
                <textarea
                  rows={6}
                  maxLength={10000}
                  value={form.description}
                  onChange={(event) => update('description', event.target.value)}
                  placeholder="Ceritakan isi series..."
                  className={`${fieldClass} resize-y leading-6`}
                />
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label className="text-sm font-medium text-white/75">
                    Author
                  </label>
                  <input
                    maxLength={120}
                    value={form.author}
                    onChange={(event) => update('author', event.target.value)}
                    placeholder="Nama author"
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-white/75">
                    Artist
                  </label>
                  <input
                    maxLength={120}
                    value={form.artist}
                    onChange={(event) => update('artist', event.target.value)}
                    placeholder="Nama artist"
                    className={fieldClass}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-3">
                  <label className="text-sm font-medium text-white/75">
                    Genre Series
                  </label>
                  <span className="text-xs text-white/35">
                    {form.genres.length} dipilih
                  </span>
                </div>

                {genres.length ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {genres.map((genre) => {
                      const selected = form.genres.includes(genre.id)

                      return (
                        <button
                          key={genre.id}
                          type="button"
                          onClick={() => toggleGenre(genre.id)}
                          className={`rounded-full border px-4 py-2 text-sm transition ${
                            selected
                              ? 'border-[#d9a0bd]/40 bg-[#d9a0bd]/15 text-[#f3dce8]'
                              : 'border-white/10 bg-white/[0.03] text-white/55 hover:border-white/25'
                          }`}
                        >
                          {genre.name}
                        </button>
                      )
                    })}
                  </div>
                ) : (
                  <p className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-white/40">
                    Belum ada genre aktif. Tambahkan genre melalui panel pengelola.
                  </p>
                )}
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label className="text-sm font-medium text-white/75">
                    Tipe Series
                  </label>
                  <select
                    value={form.type}
                    onChange={(event) => update('type', event.target.value)}
                    className={fieldClass}
                  >
                    <option value="MANGA">Manga</option>
                    <option value="MANHWA">Manhwa</option>
                    <option value="MANHUA">Manhua</option>
                    <option value="NOVEL">Novel</option>
                    <option value="ONE_SHOT">One Shot</option>
                  </select>
                </div>

                <div>
                  <label className="text-sm font-medium text-white/75">
                    Status Cerita
                  </label>
                  <select
                    value={form.status}
                    onChange={(event) => update('status', event.target.value)}
                    className={fieldClass}
                  >
                    <option value="ONGOING">Ongoing</option>
                    <option value="COMPLETED">Completed</option>
                    <option value="HIATUS">Hiatus</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={saving || uploading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#d9a0bd] px-5 py-3.5 text-sm font-bold text-[#382c39] transition hover:bg-[#f3dce8] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 size={17} className="animate-spin" />
                ) : (
                  <Save size={17} />
                )}
                {saving ? 'Menyimpan...' : 'Simpan Pengaturan Series'}
              </button>
            </form>
          </div>
        </section>
      </div>
    </main>
  )
}
    
