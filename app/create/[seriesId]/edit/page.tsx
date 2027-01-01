
'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import {
  ArrowLeft,
  Save,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Pencil,
} from 'lucide-react'

type GenreOption = { id: string; name: string; slug: string }

type SeriesForm = {
  title: string
  alternativeTitle: string
  description: string
  author: string
  artist: string
  type: string
  status: string
  is18Plus?: boolean
  label?: string
}

const initialForm: SeriesForm = {
  title: '',
  alternativeTitle: '',
  description: '',
  author: '',
  artist: '',
  type: 'MANHWA',
  status: 'ONGOING',
  is18Plus: false,
  label: 'NORMAL',
}

const allowedRoles = ['CREATOR', 'ADMIN', 'FOUNDER']

export default function EditSeriesPage() {
  const params = useParams()
  const seriesId = String(params.seriesId ?? '')
  const { data: session, status: sessionStatus } = useSession()

  const roles = useMemo(
    () =>
      Array.from(
        new Set([
          session?.user?.role,
          ...(session?.user?.roles ?? []),
        ].filter(Boolean))
      ) as string[],
    [session?.user?.role, session?.user?.roles]
  )

  const canManage = roles.some((role) => allowedRoles.includes(role))

  const [form, setForm] = useState<SeriesForm>(initialForm)
  const [genres, setGenres] = useState<GenreOption[]>([])
  const [selectedGenres, setSelectedGenres] = useState<string[]>([])
  const [genreSearch, setGenreSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    if (sessionStatus !== 'authenticated' || !canManage || !seriesId) {
      if (sessionStatus !== 'loading') setLoading(false)
      return
    }

    let active = true

    async function loadSeries() {
      setLoading(true)
      setError('')

      try {
        const response = await fetch(
          `/api/creator/series/${encodeURIComponent(seriesId)}`,
          { cache: 'no-store' }
        )
        const result = await response.json()
        const genresResponse = await fetch('/api/creator/genres', { cache: 'no-store' })
        const genresResult = await genresResponse.json()

        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Gagal memuat series.')
        }

        if (active) {
          if (genresResponse.ok && genresResult.success) setGenres(genresResult.data ?? [])
          setSelectedGenres((result.data.genres ?? []).map((genre: GenreOption) => genre.id))
          setForm({
            title: result.data.title ?? '',
            alternativeTitle: result.data.alternativeTitle ?? '',
            description: result.data.description ?? '',
            author: result.data.author ?? '',
            artist: result.data.artist ?? '',
            type: result.data.type ?? 'MANHWA',
            status: result.data.status ?? 'ONGOING',
            is18Plus: Boolean(result.data.is18Plus),
            label: result.data.label ?? 'NORMAL',
          })
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Gagal memuat series.'
          )
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    loadSeries()

    return () => {
      active = false
    }
  }, [sessionStatus, canManage, seriesId])

  function updateField(field: keyof SeriesForm, value: string) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }))
  }

  async function saveChanges(event: FormEvent<HTMLFormElement>) {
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
            genres: selectedGenres,
          }),
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal menyimpan perubahan.')
      }

      setSuccess('Informasi series berhasil diperbarui.')
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyimpan perubahan.'
      )
    } finally {
      setSaving(false)
    }
  }

  if (sessionStatus === 'loading' || loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#1B2A3D] text-white">
        <Loader2 size={28} className="animate-spin text-[#B8CDE2]" />
      </main>
    )
  }

  if (sessionStatus === 'unauthenticated' || !canManage) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#1B2A3D] px-4 text-white">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#1B2A3D] p-7 text-center">
          <AlertCircle size={30} className="mx-auto mb-3 text-[#B8CDE2]" />
          <h1 className="font-['Cambria'] text-xl font-bold">Akses tidak tersedia</h1>
          <p className="mt-2 text-sm text-white/50">
            Masuk dengan akun Creator, Admin, atau Founder untuk mengedit series.
          </p>
          <Link
            href="/login"
            className="mt-5 inline-flex rounded-xl bg-[#B8CDE2] px-4 py-3 text-sm font-semibold text-[#1B2A3D]"
          >
            Masuk
          </Link>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#1B2A3D] px-3 pb-24 pt-4 text-white md:pb-10">
      <div className="mx-auto max-w-3xl">
        <Link
          href={`/create/${seriesId}`}
          className="mb-6 inline-flex items-center gap-2 text-sm text-white/55 transition hover:text-[#B8CDE2]"
        >
          <ArrowLeft size={17} />
          Kembali ke Pengelolaan Series
        </Link>

        <section className="rounded-2xl border border-white/10 bg-[#1B2A3D]/85 p-4 shadow-md shadow-black/10 sm:p-5">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#B8CDE2]/15 bg-[#B8CDE2]/10 text-[#B8CDE2]">
              <Pencil size={22} />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#B8CDE2]/60">
                ELLARIA CREATOR STUDIO
              </p>
              <h1 className="mt-1 font-['Cambria'] text-xl font-bold">Edit Informasi Series</h1>
              {form.is18Plus && <span className="mt-2 inline-flex rounded-md border border-rose-300/30 bg-rose-400/15 px-2.5 py-1 text-[10px] font-extrabold tracking-wide text-rose-100">18+ · Konten dewasa dibatasi</span>}
            </div>
          </div>

          {error && (
            <div className="mb-5 flex items-start gap-3 rounded-xl border border-red-300/20 bg-red-400/10 p-3 text-xs text-red-100">
              <AlertCircle size={18} className="mt-0.5 shrink-0" />
              {error}
            </div>
          )}

          {success && (
            <div className="mb-5 flex items-start gap-3 rounded-xl border border-emerald-300/20 bg-emerald-400/10 p-3 text-xs text-emerald-100">
              <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
              {success}
            </div>
          )}

          <form onSubmit={saveChanges} className="space-y-4">
            <label className="block text-sm text-white/65">
              Judul Series *
              <input
                required
                maxLength={160}
                value={form.title}
                onChange={(event) => updateField('title', event.target.value)}
                className="mt-2 w-full rounded-xl border border-white/10 bg-[#1B2A3D] px-3 py-2.5 text-white outline-none transition focus:border-[#B8CDE2]/50"
              />
            </label>

            <label className="block text-sm text-white/65">
              Judul Alternatif
              <input
                maxLength={200}
                value={form.alternativeTitle}
                onChange={(event) =>
                  updateField('alternativeTitle', event.target.value)
                }
                className="mt-2 w-full rounded-xl border border-white/10 bg-[#1B2A3D] px-3 py-2.5 text-white outline-none focus:border-[#B8CDE2]/50"
              />
            </label>

            <label className="block text-sm text-white/65">
              Deskripsi
              <textarea
                rows={5}
                maxLength={10000}
                value={form.description}
                onChange={(event) =>
                  updateField('description', event.target.value)
                }
                className="mt-2 w-full resize-y rounded-xl border border-white/10 bg-[#1B2A3D] px-3 py-2.5 text-white outline-none focus:border-[#B8CDE2]/50"
              />
              <span className="mt-1 block text-right text-[11px] text-white/30">
                {form.description.length}/10000
              </span>
            </label>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block text-sm text-white/65">
                Penulis
                <input
                  maxLength={120}
                  value={form.author}
                  onChange={(event) => updateField('author', event.target.value)}
                  className="mt-2 w-full rounded-xl border border-white/10 bg-[#1B2A3D] px-3 py-2.5 text-white outline-none focus:border-[#B8CDE2]/50"
                />
              </label>

              <label className="block text-sm text-white/65">
                Artist
                <input
                  maxLength={120}
                  value={form.artist}
                  onChange={(event) => updateField('artist', event.target.value)}
                  className="mt-2 w-full rounded-xl border border-white/10 bg-[#1B2A3D] px-3 py-2.5 text-white outline-none focus:border-[#B8CDE2]/50"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block text-sm text-white/65">
                Jenis Series
                <select
                  value={form.type}
                  onChange={(event) => updateField('type', event.target.value)}
                  className="mt-2 w-full rounded-xl border border-white/10 bg-[#1B2A3D] px-3 py-2.5 text-white outline-none focus:border-[#B8CDE2]/50"
                >
                  <option value="MANHWA">Manhwa</option>
                  <option value="MANGA">Manga</option>
                  <option value="MANHUA">Manhua</option>
                  <option value="NOVEL">Novel</option>
                  <option value="ONE_SHOT">One Shot</option>
                </select>
              </label>

              <label className="block text-sm text-white/65">
                Status Cerita
                <select
                  value={form.status}
                  onChange={(event) => updateField('status', event.target.value)}
                  className="mt-2 w-full rounded-xl border border-white/10 bg-[#1B2A3D] px-3 py-2.5 text-white outline-none focus:border-[#B8CDE2]/50"
                >
                  <option value="ONGOING">Ongoing</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="HIATUS">Hiatus</option>
                </select>
              </label>
            </div>

            <div className="rounded-xl border border-[#B8CDE2]/10 bg-[#B8CDE2]/[0.05] p-4 text-xs leading-5 text-white/45">
              Perubahan ini memperbarui informasi series. Slug/alamat series dan status publikasi tidak diubah dari formulir ini.
            </div>

            <div>
              <label className="block text-sm text-white/65">Genre Series</label>
              <input value={genreSearch} onChange={event => setGenreSearch(event.target.value)} placeholder="Cari genre..." className="mt-2 w-full rounded-xl border border-white/10 bg-[#1B2A3D] px-4 py-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-[#B8CDE2]/50" />
              <div className="mt-2 max-h-40 overflow-y-auto rounded-xl border border-white/10 bg-[#1B2A3D] p-2">
                <div className="flex flex-wrap gap-2">
                  {genres.filter(genre => genre.name.toLowerCase().includes(genreSearch.trim().toLowerCase())).map(genre => {
                    const selected = selectedGenres.includes(genre.id)
                    return <button key={genre.id} type="button" onClick={() => setSelectedGenres(current => selected ? current.filter(id => id !== genre.id) : [...current, genre.id])} className={`rounded-lg border px-3 py-2 text-xs transition ${selected ? 'border-[#B8CDE2]/40 bg-[#B8CDE2]/15 text-[#DCE7F2]' : 'border-white/10 bg-white/[0.03] text-white/60'}`}>{genre.name}</button>
                  })}
                  {genres.length === 0 && <p className="px-2 py-3 text-xs text-white/40">Genre belum tersedia.</p>}
                  {genres.length > 0 && !genres.some(genre => genre.name.toLowerCase().includes(genreSearch.trim().toLowerCase())) && <p className="px-2 py-3 text-xs text-white/40">Genre tidak ditemukan.</p>}
                </div>
              </div>
              <p className="mt-2 text-xs text-white/40">{selectedGenres.length} genre dipilih.</p>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#B8CDE2] px-5 py-3.5 text-sm font-bold text-[#1B2A3D] transition hover:bg-[#DCE7F2] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? (
                <Loader2 size={17} className="animate-spin" />
              ) : (
                <Save size={17} />
              )}
              {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </form>
        </section>
      </div>
    </main>
  )
}
    
