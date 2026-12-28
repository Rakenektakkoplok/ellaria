
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  RefreshCw,
  Search,
  ShieldCheck,
  MessageSquare,
  FileText,
  CheckCircle2,
  XCircle,
  Eye,
  EyeOff,
} from 'lucide-react'

type ReportStatus = 'PENDING' | 'REVIEWED' | 'RESOLVED' | 'REJECTED' | string
type ActionStatus = 'REVIEWED' | 'RESOLVED' | 'REJECTED'
type CommentAction = 'HIDE_COMMENT' | 'UNHIDE_COMMENT'
type StoryAction = 'ARCHIVE_STORY' | 'RESTORE_STORY'
type UserAction = 'SUSPEND_ACCOUNT' | 'RESTORE_ACCOUNT'
type PostCommentAction = 'DELETE_POST_COMMENT'
type ProcessingAction = ActionStatus | CommentAction | StoryAction | UserAction | PostCommentAction

type ReportItem = {
  id: string
  reportType: 'REPORT' | 'COMMENT_REPORT'
  targetType: string
  targetId: string
  reason: string
  details?: string | null
  status: ReportStatus
  createdAt: string
  resolvedBy: string | null
  resolvedAt: string | null
  reporter: {
    id: string
    username: string
    avatar: string | null
  }
  target: null | {
    id: string
    content: string
    isHidden: boolean
    author: {
      id: string
      username: string
      avatar: string | null
    } | null
    series: { id: string; title: string; slug: string } | null
    chapter: { id: string; chapterNumber: number; title: string | null } | null
  }
}

type FeedbackState = {
  type: 'success' | 'error'
  message: string
} | null

type ProcessingActionState = {
  reportKey: string
  action: ProcessingAction
} | null

const filters = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'REVIEWED', label: 'Ditinjau' },
  { value: 'RESOLVED', label: 'Selesai' },
  { value: 'REJECTED', label: 'Ditolak' },
  { value: 'ALL', label: 'Semua' },
]

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    PENDING: 'Pending',
    REVIEWED: 'Ditinjau',
    RESOLVED: 'Selesai',
    REJECTED: 'Ditolak',
  }

  return labels[status] || status
}

function statusClass(status: string) {
  if (status === 'PENDING') return 'border-amber-400/20 bg-amber-400/10 text-amber-200'
  if (status === 'RESOLVED') return 'border-emerald-400/20 bg-emerald-400/10 text-emerald-200'
  if (status === 'REJECTED') return 'border-red-400/20 bg-red-400/10 text-red-200'
  return 'border-rose-400/20 bg-rose-400/10 text-rose-200'
}

export default function ModeratorReportsPage() {
  const [reports, setReports] = useState<ReportItem[]>([])
  const [status, setStatus] = useState('PENDING')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState('')
  const [lastUpdated, setLastUpdated] = useState('')
  const [processingAction, setProcessingAction] = useState<ProcessingActionState>(null)
  const [feedback, setFeedback] = useState<FeedbackState>(null)

  const loadReports = useCallback(async (selectedStatus = status, nextPage = 1, append = false) => {
    if (append) setLoadingMore(true)
    else setLoading(true)
    setError('')

    try {
      const response = await fetch(
        `/api/moderator/reports?status=${encodeURIComponent(selectedStatus)}&limit=50&page=${nextPage}`,
        { cache: 'no-store' }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal mengambil laporan.')
      }

      const incoming = Array.isArray(data.reports) ? data.reports : []
      setReports((current) => append ? [...current, ...incoming] : incoming)
      setPage(nextPage)
      setHasMore(Boolean(data.hasMore))
      setLastUpdated(
        new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        })
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat mengambil laporan.'
      )
      if (!append) {
        setReports([])
        setHasMore(false)
        setPage(1)
      }
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [status])

  useEffect(() => {
    loadReports(status)
  }, [status, loadReports])

  const handleAction = useCallback(
    async (report: ReportItem, action: ProcessingAction) => {
      const key = `${report.reportType}-${report.id}`

      if (processingAction) return

      setProcessingAction({ reportKey: key, action })
      setFeedback(null)

      try {
        const isCommentAction =
          action === 'HIDE_COMMENT' || action === 'UNHIDE_COMMENT' || action === 'DELETE_POST_COMMENT'

        const response = await fetch('/api/moderator/reports', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            id: report.id,
            reportType: report.reportType,
            ...(isCommentAction
              ? { action }
              : { status: action }),
          }),
        })

        const data = await response.json()

        if (!response.ok || !data.success) {
          throw new Error(data.message || 'Gagal memproses laporan.')
        }

        setFeedback({
          type: 'success',
          message: data.message || 'Tindakan berhasil dilakukan.',
        })

        await loadReports(status)
      } catch (err) {
        setFeedback({
          type: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Terjadi kesalahan saat memproses laporan.',
        })
      } finally {
        setProcessingAction(null)
      }
    },
    [processingAction, loadReports, status]
  )

  const visibleReports = useMemo(() => {
    const query = search.trim().toLowerCase()

    if (!query) return reports

    return reports.filter((report) =>
      [
        report.reason,
        report.reporter?.username,
        report.target?.author?.username,
        report.target?.content,
        report.target?.series?.title,
        report.targetType,
        report.targetId,
      ].some((value) =>
        String(value || '').toLowerCase().includes(query)
      )
    )
  }, [reports, search])

  return (
    <main className="min-h-screen bg-[#241d27] px-3 pb-24 pt-4 text-white sm:px-5 sm:pt-6">
      <div className="mx-auto max-w-6xl">
        <Link
          href="/moderator"
          className="mb-5 inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white/65 transition hover:border-rose-200/25 hover:bg-white/[0.07] hover:text-white"
        >
          Kembali ke Moderator Panel
        </Link>

        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D9C8D8]">
              Ellaria Control
            </p>

            <h1 className="mt-1 flex items-center gap-2 font-[Cambria,Georgia,serif] text-xl font-bold sm:text-2xl">
              <ShieldCheck className="h-7 w-7 text-[#E8DDE8]" />
              Pusat Laporan
            </h1>

            <p className="mt-2 text-sm text-white/45">
              Pantau dan proses laporan akun, postingan, Story, komentar, dan konten Ellaria.
            </p>
          </div>

          <button
            type="button"
            onClick={() => loadReports(status)}
            disabled={loading || Boolean(processingAction)}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-2.5 text-sm text-white/75 transition hover:bg-white/10 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Muat ulang
          </button>
        </div>

        <section className="mb-4 rounded-xl border border-[#D9C8D8]/15 bg-[#D9C8D8]/[0.045] p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-medium text-white/80">
              <AlertTriangle className="h-4 w-4 text-[#D9C8D8]" />
              {visibleReports.length} laporan ditampilkan
            </div>

            <p className="text-xs text-white/35">
              {lastUpdated ? `Diperbarui pukul ${lastUpdated}` : 'Belum diperbarui'}
            </p>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {filters.map((filter) => (
              <button
                key={filter.value}
                type="button"
                onClick={() => { setReports([]); setPage(1); setHasMore(false); setStatus(filter.value) }}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  status === filter.value
                    ? 'border-[#D9C8D8]/35 bg-[#D9C8D8]/15 text-[#E8DDE8]'
                    : 'border-white/10 bg-black/10 text-white/50 hover:bg-white/[0.07] hover:text-white/80'
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>

          <div className="relative mt-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />

            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari alasan, pelapor, konten, atau ID..."
              className="w-full rounded-xl border border-white/10 bg-black/20 py-3 pl-10 pr-4 text-sm text-white outline-none transition placeholder:text-white/25 focus:border-[#D9C8D8]/50"
            />
          </div>
        </section>

        {feedback && (
          <div
            role="status"
            className={`mb-5 flex items-center justify-between gap-3 rounded-xl border p-4 text-sm ${
              feedback.type === 'success'
                ? 'border-emerald-400/20 bg-emerald-400/[0.08] text-emerald-200'
                : 'border-red-400/20 bg-red-400/[0.08] text-red-200'
            }`}
          >
            <span>{feedback.message}</span>

            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs opacity-75 transition hover:opacity-100"
            >
              Tutup
            </button>
          </div>
        )}

        {error && (
          <div className="mb-5 rounded-xl border border-red-400/20 bg-red-400/[0.07] p-4 text-sm text-red-200">
            {error}
            <button
              type="button"
              onClick={() => loadReports(status)}
              className="ml-2 underline underline-offset-2"
            >
              Coba lagi
            </button>
          </div>
        )}

        {loading ? (
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-10 text-center text-sm text-white/45">
            <RefreshCw className="mx-auto mb-3 h-5 w-5 animate-spin" />
            Memuat laporan...
          </div>
        ) : visibleReports.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-5 py-12 text-center">
            <ShieldCheck className="mx-auto mb-3 h-8 w-8 text-white/20" />
            <p className="font-medium text-white/70">Tidak ada laporan</p>
            <p className="mt-1 text-sm text-white/35">
              Belum ada laporan pada filter yang dipilih.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleReports.map((report) => {
              const reportKey = `${report.reportType}-${report.id}`
              const isThisReportProcessing =
                processingAction?.reportKey === reportKey

              const isReviewingThis =
                isThisReportProcessing && processingAction.action === 'REVIEWED'

              const isResolvingThis =
                isThisReportProcessing && processingAction.action === 'RESOLVED'

              const isRejectingThis =
                isThisReportProcessing && processingAction.action === 'REJECTED'

              const isHidingThis =
                isThisReportProcessing && processingAction.action === 'HIDE_COMMENT'

              const isUnhidingThis =
                isThisReportProcessing && processingAction.action === 'UNHIDE_COMMENT'
              const isArchivingStory = isThisReportProcessing && processingAction.action === 'ARCHIVE_STORY'
              const isRestoringStory = isThisReportProcessing && processingAction.action === 'RESTORE_STORY'
              const isSuspendingAccount = isThisReportProcessing && processingAction.action === 'SUSPEND_ACCOUNT'
              const isRestoringAccount = isThisReportProcessing && processingAction.action === 'RESTORE_ACCOUNT'
              const isDeletingPostComment = isThisReportProcessing && processingAction.action === 'DELETE_POST_COMMENT'

              return (
                <article
                  key={reportKey}
                  className="rounded-xl border border-[#D9C8D8]/15 bg-[#D9C8D8]/[0.035] p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-white/65">
                        {report.reportType === 'COMMENT_REPORT' ? (
                          <MessageSquare className="h-3.5 w-3.5" />
                        ) : (
                          <FileText className="h-3.5 w-3.5" />
                        )}

                        {report.reportType === 'COMMENT_REPORT'
                          ? 'Laporan Komentar'
                          : `Laporan ${{ USER: 'Akun', STORY: 'Story', POST: 'Postingan', POST_COMMENT: 'Komentar Postingan', SERIES: 'Karya', COMMENT: 'Komentar' }[report.targetType] || report.targetType}`}
                      </span>

                      <span
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${statusClass(report.status)}`}
                      >
                        {statusLabel(report.status)}
                      </span>
                    </div>

                    <time className="text-xs text-white/35">
                      {new Date(report.createdAt).toLocaleString('id-ID', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </time>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-white/35">
                        Dilaporkan oleh
                      </p>

                      <p className="mt-1 text-sm font-medium text-white/80">
                        @{report.reporter?.username || 'akun tidak tersedia'}
                      </p>
                    </div>

                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-white/35">
                        Target laporan
                      </p>

                      <p className="mt-1 break-all text-sm text-white/70">
                        {report.target?.author?.username
                          ? `${report.targetType === 'USER' ? 'Akun' : report.targetType === 'STORY' ? 'Story' : report.targetType === 'POST' ? 'Postingan' : report.targetType === 'POST_COMMENT' ? 'Komentar Postingan' : report.targetType === 'SERIES' ? 'Karya' : 'Komentar'} @${report.target.author.username}`
                          : report.targetType}
                        {' · '}
                        {report.targetId}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 rounded-xl border border-white/[0.07] bg-black/20 p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D9C8D8]/65">
                      Alasan laporan
                    </p>

                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-white/75">
                      {report.reason}
                    </p>
                  </div>

                  {report.details && (
                    <div className="mt-3 rounded-xl border border-white/[0.07] bg-black/15 p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-white/40">
                        Keterangan pelapor
                      </p>
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-white/70">
                        {report.details}
                      </p>
                    </div>
                  )}

                  {report.target && (
                    <div className="mt-3 rounded-xl border border-white/[0.07] bg-white/[0.025] p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-white/35">
                        {report.targetType === 'USER' ? 'Detail Akun' : report.targetType === 'STORY' ? 'Detail Story' : report.targetType === 'POST' ? 'Detail Postingan' : report.targetType === 'POST_COMMENT' ? 'Detail Komentar Postingan' : report.targetType === 'SERIES' ? 'Detail Karya' : 'Isi komentar'}
                      </p>

                      <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-white/70">
                        {report.target.content}
                      </p>

                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-white/35">
                        {report.target.series && (
                          <span>Komik: {report.target.series.title}</span>
                        )}

                        {report.target.chapter && (
                          <span>
                            Bab: {report.target.chapter.chapterNumber}
                            {report.target.chapter.title
                              ? ` - ${report.target.chapter.title}`
                              : ''}
                          </span>
                        )}

                        {report.target.isHidden && (
                          <span className="text-amber-200">
                            {report.targetType === 'STORY' ? 'Story sudah diarsipkan' : report.targetType === 'USER' ? 'Akun sedang dibatasi' : 'Komentar sudah disembunyikan'}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-3.5">
                    <p className="break-all text-[10px] text-white/25">
                      ID laporan: {report.id}
                    </p>

                    <div className="flex flex-wrap items-center gap-2">
                      {report.reportType === 'REPORT' && report.targetType === 'USER' && report.target && (
                        <button
                          type="button"
                          disabled={Boolean(processingAction)}
                          onClick={() => {
                            const action = report.target!.isHidden ? 'RESTORE_ACCOUNT' : 'SUSPEND_ACCOUNT'
                            if (action === 'SUSPEND_ACCOUNT' && !window.confirm('Batasi akses akun ini? Pengguna tidak dapat menggunakan akun selama pembatasan aktif.')) return
                            void handleAction(report, action)
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-orange-400/25 bg-orange-400/10 px-3 py-2 text-xs font-semibold text-orange-200 transition hover:bg-orange-400/20 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          {report.target.isHidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                          {isSuspendingAccount ? 'Membatasi...' : isRestoringAccount ? 'Memulihkan...' : report.target.isHidden ? 'Pulihkan Akun' : 'Batasi Akun'}
                        </button>
                      )}

                      {report.reportType === 'REPORT' && report.targetType === 'STORY' && report.target && (
                        <button
                          type="button"
                          disabled={Boolean(processingAction)}
                          onClick={() => handleAction(report, report.target!.isHidden ? 'RESTORE_STORY' : 'ARCHIVE_STORY')}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-orange-400/25 bg-orange-400/10 px-3 py-2 text-xs font-semibold text-orange-200 transition hover:bg-orange-400/20 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          {report.target.isHidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                          {isArchivingStory ? 'Mengarsipkan...' : isRestoringStory ? 'Memulihkan...' : report.target.isHidden ? 'Pulihkan Story' : 'Arsipkan Story'}
                        </button>
                      )}

                      {report.reportType === 'REPORT' && report.targetType === 'POST_COMMENT' && report.target && (
                        <button
                          type="button"
                          disabled={Boolean(processingAction)}
                          onClick={() => {
                            if (!window.confirm('Hapus komentar postingan ini? Tindakan ini tidak dapat dibatalkan.')) return
                            void handleAction(report, 'DELETE_POST_COMMENT')
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-red-400/25 bg-red-400/10 px-3 py-2 text-xs font-semibold text-red-200 transition hover:bg-red-400/20 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <EyeOff className="h-3.5 w-3.5" />
                          {isDeletingPostComment ? 'Menghapus...' : 'Hapus Komentar'}
                        </button>
                      )}

                      {report.reportType === 'COMMENT_REPORT' && report.target && (
                        <button
                          type="button"
                          disabled={Boolean(processingAction)}
                          onClick={() =>
                            handleAction(
                              report,
                              report.target!.isHidden
                                ? 'UNHIDE_COMMENT'
                                : 'HIDE_COMMENT'
                            )
                          }
                          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                            report.target.isHidden
                              ? 'border-amber-400/25 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20'
                              : 'border-orange-400/25 bg-orange-400/10 text-orange-200 hover:bg-orange-400/20'
                          }`}
                        >
                          {report.target.isHidden ? (
                            <Eye className="h-3.5 w-3.5" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" />
                          )}

                          {isHidingThis
                            ? 'Menyembunyikan...'
                            : isUnhidingThis
                              ? 'Menampilkan...'
                              : report.target.isHidden
                                ? 'Tampilkan Komentar'
                                : 'Sembunyikan Komentar'}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={Boolean(processingAction) || report.status === 'REVIEWED'}
                        onClick={() => handleAction(report, 'REVIEWED')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/25 bg-rose-400/10 px-3 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-400/20 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {isReviewingThis ? 'Memproses...' : 'Tandai Ditinjau'}
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(processingAction) || report.status === 'RESOLVED'}
                        onClick={() => handleAction(report, 'RESOLVED')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-3 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-400/20 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {isResolvingThis ? 'Memproses...' : 'Selesaikan'}
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(processingAction) || report.status === 'REJECTED'}
                        onClick={() => handleAction(report, 'REJECTED')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-400/25 bg-red-400/10 px-3 py-2 text-xs font-semibold text-red-200 transition hover:bg-red-400/20 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        {isRejectingThis ? 'Memproses...' : 'Tolak Laporan'}
                      </button>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}

        {!loading && hasMore && (
          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={() => void loadReports(status, page + 1, true)}
              disabled={loadingMore || Boolean(processingAction)}
              className="rounded-xl border border-white/10 bg-white/[0.05] px-5 py-3 text-sm font-medium text-white/75 transition hover:bg-white/10 disabled:opacity-50"
            >
              {loadingMore ? 'Memuat laporan...' : 'Muat lebih banyak'}
            </button>
          </div>
        )}
      </div>
    </main>
  )
}
