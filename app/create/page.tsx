
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import CreatorRevenueSchemePanel from './CreatorRevenueSchemePanel'
import {
  BookOpen,
  Plus,
  FileText,
  Eye,
  Bookmark,
  Languages,
  Users,
  LayoutDashboard,
  Loader2,
  ArrowUpRight,
  X,
  AlertCircle,
  CheckCircle2,
  PenLine,
  Coins,
  Wallet,
  Clock3,
  RotateCcw,
  ShoppingBag,
  Trash2,
} from 'lucide-react'

type Series = {
  id: string
  type?: 'MANGA' | 'MANHWA' | 'MANHUA' | 'NOVEL' | 'ONE_SHOT'
  title: string
  slug: string
  description?: string | null
  cover?: string | null
  published: boolean
  is18Plus?: boolean
  label?: string
  createdAt: string
  _count?: {
    chapters: number
    bookmarks: number
  }
}

type GenreOption = { id: string; name: string; slug: string }

type CreatorStats = {
  seriesCount: number
  chapterCount: number
  totalViews: number
  totalBookmarks: number
  earnings: {
    totalTransactions: number
    totalSalesCoins: number
    totalCreatorCoins: number
    availableCreatorCoins: number
    pendingCreatorCoins: number
    reversedCreatorCoins: number
  }
}

const emptyStats: CreatorStats = {
  seriesCount: 0,
  chapterCount: 0,
  totalViews: 0,
  totalBookmarks: 0,
  earnings: {
    totalTransactions: 0,
    totalSalesCoins: 0,
    totalCreatorCoins: 0,
    availableCreatorCoins: 0,
    pendingCreatorCoins: 0,
    reversedCreatorCoins: 0,
  },
}

const creatorRoles = ['CREATOR', 'ADMIN', 'FOUNDER']
const translatorRoles = ['TRANSLATOR', 'ADMIN', 'FOUNDER']

function formatNumber(value: number) {
  return Number(value || 0).toLocaleString('id-ID')
}

export default function CreatePage() {
  const { data: session, status } = useSession()
  const router = useRouter()

  const [roles, setRoles] = useState<string[]>([])
  const [rolesLoading, setRolesLoading] = useState(true)

  const canCreate = roles.some((role) =>
    creatorRoles.includes(role)
  )

  const canTranslate = roles.some((role) =>
    translatorRoles.includes(role)
  )

  const isFounder = roles.some((role) =>
    ['FOUNDER', 'ADMIN'].includes(role)
  )

  const [series, setSeries] = useState<Series[]>([])
  const creatorLoadRef = useRef(0)
  const [seriesSearch, setSeriesSearch] = useState('')
  const [seriesKind, setSeriesKind] = useState<'ALL' | 'COMIC' | 'NOVEL'>('COMIC')
  const [genres, setGenres] = useState<GenreOption[]>([])
  const [genreSearch, setGenreSearch] = useState('')
  const [selectedGenres, setSelectedGenres] = useState<string[]>([])
  const [stats, setStats] = useState<CreatorStats>(emptyStats)

  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deletingSeriesId, setDeletingSeriesId] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const visibleSeries = useMemo(() => series.filter((item) => {
    const isNovel = item.type === 'NOVEL'
    const matchesKind = seriesKind === 'ALL' || (seriesKind === 'NOVEL' ? isNovel : !isNovel)
    const matchesSearch = item.title.toLowerCase().includes(seriesSearch.trim().toLowerCase())
    return matchesKind && matchesSearch
  }), [series, seriesKind, seriesSearch])

  const [form, setForm] = useState({
    title: '',
    alternativeTitle: '',
    description: '',
    author: '',
    artist: '',
    type: 'MANHWA',
    status: 'ONGOING',
  })

  const loadCreatorData = useCallback(async () => {
    const requestId = ++creatorLoadRef.current
    if (!canCreate) {
      setLoading(false)
      return
    }

    setLoading(true)

    try {
      const [seriesResponse, statsResponse, genresResponse] = await Promise.all([
        fetch('/api/creator/series', { cache: 'no-store' }),
        fetch('/api/creator/stats', { cache: 'no-store' }),
        fetch('/api/creator/genres', { cache: 'no-store' }),
      ])

      const seriesResult = await seriesResponse.json()
      const statsResult = await statsResponse.json()
      const genresResult = await genresResponse.json()
      if (requestId !== creatorLoadRef.current) return
      if (genresResponse.ok && genresResult.success) setGenres(genresResult.data ?? [])

      if (!seriesResponse.ok || !seriesResult.success) {
        throw new Error(
          seriesResult.message || 'Gagal mengambil daftar komik.'
        )
      }

      setSeries(seriesResult.data ?? [])

      if (statsResponse.ok && statsResult.success) {
        setStats({
          ...emptyStats,
          ...statsResult.data,
          earnings: {
            ...emptyStats.earnings,
            ...(statsResult.data.earnings ?? {}),
          },
        })
      }
    } catch (err) {
      if (requestId === creatorLoadRef.current) setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat memuat Creator Studio.')
    } finally {
      if (requestId === creatorLoadRef.current) setLoading(false)
    }
  }, [canCreate])

  useEffect(() => {
    let cancelled = false

    async function loadCurrentRoles() {
      if (status !== 'authenticated') {
        if (status === 'unauthenticated') {
          setRoles([])
          setRolesLoading(false)
          setLoading(false)
        }
        return
      }

      setRolesLoading(true)

      try {
        const response = await fetch('/api/account/roles', {
          cache: 'no-store',
        })
        const result = await response.json()

        if (!response.ok || !result.success || !Array.isArray(result.data?.roles)) {
          throw new Error(result.message || 'Gagal memeriksa akses akun.')
        }

        if (!cancelled) setRoles(result.data.roles.map((role: unknown) => String(role).trim().toUpperCase()))
      } catch (err) {
        if (!cancelled) {
          setRoles([])
          setError(err instanceof Error ? err.message : 'Gagal memeriksa akses akun.')
        }
      } finally {
        if (!cancelled) setRolesLoading(false)
      }
    }

    void loadCurrentRoles()

    return () => {
      cancelled = true
    }
  }, [status])

  useEffect(() => {
    if (status === 'authenticated' && !rolesLoading) {
      void loadCreatorData()
    }
  }, [status, rolesLoading, loadCreatorData])

  function updateForm(
    field: keyof typeof form,
    value: string
  ) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }))
  }

  function makeSlug(value: string) {
    return value
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
  }

  async function deleteSeries(item: Series) {
    const confirmed = window.confirm(`Hapus series "${item.title}" beserta seluruh chapter dan halaman? Tindakan ini tidak dapat dibatalkan. Series dengan riwayat transaksi atau chapter Premium yang sudah dibuka akan ditolak demi menjaga data pembaca.`)
    if (!confirmed || deletingSeriesId) return

    setDeletingSeriesId(item.id)
    setError('')
    setSuccess('')
    try {
      const response = await fetch(`/api/creator/series/${encodeURIComponent(item.id)}`, { method: 'DELETE' })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Series gagal dihapus.')
      setSeries((items) => items.filter((entry) => entry.id !== item.id))
      setSuccess(result.warning ? `${result.message} ${result.warning}` : result.message)
      if (result.warning) await loadCreatorData()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus series.')
    } finally {
      setDeletingSeriesId('')
    }
  }

  async function createSeries(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSuccess('')

    const title = form.title.trim()

    if (!title) {
      setError('Judul karya wajib diisi.')
      return
    }

    const slug = makeSlug(title)

    if (!slug) {
      setError('Judul tidak dapat digunakan sebagai alamat komik.')
      return
    }

    setSaving(true)

    try {
      const response = await fetch('/api/creator/series', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title,
          slug,
          alternativeTitle: form.alternativeTitle.trim() || undefined,
          description: form.description.trim() || undefined,
          author: form.author.trim() || undefined,
          artist: form.artist.trim() || undefined,
          type: form.type,
          status: form.status,
          label: 'NORMAL',
          is18Plus: false,
          isPremium: false,
          genres: selectedGenres,
        }),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Komik gagal dibuat.'
        )
      }

      const createdSeriesId = result.data?.id

      if (!createdSeriesId) {
        throw new Error('Komik dibuat, tetapi halaman pengelolaan belum dapat dibuka. Muat ulang Create Studio.')
      }

      setShowForm(false)
      setSelectedGenres([])
      setGenreSearch('')
      router.push(`/create/${createdSeriesId}`)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat membuat komik.'
      )
    } finally {
      setSaving(false)
    }
  }

  if (status === 'loading' || (status === 'authenticated' && rolesLoading)) {
    return (
      <main className="flex min-h-[70vh] items-center justify-center bg-[#172536] text-white">
        <Loader2 className="animate-spin text-sky-200" size={28} />
      </main>
    )
  }

  if (status === 'unauthenticated') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#172536] px-4 text-white">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#172536] p-7 text-center">
          <BookOpen className="mx-auto mb-4 text-sky-200" size={34} />
          <h1 className="text-xl font-bold">Create Studio</h1>
          <p className="mt-1 text-xs text-white/55">
            Masuk ke akun Ellaria untuk melanjutkan.
          </p>
          <Link
            href="/login"
            className="mt-6 block rounded-xl bg-sky-200 px-4 py-3 font-semibold text-[#172536]"
          >
            Masuk
          </Link>
        </div>
      </main>
    )
  }

  if (!canCreate && !canTranslate) {
    return (
      <main className="min-h-screen bg-[#172536] px-3 pb-28 pt-4 text-white md:pb-10">
        <div className="mx-auto max-w-4xl">
          <header className="mb-7">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-sky-200/70">
              ELLARIA COMMUNITY
            </p>
            <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Buat sesuatu di Ellaria</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-white/55">
              Bagikan pemikiran, unggah momen 24 jam, atau mulai berbagi koleksi dengan komunitas.
            </p>
          </header>

          <div className="grid gap-3 sm:grid-cols-2">
            <Link
              href="/discover/posts/create"
              className="liquid-glass group rounded-2xl border border-slate-100/15 p-5 transition hover:bg-slate-100/[0.08]"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-100/20 bg-slate-100/10 text-slate-100">
                <FileText size={21} />
              </span>
              <h2 className="mt-4 text-base font-semibold">Buat Postingan</h2>
              <p className="mt-1 text-xs leading-5 text-white/50">
                Bagikan teks, gambar, rekomendasi, dan kabar kepada komunitas Ellaria.
              </p>
              <span className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-sky-200">
                Mulai menulis <Plus size={14} />
              </span>
            </Link>

            <Link
              href="/discover/stories/create"
              className="liquid-glass group rounded-2xl border border-slate-100/15 p-5 transition hover:bg-slate-100/[0.08]"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-100/20 bg-slate-100/10 text-slate-100">
                <Eye size={21} />
              </span>
              <h2 className="mt-4 text-base font-semibold">Buat Story / Status</h2>
              <p className="mt-1 text-xs leading-5 text-white/50">
                Unggah momen yang tampil selama 24 jam dengan pengaturan privasi.
              </p>
              <span className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-sky-200">
                Buat Story <Plus size={14} />
              </span>
            </Link>

            <Link
              href="/discover/sharing/create"
              className="liquid-glass group rounded-2xl border border-slate-100/15 p-5 transition hover:bg-slate-100/[0.08] sm:col-span-2"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-100/20 bg-slate-100/10 text-slate-100">
                <Users size={21} />
              </span>
              <h2 className="mt-4 text-base font-semibold">Buat Sharing</h2>
              <p className="mt-1 text-xs leading-5 text-white/50">
                Bagikan item koleksi melalui fitur Sharing Ellaria.
              </p>
              <span className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-sky-200">
                Mulai berbagi <Plus size={14} />
              </span>
            </Link>
          </div>

          <div className="liquid-glass mt-5 rounded-2xl border border-slate-100/10 p-4 sm:p-5">
            <h2 className="text-sm font-semibold">Ingin menerbitkan komik?</h2>
            <p className="mt-1 text-xs leading-5 text-white/50">
              Ajukan akses Creator atau Translator untuk membuka ruang kerja penerbitan dan penerjemahan.
            </p>
            <Link
              href="/team/apply"
              className="mt-3 inline-flex items-center gap-2 rounded-xl border border-slate-100/20 bg-slate-100/[0.08] px-4 py-2.5 text-xs font-semibold text-slate-100 transition hover:bg-slate-100/[0.14]"
            >
              Ajukan akses tim <Plus size={14} />
            </Link>
          </div>
        </div>
      </main>
    )
  }

  const earningCards = [
    {
      label: 'Total Creator Coin',
      value: stats.earnings.totalCreatorCoins,
      icon: Coins,
      description: 'Akumulasi bagian Creator',
    },
    {
      label: 'Coin Tersedia',
      value: stats.earnings.availableCreatorCoins,
      icon: Wallet,
      description: 'Saldo berstatus tersedia',
    },
    {
      label: 'Coin Tertunda',
      value: stats.earnings.pendingCreatorCoins,
      icon: Clock3,
      description: 'Belum masuk saldo tersedia',
    },
    {
      label: 'Total Transaksi',
      value: stats.earnings.totalTransactions,
      icon: ShoppingBag,
      description: 'Transaksi chapter berbayar',
    },
  ]

  return (
    <main className="min-h-screen bg-[#172536] px-3 pb-28 pt-4 text-white md:pb-10">
      <div className="mx-auto max-w-6xl">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sky-200/70">
              ELLARIA WORKSPACE
            </p>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight [font-family:Cambria,serif] md:text-2xl">
              Create Studio
            </h1>
            <p className="mt-1 text-xs text-white/55">
              Ruang untuk mengelola dan menerbitkan karya.
            </p>
          </div>

          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setError('')
                setSuccess('')
                setShowForm(true)
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-200 px-4 py-3 text-sm font-semibold text-[#172536] transition hover:bg-slate-100"
            >
              <Plus size={18} />
              Komik Baru
            </button>
          )}
        </header>

        {error && (
          <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-300/20 bg-red-400/10 p-3 text-xs text-red-100">
            <AlertCircle className="mt-0.5 shrink-0" size={18} />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-300/20 bg-emerald-400/10 p-3 text-xs text-emerald-100">
            <CheckCircle2 className="mt-0.5 shrink-0" size={18} />
            <span>{success}</span>
          </div>
        )}

        {canCreate && (
          <>
            <section className="mb-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-cambria text-lg font-bold">Ringkasan Karya</h2>
                {loading && (
                  <Loader2
                    size={16}
                    className="animate-spin text-sky-200"
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                {[
                  {
                    label: 'Total Komik',
                    value: stats.seriesCount,
                    icon: BookOpen,
                  },
                  {
                    label: 'Total Chapter',
                    value: stats.chapterCount,
                    icon: FileText,
                  },
                  {
                    label: 'Total Views',
                    value: stats.totalViews,
                    icon: Eye,
                  },
                  {
                    label: 'Total Bookmark',
                    value: stats.totalBookmarks,
                    icon: Bookmark,
                  },
                ].map((item) => {
                  const Icon = item.icon

                  return (
                    <div
                      key={item.label}
                      className="rounded-xl border border-white/10 bg-[rgba(34,54,75,0.55)] p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-white/50">
                          {item.label}
                        </span>
                        <Icon size={17} className="text-sky-200/80" />
                      </div>
                      <p className="mt-2 text-xl font-bold">
                        {formatNumber(item.value)}
                      </p>
                    </div>
                  )
                })}
              </div>
            </section>

            <section className="mb-6">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold">Pendapatan Creator</h2>
                  <p className="mt-1 text-xs text-white/45">
                    Ringkasan hasil transaksi chapter premium.
                  </p>
                </div>
                <Coins size={21} className="text-sky-200" />
              </div>

              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                {earningCards.map((item) => {
                  const Icon = item.icon

                  return (
                    <div
                      key={item.label}
                      className="rounded-2xl border border-sky-200/10 bg-[#172536]/80 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-white/55">
                          {item.label}
                        </span>
                        <Icon size={17} className="shrink-0 text-sky-200/80" />
                      </div>
                      <p className="mt-2 text-xl font-bold">
                        {formatNumber(item.value)}
                      </p>
                      <p className="mt-1 text-[11px] text-white/35">
                        {item.description}
                      </p>
                    </div>
                  )
                })}
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-white/10 bg-[#172536]/60 p-4">
                  <div className="flex items-center gap-2 text-xs text-white/50">
                    <ShoppingBag size={15} />
                    Total penjualan
                  </div>
                  <p className="mt-2 text-lg font-semibold">
                    {formatNumber(stats.earnings.totalSalesCoins)} Coin
                  </p>
                  <p className="mt-1 text-[11px] text-white/35">
                    Total Coin yang dibelanjakan pembaca.
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#172536]/60 p-4">
                  <div className="flex items-center gap-2 text-xs text-white/50">
                    <RotateCcw size={15} />
                    Coin dibalikkan
                  </div>
                  <p className="mt-2 text-lg font-semibold">
                    {formatNumber(stats.earnings.reversedCreatorCoins)} Coin
                  </p>
                  <p className="mt-1 text-[11px] text-white/35">
                    Bagian Creator dari transaksi yang dibalikkan.
                  </p>
                </div>
              </div>

              <p className="mt-3 rounded-xl border border-sky-200/10 bg-sky-200/[0.05] p-3 text-xs leading-5 text-white/50">
                Creator Coin merupakan saldo virtual di Ellaria,
                bukan uang tunai atau bukti bahwa penarikan dana sudah tersedia.
              </p>

              <Link
                href="/create/earnings"
                className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-sky-200/20 bg-sky-200/[0.07] px-4 py-3 text-sm font-semibold text-sky-200 transition hover:bg-sky-200/15"
              >
                <Coins size={17} />
                Lihat Riwayat Pendapatan
                <ArrowUpRight size={16} />
              </Link>
            </section>

            <CreatorRevenueSchemePanel />

            <section className="mb-6">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="font-bold tracking-tight [font-family:Cambria,serif] text-lg">Koleksi Karya</h2>
                  <p className="mt-1 text-xs text-white/45">
                    Pisahkan koleksi komik dan novel agar lebih mudah dikelola.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadCreatorData}
                  disabled={loading}
                  className="text-xs font-medium text-sky-200 transition hover:text-white disabled:opacity-40"
                >
                  Muat ulang
                </button>
              </div>

              {!loading && series.length > 0 && (
                <div className="mb-4 rounded-2xl border border-white/10 bg-[#453343]/80 p-3 space-y-3">
                  <div className="flex flex-wrap gap-2">
                    {([{value:'ALL',label:'Semua'}, {value:'COMIC',label:'Comic'}, {value:'NOVEL',label:'Novel'}] as const).map((tab) => (
                      <button key={tab.value} type="button" onClick={() => setSeriesKind(tab.value)} className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${seriesKind === tab.value ? 'border-sky-200/35 bg-sky-200/15 text-slate-100 shadow-sm' : 'border-white/10 bg-white/[0.03] text-white/55 hover:bg-white/[0.07]'}`}>{tab.label} <span className="ml-1 opacity-65">{tab.value === 'ALL' ? series.length : series.filter((item) => tab.value === 'NOVEL' ? item.type === 'NOVEL' : item.type !== 'NOVEL').length}</span></button>
                    ))}
                  </div>
                  <input value={seriesSearch} onChange={(event) => setSeriesSearch(event.target.value)} placeholder="Cari judul karya..." className="w-full rounded-xl border border-white/10 bg-[#172536] px-3 py-2.5 text-xs text-white outline-none placeholder:text-white/30 focus:border-sky-200/40" />
                </div>
              )}

              {loading ? (
                <div className="flex min-h-40 items-center justify-center rounded-2xl border border-white/10 bg-[#172536]/70">
                  <Loader2
                    className="animate-spin text-sky-200"
                    size={24}
                  />
                </div>
              ) : series.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 bg-[#172536]/60 px-5 py-12 text-center">
                  <BookOpen
                    className="mx-auto mb-4 text-sky-200/70"
                    size={34}
                  />
                  <h3 className="font-semibold">Belum ada karya</h3>
                  <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-white/45">
                    Mulai dengan membuat komik pertamamu. Karya baru
                    akan tersimpan sebagai draft sebelum diterbitkan.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowForm(true)}
                    className="mt-5 inline-flex items-center gap-2 rounded-xl bg-sky-200 px-4 py-2.5 text-sm font-semibold text-[#172536]"
                  >
                    <Plus size={16} />
                    Buat Komik
                  </button>
                </div>
              ) : (
                visibleSeries.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/10 p-7 text-center text-xs text-white/40">Tidak ada karya yang cocok dengan pencarian ini.</div>
                ) : <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {visibleSeries.map((item) => (
                    <article
                      key={item.id}
                      className="flex min-w-0 gap-3 rounded-xl border border-white/10 bg-[#453343]/85 p-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.16)]"
                    >
                      <div className="flex h-24 w-[4.25rem] shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#2a465e]">
                        {item.cover ? (
                          <img
                            src={item.cover}
                            alt={item.title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <BookOpen
                            size={24}
                            className="text-sky-200/60"
                          />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate font-semibold">
                            {item.title}
                          </h3>
                          {item.is18Plus && <span className="rounded-md border border-rose-300/30 bg-rose-400/15 px-2 py-1 text-[9px] font-extrabold tracking-wide text-rose-100">18+</span>}
                          <span className="rounded-full border border-sky-200/10 bg-sky-200/[.06] px-2 py-1 text-[9px] text-slate-100/70">{item.type === 'NOVEL' ? 'Novel' : 'Comic'}</span>
                          <span
                            className={`rounded-full px-2 py-1 text-[10px] font-medium ${
                              item.published
                                ? 'bg-emerald-300/10 text-emerald-200'
                                : 'bg-amber-300/10 text-amber-200'
                            }`}
                          >
                            {item.published ? 'Published' : 'Draft'}
                          </span>
                        </div>

                        <p className="mt-2 line-clamp-2 text-xs leading-5 text-white/45">
                          {item.description || 'Belum ada deskripsi.'}
                        </p>

                        <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-white/50">
                          <span>
                            {item._count?.chapters ?? 0} chapter
                          </span>
                          <span>
                            {item._count?.bookmarks ?? 0} bookmark
                          </span>
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-1.5">
                          <Link
                            href={`/create/${item.id}/settings`}
                            className="inline-flex min-w-0 items-center justify-center gap-1 rounded-lg border border-sky-200/20 bg-sky-200/[0.07] px-2 py-2 text-[10px] font-semibold text-slate-100 transition hover:bg-sky-200/15"
                          >
                            <PenLine size={15} />
                            Edit Informasi
                            <ArrowUpRight size={15} />
                          </Link>

                          <Link
                            href={`/create/${item.id}`}
                            className="inline-flex min-w-0 items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-2 text-[10px] font-medium text-white/65 transition hover:bg-white/10 hover:text-white"
                          >
                            <BookOpen size={15} />
                            Kelola Chapter
                          </Link>

                          <button
                            type="button"
                            onClick={() => void deleteSeries(item)}
                            disabled={Boolean(deletingSeriesId)}
                            className="col-span-2 inline-flex min-w-0 items-center justify-center gap-1 rounded-lg border border-red-300/15 bg-red-300/[0.05] px-2 py-2 text-[10px] font-semibold text-red-200 transition hover:bg-red-300/10 disabled:opacity-50"
                          >
                            {deletingSeriesId === item.id ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                            Hapus Karya
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {canTranslate && (
          <section className="mb-6">
            <div className="mb-4">
              <h2 className="font-cambria text-lg font-bold">Translator Studio</h2>
              <p className="mt-1 text-xs text-white/45">
                Kelola tugas, simpan draft terjemahan, kirim hasil, dan pantau pemeriksaan Creator.
              </p>
            </div>

            <Link
              href="/translator"
              className="group flex items-center justify-between gap-4 rounded-2xl border border-sky-200/15 bg-[#172536]/80 p-5 transition hover:border-sky-200/30 hover:bg-[#453343]"
            >
              <div className="flex min-w-0 items-center gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-200/10 text-sky-200">
                  <Languages size={22} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold">Buka Pusat Penerjemahan</h3>
                  <p className="mt-2 text-sm leading-6 text-white/50">
                    Lihat tugas baru, pekerjaan berjalan, hasil yang menunggu pemeriksaan, dan revisi.
                  </p>
                </div>
              </div>
              <ArrowUpRight size={19} className="shrink-0 text-white/40 transition group-hover:text-sky-200" />
            </Link>
          </section>
        )}

        {isFounder && (
          <section className="mb-6">
            <div className="mb-4">
              <h2 className="font-semibold">Pengelolaan Ellaria</h2>
              <p className="mt-1 text-xs text-white/45">
                Akses tambahan untuk Founder dan Admin.
              </p>
            </div>

            <Link
              href="/admin/dashboard"
              className="group flex items-center justify-between rounded-2xl border border-white/10 bg-[#172536]/80 p-5 transition hover:border-sky-200/30 hover:bg-[#453343]"
            >
              <div className="flex items-center gap-4">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-200/10 text-sky-200">
                  <Users size={21} />
                </div>
                <div>
                  <h3 className="font-semibold">Admin Dashboard</h3>
                  <p className="mt-1 text-xs text-white/45">
                    Kelola pengguna, karya, dan sistem.
                  </p>
                </div>
              </div>
              <ArrowUpRight
                size={19}
                className="text-white/40 transition group-hover:text-sky-200"
              />
            </Link>
          </section>
        )}

        <section className="rounded-2xl border border-sky-200/10 bg-gradient-to-br from-sky-200/[0.08] to-transparent p-5">
          <div className="flex items-center gap-3">
            <PenLine size={20} className="text-sky-200" />
            <h2 className="font-semibold">Ruang Berkarya</h2>
          </div>
          <p className="mt-2 text-sm leading-6 text-white/50">
            Ellaria menyediakan ruang bagi penulis, artist, creator,
            dan translator untuk mengembangkan karya bersama.
          </p>
        </section>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-white/10 bg-[#172536] p-5 shadow-2xl sm:rounded-2xl">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">Buat {form.type === 'NOVEL' ? 'Novel' : form.type === 'ONE_SHOT' ? 'One Shot' : 'Komik'} Baru</h2>
                <p className="mt-1 text-xs text-white/45">
                  Isi informasi dasar karya kamu.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                disabled={saving}
                aria-label="Tutup formulir"
                className="rounded-lg p-2 text-white/50 transition hover:bg-white/10 hover:text-white"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={createSeries} className="space-y-4">
              <div>
                <label className="mb-2 block text-xs font-medium text-white/65">
                  Judul Karya *
                </label>
                <input
                  required
                  value={form.title}
                  onChange={(event) =>
                    updateForm('title', event.target.value)
                  }
                  placeholder={form.type === 'NOVEL' ? 'Masukkan judul novel' : 'Masukkan judul komik'}
                  className="w-full rounded-xl border border-white/10 bg-[#172536] px-4 py-3 text-sm text-white outline-none transition placeholder:text-white/25 focus:border-sky-200/50"
                />
              </div>

              <div>
                <label className="mb-2 block text-xs font-medium text-white/65">
                  Judul Alternatif
                </label>
                <input
                  value={form.alternativeTitle}
                  onChange={(event) =>
                    updateForm('alternativeTitle', event.target.value)
                  }
                  placeholder="Judul lain (opsional)"
                  className="w-full rounded-xl border border-white/10 bg-[#172536] px-4 py-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-sky-200/50"
                />
              </div>

              <div>
                <label className="mb-2 block text-xs font-medium text-white/65">
                  Deskripsi
                </label>
                <textarea
                  rows={4}
                  value={form.description}
                  onChange={(event) =>
                    updateForm('description', event.target.value)
                  }
                  placeholder="Ceritakan sedikit tentang karya ini..."
                  className="w-full resize-y rounded-xl border border-white/10 bg-[#172536] px-4 py-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-sky-200/50"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-2 block text-xs font-medium text-white/65">
                    Penulis
                  </label>
                  <input
                    value={form.author}
                    onChange={(event) =>
                      updateForm('author', event.target.value)
                    }
                    placeholder="Nama penulis"
                    className="w-full rounded-xl border border-white/10 bg-[#172536] px-4 py-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-sky-200/50"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-xs font-medium text-white/65">
                    Artist
                  </label>
                  <input
                    value={form.artist}
                    onChange={(event) =>
                      updateForm('artist', event.target.value)
                    }
                    placeholder="Nama artist"
                    className="w-full rounded-xl border border-white/10 bg-[#172536] px-4 py-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-sky-200/50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-2 block text-xs font-medium text-white/65">
                    Jenis Karya
                  </label>
                  <select
                    value={form.type}
                    onChange={(event) =>
                      updateForm('type', event.target.value)
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#172536] px-4 py-3 text-sm text-white outline-none focus:border-sky-200/50"
                  >
                    <option value="MANHWA">Manhwa</option>
                    <option value="MANGA">Manga</option>
                    <option value="MANHUA">Manhua</option>
                    <option value="NOVEL">Novel</option>
                    <option value="ONE_SHOT">One Shot</option>
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-xs font-medium text-white/65">
                    Status Cerita
                  </label>
                  <select
                    value={form.status}
                    onChange={(event) =>
                      updateForm('status', event.target.value)
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#172536] px-4 py-3 text-sm text-white outline-none focus:border-sky-200/50"
                  >
                    <option value="ONGOING">Ongoing</option>
                    <option value="COMPLETED">Completed</option>
                    <option value="HIATUS">Hiatus</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-2 block text-xs font-medium text-white/65">Genre Karya</label>
                <input
                  value={genreSearch}
                  onChange={(event) => setGenreSearch(event.target.value)}
                  placeholder="Cari nama atau kategori genre, misalnya Action atau Romance..."
                  className="w-full rounded-xl border border-white/10 bg-[#172536] px-4 py-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-sky-200/50"
                />
                <div className="mt-2 max-h-36 overflow-y-auto rounded-xl border border-white/10 bg-[#172536] p-2">
                  <div className="flex flex-wrap gap-2">
                    {genres.filter((genre) => `${genre.name} ${genre.slug}`.toLocaleLowerCase('id-ID').includes(genreSearch.trim().toLocaleLowerCase('id-ID'))).map((genre) => {
                      const selected = selectedGenres.includes(genre.id)
                      return <button key={genre.id} type="button" onClick={() => setSelectedGenres(current => selected ? current.filter(id => id !== genre.id) : [...current, genre.id])} className={`rounded-lg border px-3 py-2 text-xs transition ${selected ? 'border-sky-200/40 bg-sky-200/15 text-slate-100' : 'border-white/10 bg-white/[0.03] text-white/60 hover:bg-white/[0.07]'}`}>{genre.name}</button>
                    })}
                    {genres.length === 0 && <p className="px-2 py-3 text-xs text-white/40">Genre belum tersedia. Periksa pengaturan genre di Admin.</p>}
                    {genres.length > 0 && !genres.some(genre => `${genre.name} ${genre.slug}`.toLocaleLowerCase('id-ID').includes(genreSearch.trim().toLocaleLowerCase('id-ID'))) && <p className="px-2 py-3 text-xs text-white/40">Genre tidak ditemukan.</p>}
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-white/40">{selectedGenres.length} genre dipilih. Kamu bisa memilih lebih dari satu.</p>
              </div>

              <p className="rounded-xl border border-sky-200/10 bg-sky-200/[0.05] p-3 text-xs leading-5 text-white/50">
                Komik akan dibuat sebagai draft. Kamu bisa melengkapi
                informasi dan menyiapkan chapter sebelum menerbitkannya.
              </p>

              {error && (
                <p className="text-sm text-red-300">{error}</p>
              )}

              <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  disabled={saving}
                  className="rounded-xl border border-white/10 px-5 py-3 text-sm font-medium text-white/70 transition hover:bg-white/5 disabled:opacity-40"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-200 px-5 py-3 text-sm font-semibold text-[#172536] transition hover:bg-slate-100 disabled:opacity-50"
                >
                  {saving ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      Menyimpan...
                    </>
                  ) : (
                    <>
                      <Plus size={16} />
                      Buat Draft Komik
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  )
}
    
