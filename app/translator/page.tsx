'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  Languages,
  BookOpen,
  Clock3,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ArrowRight,
  AlertCircle,
  Search,
  Filter,
  X,
  RotateCcw,
  Lock,
} from 'lucide-react'

type Task = {
  id: string
  sourceLanguage: string
  targetLanguage: string
  status: string
  updatedAt: string
  translator?: { username: string }
  chapter: {
    id: string
    chapterNumber: number
    title: string | null
    series: {
      id: string
      title: string
      cover: string | null
      slug: string
    }
  }
}

type FilterType =
  | 'ALL'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'SUBMITTED'
  | 'REVISION_REQUESTED'
  | 'APPROVED'

export default function TranslatorDashboard() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [activeFilter, setActiveFilter] = useState<FilterType>('ALL')
  const requestIdRef = useRef(0)

  const loadTasks = useCallback(async () => {
    const requestId = ++requestIdRef.current
    setLoading(true)
    setError('')

    try {
      const response = await fetch('/api/translator/tasks', {
        cache: 'no-store',
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal memuat tugas.')
      }

      if (requestId !== requestIdRef.current) return
      setTasks(Array.isArray(result.data) ? result.data : [])
    } catch (err) {
      if (requestId === requestIdRef.current) setError(err instanceof Error ? err.message : 'Terjadi kesalahan.')
    } finally {
      if (requestId === requestIdRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadTasks()
  }, [loadTasks])

  const counts = useMemo(() => ({
    assigned: tasks.filter((task) => task.status === 'ASSIGNED').length,
    progress: tasks.filter((task) => task.status === 'IN_PROGRESS').length,
    submitted: tasks.filter((task) => task.status === 'SUBMITTED').length,
    revision: tasks.filter((task) => task.status === 'REVISION_REQUESTED').length,
    approved: tasks.filter((task) => task.status === 'APPROVED').length,
  }), [tasks])

  const filteredTasks = useMemo(() => {
    const keyword = search.trim().toLowerCase()

    return tasks.filter((task) => {
      const matchesFilter =
        activeFilter === 'ALL' || task.status === activeFilter

      const matchesSearch =
        !keyword ||
        task.chapter.series.title.toLowerCase().includes(keyword) ||
        String(task.chapter.chapterNumber).includes(keyword) ||
        (task.chapter.title || '').toLowerCase().includes(keyword) ||
        task.targetLanguage.toLowerCase().includes(keyword) ||
        (task.translator?.username || '').toLowerCase().includes(keyword)

      return matchesFilter && matchesSearch
    })
  }, [tasks, search, activeFilter])

  function statusLabel(status: string) {
    switch (status) {
      case 'SUBMITTED':
        return 'Menunggu pemeriksaan'
      case 'IN_PROGRESS':
        return 'Sedang dikerjakan'
      case 'REVISION_REQUESTED':
        return 'Perlu revisi'
      case 'APPROVED':
        return 'Disetujui'
      case 'ASSIGNED':
      default:
        return 'Tugas baru'
    }
  }

  function statusStyle(status: string) {
    switch (status) {
      case 'SUBMITTED':
        return 'border-sky-200/20 bg-sky-200/10 text-slate-100'
      case 'IN_PROGRESS':
        return 'border-sky-200/20 bg-sky-200/10 text-slate-100'
      case 'REVISION_REQUESTED':
        return 'border-amber-200/20 bg-amber-200/10 text-amber-100'
      case 'APPROVED':
        return 'border-emerald-200/20 bg-emerald-200/10 text-emerald-100'
      case 'ASSIGNED':
      default:
        return 'border-white/15 bg-white/[0.06] text-white/65'
    }
  }

  function formatDate(value: string) {
    const date = new Date(value)

    if (Number.isNaN(date.getTime())) return '-'

    return date.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  }

  const filters: { label: string; value: FilterType }[] = [
    { label: 'Semua', value: 'ALL' },
    { label: 'Tugas baru', value: 'ASSIGNED' },
    { label: 'Dikerjakan', value: 'IN_PROGRESS' },
    { label: 'Menunggu pemeriksaan', value: 'SUBMITTED' },
    { label: 'Perlu revisi', value: 'REVISION_REQUESTED' },
    { label: 'Disetujui', value: 'APPROVED' },
  ]

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#172536] px-3 pb-24 pt-3 text-white sm:px-5 sm:pt-4">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-36 top-16 h-80 w-80 rounded-full bg-sky-300/[0.07] blur-3xl" />
        <div className="absolute -right-36 top-[32%] h-96 w-96 rounded-full bg-sky-300/[0.06] blur-3xl" />
        <div className="absolute bottom-[-180px] left-[35%] h-80 w-80 rounded-full bg-sky-300/[0.035] blur-3xl" />
      </div>

      <div className="relative mx-auto max-w-6xl">
        <header className="overflow-hidden rounded-2xl border border-slate-100/[0.12] bg-gradient-to-br from-[#23364B]/90 via-[#1B2A3D]/95 to-[#172536] p-4 shadow-[0_10px_28px_rgba(0,0,0,0.16)] backdrop-blur-md sm:p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-100/15 bg-slate-100/[0.09] text-slate-100 shadow-inner">
                <Languages size={23} />
              </div>

              <p className="mt-3 text-[10px] font-semibold uppercase tracking-[0.24em] text-slate-100/55">
                Ellaria Workspace
              </p>

              <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                Translator Studio
              </h1>

              <p className="mt-3 max-w-xl text-sm leading-6 text-white/65">
                Kelola semua tugas penerjemahan Novel. Simpan draft,
                kirim hasil kepada Creator, dan pantau proses pemeriksaan.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void loadTasks()}
              disabled={loading}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-4 py-3 text-sm font-medium text-white/80 transition hover:border-slate-100/20 hover:bg-white/[0.1] disabled:opacity-50"
            >
              <RefreshCw
                size={16}
                className={loading ? 'animate-spin' : ''}
              />
              Perbarui tugas
            </button>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
            <div className="rounded-xl border border-white/[0.08] bg-[#172536]/45 p-3 backdrop-blur-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-white/50">Tugas baru</span>
                <Clock3 size={17} className="text-white/60" />
              </div>
              <p className="mt-2 text-2xl font-semibold tabular-nums">
                {counts.assigned}
              </p>
              <p className="mt-1 text-[11px] text-white/35">
                Belum dikerjakan
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#172536]/45 p-3 backdrop-blur-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-white/50">Dalam proses</span>
                <BookOpen size={17} className="text-slate-100/80" />
              </div>
              <p className="mt-2 text-2xl font-semibold tabular-nums">
                {counts.progress}
              </p>
              <p className="mt-1 text-[11px] text-white/35">
                Sedang diterjemahkan
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#172536]/45 p-3 backdrop-blur-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-white/50">Pemeriksaan</span>
                <Clock3 size={17} className="text-slate-100/80" />
              </div>
              <p className="mt-2 text-2xl font-semibold tabular-nums">
                {counts.submitted}
              </p>
              <p className="mt-1 text-[11px] text-white/35">
                Menunggu Creator
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#172536]/45 p-3 backdrop-blur-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-white/50">Perlu revisi</span>
                <RotateCcw size={17} className="text-amber-100/80" />
              </div>
              <p className="mt-2 text-2xl font-semibold tabular-nums">
                {counts.revision}
              </p>
              <p className="mt-1 text-[11px] text-white/35">
                Perlu diperbaiki
              </p>
            </div>

            <div className="col-span-2 rounded-xl border border-white/[0.08] bg-[#172536]/45 p-3 backdrop-blur-sm sm:col-span-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-white/50">Disetujui</span>
                <CheckCircle2 size={17} className="text-emerald-100/80" />
              </div>
              <p className="mt-2 text-2xl font-semibold tabular-nums">
                {counts.approved}
              </p>
              <p className="mt-1 text-[11px] text-white/35">
                Selesai diperiksa
              </p>
            </div>
          </div>
        </header>

        <section className="mt-7">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-100/45">
                Workspace
              </p>
              <h2 className="mt-1 text-xl font-semibold">
                Daftar tugas
              </h2>
              <p className="mt-1 text-sm text-white/40">
                Chapter yang diberikan Creator kepadamu.
              </p>
            </div>

            <span className="w-fit rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-white/55">
              {filteredTasks.length} dari {tasks.length} tugas
            </span>
          </div>

          <div className="mt-5 rounded-2xl border border-white/[0.08] bg-[#172536]/55 p-3 shadow-[0_12px_35px_rgba(0,0,0,0.12)] backdrop-blur-xl">
            <div className="relative">
              <Search
                size={17}
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/35"
              />

              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cari judul Novel, chapter, atau bahasa..."
                className="h-12 w-full rounded-xl border border-white/[0.07] bg-[#172536]/70 pl-11 pr-11 text-sm text-white outline-none transition placeholder:text-white/30 focus:border-sky-200/30"
              />

              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Hapus pencarian"
                  className="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-white/40 transition hover:bg-white/10 hover:text-white"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-1">
              <Filter size={15} className="shrink-0 text-white/30" />

              {filters.map((filter) => (
                <button
                  key={filter.value}
                  type="button"
                  onClick={() => setActiveFilter(filter.value)}
                  className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-medium transition ${
                    activeFilter === filter.value
                      ? 'border-slate-100/25 bg-slate-100/15 text-slate-100'
                      : 'border-white/[0.07] bg-white/[0.025] text-white/45 hover:bg-white/[0.07] hover:text-white/75'
                  }`}
                >
                  {filter.label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="mt-4 flex items-center gap-3 rounded-2xl border border-red-200/15 bg-red-300/[0.07] p-4 text-sm text-red-100">
              <AlertCircle size={18} className="shrink-0" />
              {error}
            </div>
          )}

          {loading ? (
            <div className="mt-4 flex justify-center rounded-2xl border border-white/[0.08] bg-[#172536]/55 py-20">
              <Loader2 className="animate-spin text-slate-100" size={28} />
            </div>
          ) : filteredTasks.length === 0 ? (
            <div className="mt-4 rounded-3xl border border-dashed border-white/15 bg-white/[0.025] px-5 py-16 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-white/35">
                <Languages size={25} />
              </div>

              <h3 className="mt-5 font-semibold">
                {tasks.length === 0
                  ? 'Belum ada tugas terjemahan'
                  : 'Tugas tidak ditemukan'}
              </h3>

              <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-white/40">
                {tasks.length === 0
                  ? 'Tugas akan muncul di sini ketika Creator memberikan chapter kepadamu.'
                  : 'Coba ubah kata pencarian atau filter status.'}
              </p>

              {(search || activeFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('')
                    setActiveFilter('ALL')
                  }}
                  className="mt-5 rounded-xl border border-white/10 px-4 py-2.5 text-xs font-medium text-white/65 transition hover:bg-white/[0.06]"
                >
                  Reset filter
                </button>
              )}
            </div>
          ) : (
            <div className="mt-4 grid gap-3">
              {filteredTasks.map((task) => (
                <article
                  key={task.id}
                  className="group overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#23364B]/75 to-[#172536]/85 shadow-[0_12px_35px_rgba(0,0,0,0.12)] backdrop-blur-xl transition duration-200 hover:border-slate-100/20 hover:shadow-[0_16px_45px_rgba(0,0,0,0.2)]"
                >
                  <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
                    <div className="h-28 w-20 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#23364B]">
                      {task.chapter.series.cover ? (
                        <img
                          src={task.chapter.series.cover}
                          alt={task.chapter.series.title}
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-white/30">
                          <BookOpen size={25} />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium ${statusStyle(task.status)}`}>
                          {task.status === 'APPROVED' ? (
                            <Lock size={11} />
                          ) : task.status === 'REVISION_REQUESTED' ? (
                            <RotateCcw size={11} />
                          ) : task.status === 'SUBMITTED' ? (
                            <Clock3 size={11} />
                          ) : null}
                          {statusLabel(task.status)}
                        </span>

                        <span className="text-[11px] text-white/40">
                          {task.sourceLanguage} → {task.targetLanguage}
                        </span>
                      </div>

                      <h3 className="mt-3 truncate text-base font-semibold text-white/90">
                        {task.chapter.series.title}
                      </h3>

                      <p className="mt-1 truncate text-sm text-white/50">
                        Chapter {task.chapter.chapterNumber}
                        {task.chapter.title ? ` · ${task.chapter.title}` : ''}
                      </p>

                      {task.translator?.username && (
                        <p className="mt-2 text-[11px] text-slate-100/55">
                          Penerjemah: {task.translator.username}
                        </p>
                      )}
                      <p className="mt-1 text-[11px] text-white/30">
                        Terakhir diperbarui {formatDate(task.updatedAt)}
                      </p>
                    </div>

                    <Link
                      href={`/translator/tasks/${encodeURIComponent(task.id)}`}
                      className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-100/20 bg-slate-100/10 px-4 py-3 text-sm font-semibold text-slate-100 transition hover:border-slate-100/35 hover:bg-slate-100/15"
                    >
                      {task.status === 'APPROVED' ? 'Lihat hasil' : 'Buka tugas'}
                      <ArrowRight size={16} />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
