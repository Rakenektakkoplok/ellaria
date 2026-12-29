'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock3,
  Eye,
  FileText,
  Languages,
  Loader2,
  RefreshCw,
  Search,
  X,
  RotateCcw,
  MessageSquare,
} from 'lucide-react'

type Assignment = {
  id: string
  sourceLanguage: string
  targetLanguage: string
  sourceSnapshot?: string
  translatedContent?: string
  status: string
  reviewNote: string | null
  assignedAt: string
  updatedAt: string
  submittedAt: string | null
  chapter: {
    id: string
    chapterNumber: number
    title: string | null
    series: {
      id: string
      title: string
      slug: string
      cover: string | null
      ownerId: string | null
    }
  }
  translator: {
    id: string
    username: string
    displayName: string | null
    avatar: string | null
  }
}

type FilterType =
  | 'ALL'
  | 'SUBMITTED'
  | 'IN_PROGRESS'
  | 'ASSIGNED'
  | 'REVISION_REQUESTED'
  | 'APPROVED'

export default function CreatorTranslationsPage() {
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [loading, setLoading] = useState(true)
  const [reviewing, setReviewing] = useState(false)
  const [detailLoading, setDetailLoading] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<FilterType>('ALL')
  const [selected, setSelected] = useState<Assignment | null>(null)
  const [reviewNote, setReviewNote] = useState('')
  const [detailLoadedId, setDetailLoadedId] = useState<string | null>(null)
  const detailRequestId = useRef(0)

  const loadAssignments = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const response = await fetch('/api/creator/translations', {
        cache: 'no-store',
      })
      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal memuat terjemahan.')
      }

      const data: Assignment[] = Array.isArray(result.data)
        ? result.data
        : []

      setAssignments(data)
      setSelected((current) => {
        if (!current) return null
        const refreshed = data.find((item) => item.id === current.id)
        return refreshed ? { ...current, ...refreshed } : null
      })
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Gagal memuat terjemahan.'
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadAssignments()
  }, [loadAssignments])

  const counts = useMemo(() => ({
    all: assignments.length,
    submitted: assignments.filter((item) => item.status === 'SUBMITTED').length,
    progress: assignments.filter((item) => item.status === 'IN_PROGRESS').length,
    assigned: assignments.filter((item) => item.status === 'ASSIGNED').length,
    revision: assignments.filter((item) => item.status === 'REVISION_REQUESTED').length,
    approved: assignments.filter((item) => item.status === 'APPROVED').length,
  }), [assignments])

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase()

    return assignments.filter((item) => {
      const matchesFilter = filter === 'ALL' || item.status === filter
      const matchesSearch =
        !keyword ||
        item.chapter.series.title.toLowerCase().includes(keyword) ||
        (item.chapter.title || '').toLowerCase().includes(keyword) ||
        item.translator.username.toLowerCase().includes(keyword) ||
        (item.translator.displayName || '').toLowerCase().includes(keyword) ||
        item.targetLanguage.toLowerCase().includes(keyword) ||
        String(item.chapter.chapterNumber).includes(keyword)

      return matchesFilter && matchesSearch
    })
  }, [assignments, filter, search])

  function statusLabel(status: string) {
    if (status === 'SUBMITTED') return 'Menunggu pemeriksaan'
    if (status === 'IN_PROGRESS') return 'Sedang dikerjakan'
    if (status === 'APPROVED') return 'Disetujui'
    if (status === 'REVISION_REQUESTED') return 'Perlu revisi'
    return 'Belum dimulai'
  }

  function statusClass(status: string) {
    if (status === 'SUBMITTED') return 'border-[#e7a9c6]/20 bg-[#e7a9c6]/10 text-[#f3dce8]'
    if (status === 'IN_PROGRESS') return 'border-[#e7a9c6]/20 bg-[#e7a9c6]/10 text-[#f3dce8]'
    if (status === 'APPROVED') return 'border-emerald-200/20 bg-emerald-200/10 text-emerald-100'
    if (status === 'REVISION_REQUESTED') return 'border-amber-200/20 bg-amber-200/10 text-amber-100'
    return 'border-white/10 bg-white/[0.05] text-white/55'
  }

  function formatDate(value: string | null) {
    if (!value) return 'Belum dikirim'
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return '-'
    return date.toLocaleString('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
  }

  async function reviewTranslation(status: 'APPROVED' | 'REVISION_REQUESTED') {
    if (!selected || reviewing || selected.status !== 'SUBMITTED') return

    if (status === 'REVISION_REQUESTED' && !reviewNote.trim()) {
      setError('Tulis catatan revisi terlebih dahulu.')
      return
    }

    const confirmed = window.confirm(
      status === 'APPROVED'
        ? 'Setujui hasil terjemahan ini? Translator tidak dapat mengeditnya lagi.'
        : 'Kirim catatan revisi kepada Translator?'
    )

    if (!confirmed) return

    setReviewing(true)
    setError('')
    setMessage('')

    try {
      const response = await fetch(
        `/api/creator/translations/${encodeURIComponent(selected.id)}/review`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status,
            reviewNote: status === 'REVISION_REQUESTED'
              ? reviewNote.trim()
              : '',
          }),
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Pemeriksaan gagal.')
      }

      setMessage(result.message)
      setReviewNote('')
      await loadAssignments()
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Gagal memproses pemeriksaan.'
      )
    } finally {
      setReviewing(false)
    }
  }

  async function openAssignment(item: Assignment) {
    const requestId = ++detailRequestId.current
    setSelected(item)
    setReviewNote(item.reviewNote || '')
    setError('')
    setMessage('')
    setDetailLoadedId(null)
    setDetailLoading(true)

    try {
      const response = await fetch(
        `/api/creator/translations/${encodeURIComponent(item.id)}`,
        { cache: 'no-store' }
      )
      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal memuat isi terjemahan.')
      }

      if (detailRequestId.current === requestId) {
        setSelected((current) =>
          current?.id === item.id
            ? { ...current, ...result.data }
            : current
        )
        setDetailLoadedId(item.id)
      }
    } catch (cause) {
      if (detailRequestId.current === requestId) {
        setError(
          cause instanceof Error
            ? cause.message
            : 'Gagal memuat isi terjemahan.'
        )
      }
    } finally {
      if (detailRequestId.current === requestId) {
        setDetailLoading(false)
      }
    }
  }

  return (
    <main className="min-h-screen bg-[#302331] px-3 pb-24 pt-4 text-white sm:px-5">
      <div className="mx-auto max-w-7xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/create"
            className="inline-flex items-center gap-2 text-sm text-white/50 transition hover:text-[#f3dce8]"
          >
            <ArrowLeft size={17} />
            Creator Studio
          </Link>

          <button
            type="button"
            onClick={() => void loadAssignments()}
            disabled={loading || reviewing}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-2.5 text-xs text-white/65 transition hover:bg-white/[0.09] disabled:opacity-40"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Perbarui
          </button>
        </div>

        <header className="overflow-hidden rounded-2xl border border-[#f3dce8]/10 bg-gradient-to-br from-[#493747]/85 via-[#4b3947]/90 to-[#302331] p-4 shadow-md sm:p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#f3dce8]/15 bg-[#f3dce8]/10 text-[#f3dce8]">
              <Languages size={23} />
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#f3dce8]/50">
                Ellaria Creator Workspace
              </p>
              <h1 className="mt-1 text-xl font-semibold sm:text-2xl">
                Translation Inbox
              </h1>
            </div>
          </div>

          <p className="mt-4 max-w-2xl text-sm leading-6 text-white/55">
            Periksa hasil terjemahan, berikan arahan revisi, dan setujui
            hasil tanpa mengubah naskah asli Novel.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'Semua tugas', value: counts.all },
              { label: 'Menunggu pemeriksaan', value: counts.submitted },
              { label: 'Sedang dikerjakan', value: counts.progress },
              { label: 'Belum dimulai', value: counts.assigned },
              { label: 'Perlu revisi', value: counts.revision },
              { label: 'Disetujui', value: counts.approved },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-white/[0.08] bg-[#211923]/45 p-3"
              >
                <p className="text-xs text-white/45">{item.label}</p>
                <p className="mt-2 text-xl font-semibold tabular-nums">
                  {item.value}
                </p>
              </div>
            ))}
          </div>
        </header>

        {error && (
          <div className="mt-5 rounded-xl border border-red-200/15 bg-red-300/[0.07] p-3 text-sm text-red-100">
            {error}
          </div>
        )}

        {message && (
          <div className="mt-5 rounded-xl border border-emerald-200/15 bg-emerald-300/[0.07] p-3 text-sm text-emerald-100">
            {message}
          </div>
        )}

        <section className="mt-4 rounded-2xl border border-[#f3dce8]/10 bg-[#4b3947]/65 p-3 shadow-md backdrop-blur-md sm:p-4">
          <div className="flex flex-col gap-3">
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cari judul, chapter, Translator, bahasa..."
                className="h-10 w-full rounded-xl border border-white/10 bg-[#302331] pl-9 pr-3 text-sm text-white outline-none placeholder:text-white/30 focus:border-[#f3dce8]/30"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              {([
                ['ALL', 'Semua'],
                ['SUBMITTED', 'Dikirim'],
                ['IN_PROGRESS', 'Dikerjakan'],
                ['ASSIGNED', 'Tugas baru'],
                ['REVISION_REQUESTED', 'Perlu revisi'],
                ['APPROVED', 'Disetujui'],
              ] as [FilterType, string][]).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setFilter(value)}
                  className={`rounded-xl border px-3 py-2 text-xs transition ${
                    filter === value
                      ? 'border-[#f3dce8]/25 bg-[#f3dce8]/15 text-[#fff7fa]'
                      : 'border-white/10 bg-white/[0.03] text-white/45 hover:bg-white/[0.07]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="flex min-h-56 items-center justify-center text-[#f3dce8]/70">
              <Loader2 size={25} className="animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center">
              <FileText size={34} className="mx-auto text-white/20" />
              <h2 className="mt-4 font-semibold">Belum ada tugas</h2>
              <p className="mt-2 text-sm text-white/40">
                Tugas terjemahan yang diberikan akan muncul di sini.
              </p>
            </div>
          ) : (
            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              {filtered.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openAssignment(item)}
                  className="rounded-2xl border border-white/[0.08] bg-[#302331]/65 p-4 text-left transition hover:border-[#f3dce8]/20 hover:bg-[#302331]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white/90">
                        {item.chapter.series.title}
                      </p>
                      <p className="mt-1 text-xs text-white/45">
                        Chapter {item.chapter.chapterNumber}
                        {item.chapter.title ? ` · ${item.chapter.title}` : ''}
                      </p>
                    </div>
                    <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] ${statusClass(item.status)}`}>
                      {statusLabel(item.status)}
                    </span>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-white/45">
                    <span>@{item.translator.username}</span>
                    <span>{item.sourceLanguage} → {item.targetLanguage}</span>
                  </div>

                  {item.reviewNote && (
                    <p className="mt-3 line-clamp-2 rounded-xl border border-amber-100/10 bg-amber-100/[0.05] px-3 py-2 text-xs leading-5 text-amber-100/75">
                      Catatan: {item.reviewNote}
                    </p>
                  )}

                  <div className="mt-3 flex items-center justify-between border-t border-white/[0.07] pt-3 text-[11px] text-white/35">
                    <span>
                      {item.submittedAt
                        ? `Dikirim ${formatDate(item.submittedAt)}`
                        : `Diperbarui ${formatDate(item.updatedAt)}`}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#f3dce8]/70">
                      <Eye size={13} />
                      Periksa
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {selected && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-5">
            <section className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-t-3xl border border-[#f3dce8]/15 bg-[#382c39] shadow-2xl sm:rounded-3xl">
              <header className="flex items-start justify-between gap-3 border-b border-white/10 p-4 sm:p-5">
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-[0.2em] text-[#f3dce8]/50">
                    Pemeriksaan terjemahan
                  </p>
                  <h2 className="mt-1 truncate text-lg font-semibold">
                    {selected.chapter.series.title} · Chapter {selected.chapter.chapterNumber}
                  </h2>
                  <p className="mt-1 text-xs text-white/45">
                    Translator: {selected.translator.displayName || selected.translator.username}
                    {' · '}
                    {selected.sourceLanguage} → {selected.targetLanguage}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    detailRequestId.current += 1
                    setDetailLoading(false)
                    setDetailLoadedId(null)
                    setSelected(null)
                  }}
                  aria-label="Tutup pemeriksaan"
                  className="rounded-xl border border-white/10 p-2 text-white/55 hover:bg-white/[0.07]"
                >
                  <X size={18} />
                </button>
              </header>

              <div className="grid min-h-0 flex-1 gap-3 overflow-y-auto p-4 md:grid-cols-2 sm:p-5">
                <article className="min-h-64 rounded-2xl border border-white/[0.08] bg-[#211923]/70 p-4">
                  <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-[#f3dce8]/75">
                    <BookOpen size={15} />
                    Naskah asli
                  </div>
                  <div className="whitespace-pre-wrap break-words text-sm leading-7 text-white/70">
                    {detailLoading
                      ? 'Memuat naskah sumber...'
                      : selected.sourceSnapshot || 'Naskah sumber kosong.'}
                  </div>
                </article>

                <article className="min-h-64 rounded-2xl border border-[#f3dce8]/10 bg-[#4b3947]/65 p-4">
                  <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-[#f3dce8]/75">
                    <Languages size={15} />
                    Hasil terjemahan
                  </div>
                  <div className="whitespace-pre-wrap break-words text-sm leading-7 text-white/85">
                    {detailLoading
                      ? 'Memuat hasil terjemahan...'
                      : selected.translatedContent || 'Translator belum mengisi terjemahan.'}
                  </div>
                </article>
              </div>

              <footer className="border-t border-white/10 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className={`rounded-full border px-3 py-1.5 text-xs ${statusClass(selected.status)}`}>
                    {statusLabel(selected.status)}
                  </span>
                  {selected.status === 'SUBMITTED' && (
                    <span className="text-xs text-white/40">
                      Periksa hasil sebelum menentukan keputusan.
                    </span>
                  )}
                </div>

                {selected.status === 'SUBMITTED' ? (
                  <>
                    <label className="mt-4 flex items-center gap-2 text-xs font-semibold text-white/70">
                      <MessageSquare size={15} />
                      Catatan revisi untuk Translator
                    </label>
                    <textarea
                      value={reviewNote}
                      onChange={(event) => setReviewNote(event.target.value)}
                      maxLength={5000}
                      rows={3}
                      placeholder="Jelaskan bagian yang perlu diperbaiki..."
                      className="mt-2 w-full resize-y rounded-xl border border-white/10 bg-[#211923] p-3 text-sm leading-6 text-white outline-none placeholder:text-white/30 focus:border-[#f3dce8]/30"
                    />
                    <div className="mt-1 text-right text-[10px] text-white/30">
                      {reviewNote.length}/5000
                    </div>

                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => void reviewTranslation('REVISION_REQUESTED')}
                        disabled={reviewing || detailLoading || detailLoadedId !== selected.id || !reviewNote.trim()}
                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-amber-200/20 bg-amber-200/10 px-4 py-3 text-sm font-semibold text-amber-100 transition hover:bg-amber-200/15 disabled:opacity-40"
                      >
                        {reviewing ? <Loader2 size={16} className="animate-spin" /> : <RotateCcw size={16} />}
                        Minta revisi
                      </button>
                      <button
                        type="button"
                        onClick={() => void reviewTranslation('APPROVED')}
                        disabled={reviewing || detailLoading || detailLoadedId !== selected.id}
                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200/20 bg-emerald-200/10 px-4 py-3 text-sm font-semibold text-emerald-100 transition hover:bg-emerald-200/15 disabled:opacity-40"
                      >
                        {reviewing ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                        Setujui terjemahan
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="mt-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
                    <p className="text-xs font-semibold text-white/65">
                      Catatan pemeriksaan
                    </p>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-white/55">
                      {selected.reviewNote || 'Tidak ada catatan pemeriksaan.'}
                    </p>
                    <p className="mt-3 text-xs text-white/35">
                      {selected.status === 'APPROVED'
                        ? 'Terjemahan telah disetujui dan terkunci.'
                        : selected.status === 'REVISION_REQUESTED'
                          ? 'Catatan revisi sudah dikirim kepada Translator.'
                          : 'Tindakan pemeriksaan tersedia setelah Translator mengirim hasil.'}
                    </p>
                  </div>
                )}
              </footer>
            </section>
          </div>
        )}
      </div>
    </main>
  )
}
