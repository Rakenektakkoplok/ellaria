
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import {
  ArrowLeft,
  BookOpen,
  Plus,
  Loader2,
  AlertCircle,
  CheckCircle2,
  FileText,
  Globe,
  Lock,
  X,
  Pencil,
  Settings2,
  Trash2,
} from 'lucide-react'
import CreatorRevenueSchemePanel from '../CreatorRevenueSchemePanel'

type Series = {
  id: string
  title: string
  slug: string
  description?: string | null
  cover?: string | null
  author?: string | null
  artist?: string | null
  type: string
  status: string
  published: boolean
  createdAt: string
  _count?: {
    chapters: number
    bookmarks: number
  }
}

type Chapter = {
  id: string
  chapterNumber: number
  title?: string | null
  contentType: string
  wordCount: number
  coinPrice: number
  isPremium: boolean
  isLocked: boolean
  waitEnabled: boolean
  waitSeconds: number
  isPublished: boolean
  createdAt: string
}

const creatorRoles = ['CREATOR', 'ADMIN', 'FOUNDER']

export default function SeriesManagementPage() {
  const params = useParams()
  const seriesId = String(params.seriesId ?? '')
  const { data: session, status } = useSession()

  const roles = useMemo(
    () =>
      Array.from(
        new Set(
          [
            session?.user?.role,
            ...(session?.user?.roles ?? []),
          ].filter(Boolean)
        )
      ) as string[],
    [session?.user?.role, session?.user?.roles]
  )

  const canCreate = roles.some((role) => creatorRoles.includes(role))

  const [series, setSeries] = useState<Series | null>(null)
  const [chapters, setChapters] = useState<Chapter[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [publishingChapterId, setPublishingChapterId] = useState<string | null>(null)
  const [deletingChapterId, setDeletingChapterId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [form, setForm] = useState({
    chapterNumber: '',
    title: '',
    contentType: 'IMAGE',
    coinPrice: '1',
    isPremium: false,
    isLocked: false,
    waitEnabled: false,
    waitSeconds: '6',
  })

  const loadData = useCallback(async () => {
    if (!seriesId) return

    setLoading(true)
    setError('')

    try {
      const [seriesResponse, chapterResponse] = await Promise.all([
        fetch('/api/creator/series', { cache: 'no-store' }),
        fetch(
          `/api/creator/chapters?seriesId=${encodeURIComponent(seriesId)}`,
          { cache: 'no-store' }
        ),
      ])

      const seriesResult = await seriesResponse.json()
      const chapterResult = await chapterResponse.json()

      if (!seriesResponse.ok || !seriesResult.success) {
        throw new Error(seriesResult.message || 'Gagal memuat data series.')
      }

      if (!chapterResponse.ok || !chapterResult.success) {
        throw new Error(chapterResult.message || 'Gagal memuat daftar chapter.')
      }

      const selected = (seriesResult.data ?? []).find(
        (item: Series) => item.id === seriesId
      )

      if (!selected) {
        throw new Error('Series tidak ditemukan atau kamu tidak memiliki akses.')
      }

      setSeries(selected)
      setChapters(chapterResult.data ?? [])
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat memuat halaman.'
      )
    } finally {
      setLoading(false)
    }
  }, [seriesId])

  useEffect(() => {
    if (status === 'authenticated' && canCreate) {
      loadData()
    } else if (
      status === 'unauthenticated' ||
      (status === 'authenticated' && !canCreate)
    ) {
      setLoading(false)
    }
  }, [status, canCreate, loadData])

  async function createChapter(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSuccess('')

    const chapterNumber = Number(form.chapterNumber)
    const coinPrice = Number(form.coinPrice)
    const waitSeconds = Number(form.waitSeconds)

    if (!Number.isFinite(chapterNumber) || chapterNumber < 0) {
      setError('Nomor chapter tidak valid.')
      return
    }

    if (!Number.isInteger(coinPrice) || coinPrice < 0) {
      setError('Harga chapter harus berupa bilangan bulat dan tidak boleh negatif.')
      return
    }

    if (!Number.isInteger(waitSeconds) || waitSeconds < 0 || waitSeconds > 31536000) {
      setError('Durasi tunggu harus berupa bilangan bulat antara 0 dan 31.536.000 detik.')
      return
    }

    if (form.waitEnabled && (!form.isPremium && !form.isLocked || coinPrice <= 0 || waitSeconds <= 0)) {
      setError('Sistem tunggu memerlukan chapter Premium atau terkunci, harga lebih dari 0 Coin, dan durasi lebih dari 0 detik.')
      return
    }

    if (chapters.some((item) => item.chapterNumber === chapterNumber)) {
      setError('Nomor chapter tersebut sudah digunakan.')
      return
    }

    setSaving(true)

    try {
      const response = await fetch('/api/creator/chapters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seriesId,
          chapterNumber,
          title: form.title.trim() || undefined,
          contentType: form.contentType,
          coinPrice,
          isPremium: form.isPremium,
          isLocked: form.isLocked,
          waitEnabled: form.waitEnabled,
          waitSeconds,
        }),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal membuat chapter.')
      }

      setShowForm(false)
      setForm({
        chapterNumber: '',
        title: '',
        contentType: 'IMAGE',
        coinPrice: '1',
        isPremium: false,
        isLocked: false,
        waitEnabled: false,
        waitSeconds: '6',
      })
      setSuccess('Chapter berhasil dibuat sebagai draft.')
      await loadData()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat chapter.')
    } finally {
      setSaving(false)
    }
  }

  async function toggleChapterPublish(chapter: Chapter) {
    setPublishingChapterId(chapter.id)
    setError('')
    setSuccess('')

    try {
      const response = await fetch('/api/creator/publish', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chapterId: chapter.id,
          published: !chapter.isPublished,
        }),
      })

      const result = await response.json()
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal mengubah publikasi chapter.')
      }

      setSuccess(
        chapter.isPublished
          ? 'Chapter berhasil dijadikan draft.'
          : 'Chapter berhasil diterbitkan.'
      )
      await loadData()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah publikasi chapter.')
    } finally {
      setPublishingChapterId(null)
    }
  }

  async function deleteChapter(chapter: Chapter) {
    const confirmed = window.confirm(`Hapus Chapter ${chapter.chapterNumber}${chapter.title ? ` — ${chapter.title}` : ''}? Tindakan ini tidak dapat dibatalkan. Chapter dengan riwayat pendapatan atau pembelian Premium harus dijadikan Draft.`)
    if (!confirmed || deletingChapterId) return
    setDeletingChapterId(chapter.id)
    setError('')
    setSuccess('')
    try {
      const response = await fetch(`/api/creator/chapters/${encodeURIComponent(chapter.id)}`, { method: 'DELETE' })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Chapter gagal dihapus.')
      setChapters((items) => items.filter((item) => item.id !== chapter.id))
      setSuccess(result.warning ? `${result.message} ${result.warning}` : result.message)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus chapter.')
    } finally {
      setDeletingChapterId(null)
    }
  }

  async function toggleSeriesPublish() {
    if (!series) return

    setPublishing(true)
    setError('')
    setSuccess('')

    try {
      const response = await fetch('/api/creator/publish', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seriesId: series.id,
          published: !series.published,
        }),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal mengubah status publikasi.')
      }

      setSuccess(
        series.published
          ? 'Series berhasil dijadikan draft.'
          : 'Series berhasil dipublikasikan.'
      )
      await loadData()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah publikasi.')
    } finally {
      setPublishing(false)
    }
  }

  if (status === 'loading' || loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#302331] text-white">
        <Loader2 className="animate-spin text-[#e7a9c6]" size={28} />
      </main>
    )
  }

  if (status === 'unauthenticated') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#302331] px-4 text-white">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#302331] p-7 text-center">
          <BookOpen className="mx-auto mb-4 text-[#e7a9c6]" size={34} />
          <h1 className="text-xl font-bold">Create Studio</h1>
          <p className="mt-2 text-sm text-white/55">
            Masuk ke akun Ellaria untuk melanjutkan.
          </p>
          <Link href="/login" className="mt-6 block rounded-xl bg-[#e7a9c6] px-4 py-3 font-semibold text-[#382c39]">
            Masuk
          </Link>
        </div>
      </main>
    )
  }

  if (!canCreate) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#302331] px-4 text-white">
        <div className="rounded-2xl border border-white/10 bg-[#302331] p-7 text-center">
          <h1 className="text-xl font-bold">Akses Ditolak</h1>
          <p className="mt-2 text-sm text-white/55">
            Halaman ini hanya tersedia untuk Creator, Admin, atau Founder.
          </p>
          <Link href="/create" className="mt-5 inline-block rounded-xl bg-[#e7a9c6] px-4 py-3 font-semibold text-[#382c39]">
            Kembali
          </Link>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#382c39] px-3 pb-24 pt-4 text-white md:pb-10">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/create"
          className="mb-6 inline-flex items-center gap-2 text-sm text-white/60 transition hover:text-[#e7a9c6]"
        >
          <ArrowLeft size={17} />
          Kembali ke Create Studio
        </Link>

        {error && (
          <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-300/20 bg-red-400/10 p-4 text-sm text-red-100">
            <AlertCircle size={18} className="mt-0.5 shrink-0" />
            {error}
          </div>
        )}

        {success && (
          <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-300/20 bg-emerald-400/10 p-4 text-sm text-emerald-100">
            <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
            {success}
          </div>
        )}

        {series && (
          <>
            <CreatorRevenueSchemePanel />

            <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#4b3947]/90">
              <div className="flex flex-col gap-4 p-4 sm:flex-row sm:p-5">
                <div className="h-36 w-full shrink-0 overflow-hidden rounded-xl bg-[#493747] sm:h-44 sm:w-32">
                  {series.cover ? (
                    <img src={series.cover} alt={series.title} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-white/25">
                      <BookOpen size={42} />
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-[#e7a9c6]/20 bg-[#e7a9c6]/10 px-3 py-1 text-xs font-medium text-[#e7a9c6]">
                      {series.type}
                    </span>
                    <span className={`rounded-full px-3 py-1 text-xs font-medium ${
                      series.published
                        ? 'bg-emerald-300/10 text-emerald-200'
                        : 'bg-amber-300/10 text-amber-200'
                    }`}>
                      {series.published ? 'Published' : 'Draft'}
                    </span>
                  </div>

                  <h1 className="mt-4 break-words text-2xl font-bold tracking-tight [font-family:Cambria,serif] sm:text-3xl">
                    {series.title}
                  </h1>

                  {series.description && (
                    <p className="mt-3 line-clamp-3 text-sm leading-6 text-white/55">
                      {series.description}
                    </p>
                  )}

                  <div className="mt-5 flex flex-wrap gap-4 text-xs text-white/45">
                    <span>{series.status}</span>
                    {series.author && <span>Author: {series.author}</span>}
                    {series.artist && <span>Artist: {series.artist}</span>}
                  </div>

                  <div className="mt-6 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={toggleSeriesPublish}
                      disabled={publishing}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#e7a9c6] px-4 py-3 text-sm font-semibold text-[#382c39] transition hover:bg-[#f3dce8] disabled:opacity-50"
                    >
                      {publishing ? (
                        <Loader2 size={16} className="animate-spin" />
                      ) : series.published ? (
                        <Lock size={16} />
                      ) : (
                        <Globe size={16} />
                      )}
                      {series.published ? 'Jadikan Draft' : 'Publikasikan Series'}
                    </button>

                    <Link
                      href={`/create/${seriesId}/settings`}
                      className="inline-flex items-center gap-2 rounded-xl border border-[#e7a9c6]/20 bg-[#e7a9c6]/[0.07] px-4 py-3 text-sm font-semibold text-[#e7a9c6] transition hover:bg-[#e7a9c6]/15"
                    >
                      <Settings2 size={17} />
                      Pengaturan Series
                    </Link>

                    <button
                      type="button"
                      onClick={() => {
                        setError('')
                        setSuccess('')
                        setShowForm(true)
                      }}
                      className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-medium transition hover:bg-white/10"
                    >
                      <Plus size={17} />
                      Tambah Chapter
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 border-t border-white/10 sm:grid-cols-3">
                <div className="p-4 text-center">
                  <p className="text-xl font-bold">{chapters.length}</p>
                  <p className="mt-1 text-xs text-white/45">Total Chapter</p>
                </div>
                <div className="border-l border-white/10 p-4 text-center">
                  <p className="text-xl font-bold">
                    {chapters.filter((item) => item.isPublished).length}
                  </p>
                  <p className="mt-1 text-xs text-white/45">Chapter Terbit</p>
                </div>
                <div className="col-span-2 border-t border-white/10 p-4 text-center sm:col-span-1 sm:border-l sm:border-t-0">
                  <p className="text-xl font-bold">{series._count?.bookmarks ?? 0}</p>
                  <p className="mt-1 text-xs text-white/45">Bookmark</p>
                </div>
              </div>
            </section>

            <section className="mt-6 rounded-2xl border border-white/10 bg-[#4b3947]/55 p-3 sm:p-4">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-cambria text-xl font-bold">Daftar Chapter</h2>
                  <p className="mt-1 text-sm text-white/45">
                    Kelola chapter dari series ini.
                  </p>
                </div>
                <span className="text-xs text-white/40">{chapters.length} chapter</span>
              </div>

              {chapters.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.03] px-5 py-12 text-center">
                  <FileText className="mx-auto mb-3 text-white/30" size={32} />
                  <h3 className="font-semibold">Belum ada chapter</h3>
                  <p className="mt-2 text-sm text-white/45">
                    Mulai dengan menambahkan chapter pertama.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowForm(true)}
                    className="mt-5 rounded-xl bg-[#e7a9c6] px-4 py-3 text-sm font-semibold text-[#382c39]"
                  >
                    Tambah Chapter
                  </button>
                </div>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {chapters.map((chapter) => (
                    <article
                      key={chapter.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#4b3947]/85 p-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#e7a9c6]/10 text-[#e7a9c6]">
                          <FileText size={20} />
                        </div>
                        <div className="min-w-0">
                          <h3 className="truncate font-semibold">
                            Chapter {chapter.chapterNumber}
                            {chapter.title ? ` — ${chapter.title}` : ''}
                          </h3>
                          <p className="mt-1 text-xs text-white/45">
                            {chapter.contentType === 'IMAGE' ? 'Image Comic' : 'Novel'}
                            {' · '}
                            {chapter.isPremium ? `${chapter.coinPrice} Coins` : 'Gratis'}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full px-3 py-1 text-xs ${
                          chapter.isPublished
                            ? 'bg-emerald-300/10 text-emerald-200'
                            : 'bg-amber-300/10 text-amber-200'
                        }`}>
                          {chapter.isPublished ? 'Published' : 'Draft'}
                        </span>
                        <span className="text-xs text-white/35">
                          {chapter.isLocked ? 'Locked' : 'Open'}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleChapterPublish(chapter)}
                          disabled={publishingChapterId === chapter.id}
                          className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                            chapter.isPublished
                              ? 'border-amber-200/20 bg-amber-200/[0.07] text-amber-100 hover:bg-amber-200/15'
                              : 'border-emerald-200/20 bg-emerald-200/[0.07] text-emerald-100 hover:bg-emerald-200/15'
                          }`}
                        >
                          {publishingChapterId === chapter.id
                            ? <Loader2 size={14} className="animate-spin" />
                            : chapter.isPublished ? 'Jadikan Draft' : 'Terbitkan'}
                        </button>
                        <Link
                          href={`/create/${seriesId}/chapters/${chapter.id}`}
                          className="inline-flex items-center gap-2 rounded-xl border border-[#e7a9c6]/20 bg-[#e7a9c6]/10 px-3 py-2 text-xs font-semibold text-[#e7a9c6] transition hover:bg-[#e7a9c6]/20"
                        >
                          <Pencil size={14} />
                          Edit Chapter
                        </Link>

                        <button
                          type="button"
                          onClick={() => void deleteChapter(chapter)}
                          disabled={Boolean(deletingChapterId)}
                          className="inline-flex items-center gap-2 rounded-xl border border-red-300/15 bg-red-300/[0.05] px-3 py-2 text-xs font-semibold text-red-200 transition hover:bg-red-300/10 disabled:opacity-50"
                        >
                          {deletingChapterId === chapter.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                          Hapus
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {showForm && (
          <div className="fixed inset-0 z-[130] flex items-end justify-center bg-black/70 p-0 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm sm:items-center sm:p-4 sm:pb-4">
            <div className="max-h-[calc(90dvh-env(safe-area-inset-bottom))] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-white/10 bg-[#302331] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:max-h-[90dvh] sm:rounded-3xl sm:p-7">
              <div className="mb-6 flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-bold">Chapter Baru</h2>
                  <p className="mt-1 text-sm text-white/45">Buat chapter sebagai draft.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="rounded-xl p-2 text-white/55 hover:bg-white/10"
                  aria-label="Tutup"
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={createChapter} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-sm text-white/65">
                    Nomor Chapter
                    <input
                      required
                      type="number"
                      min="0"
                      step="0.1"
                      value={form.chapterNumber}
                      onChange={(e) => setForm({ ...form, chapterNumber: e.target.value })}
                      placeholder="1"
                      className="mt-2 w-full rounded-xl border border-white/10 bg-[#302331] px-3 py-3 text-white outline-none focus:border-[#e7a9c6]/50"
                    />
                  </label>
                  <label className="text-sm text-white/65">
                    Tipe Konten
                    <select
                      value={form.contentType}
                      onChange={(e) => setForm({ ...form, contentType: e.target.value })}
                      className="mt-2 w-full rounded-xl border border-white/10 bg-[#302331] px-3 py-3 text-white outline-none focus:border-[#e7a9c6]/50"
                    >
                      <option value="IMAGE">Image Comic</option>
                      <option value="NOVEL">Novel</option>
                    </select>
                  </label>
                </div>

                <label className="block text-sm text-white/65">
                  Judul Chapter
                  <input
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="Opsional"
                    className="mt-2 w-full rounded-xl border border-white/10 bg-[#302331] px-3 py-3 text-white outline-none focus:border-[#e7a9c6]/50"
                  />
                </label>

                <label className="block text-sm text-white/65">
                  Harga Coins
                  <input
                    type="number"
                    min="0"
                    value={form.coinPrice}
                    onChange={(e) => setForm({ ...form, coinPrice: e.target.value })}
                    className="mt-2 w-full rounded-xl border border-white/10 bg-[#302331] px-3 py-3 text-white outline-none focus:border-[#e7a9c6]/50"
                  />
                </label>

                <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <label className="flex items-center justify-between gap-3 text-sm">
                    <span>
                      <span className="block font-medium text-white">Premium</span>
                      <span className="text-xs text-white/40">Chapter berbayar.</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={form.isPremium}
                      onChange={(e) => setForm((current) => ({
                        ...current,
                        isPremium: e.target.checked,
                        waitEnabled: e.target.checked || current.isLocked ? current.waitEnabled : false,
                      }))}
                      className="h-4 w-4 accent-[#e7a9c6]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 text-sm">
                    <span>
                      <span className="block font-medium text-white">Kunci Chapter</span>
                      <span className="text-xs text-white/40">Batasi akses pembaca.</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={form.isLocked}
                      onChange={(e) => setForm((current) => ({
                        ...current,
                        isLocked: e.target.checked,
                        waitEnabled: current.isPremium || e.target.checked ? current.waitEnabled : false,
                      }))}
                      className="h-4 w-4 accent-[#e7a9c6]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 text-sm">
                    <span>
                      <span className="block font-medium text-white">Sistem Tunggu</span>
                      <span className="text-xs text-white/40">Buka chapter setelah waktu tertentu.</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={form.waitEnabled}
                      disabled={(!form.isPremium && !form.isLocked) || Number(form.coinPrice) <= 0}
                      onChange={(e) => setForm({ ...form, waitEnabled: e.target.checked })}
                      className="h-4 w-4 accent-[#e7a9c6] disabled:cursor-not-allowed disabled:opacity-40"
                    />
                  </label>

                  {(!form.isPremium && !form.isLocked) || Number(form.coinPrice) <= 0 ? (
                    <p className="text-xs leading-5 text-white/40">
                      Aktifkan Premium atau Kunci Chapter dan tentukan harga lebih dari 0 Coin untuk memakai sistem tunggu.
                    </p>
                  ) : null}

                  {form.waitEnabled && (
                    <label className="block text-sm text-white/65">
                      Durasi Tunggu (detik)
                      <input
                        type="number"
                        min="0"
                        value={form.waitSeconds}
                        onChange={(e) => setForm({ ...form, waitSeconds: e.target.value })}
                        className="mt-2 w-full rounded-xl border border-white/10 bg-[#302331] px-3 py-3 text-white outline-none"
                      />
                    </label>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#e7a9c6] px-4 py-3 font-semibold text-[#382c39] transition hover:bg-[#f3dce8] disabled:opacity-50"
                >
                  {saving && <Loader2 size={17} className="animate-spin" />}
                  {saving ? 'Menyimpan...' : 'Buat Chapter'}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
    
