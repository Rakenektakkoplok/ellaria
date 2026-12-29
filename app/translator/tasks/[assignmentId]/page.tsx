'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock3,
  Loader2,
  Save,
  Send,
  Languages,
  AlertCircle,
  FileText,
  Type,
  RotateCw,
  RotateCcw,
  Lock,
  RefreshCw,
  MessageSquare,
} from 'lucide-react'

type Assignment = {
  id: string
  sourceLanguage: string
  targetLanguage: string
  sourceSnapshot: string
  translatedContent: string
  status: string
  reviewNote: string | null
  submittedAt?: string | null
  chapter: {
    id: string
    chapterNumber: number
    title: string | null
    series: {
      title: string
      slug: string
    }
  }
}

export default function TranslationEditorPage() {
  const params = useParams()
  const assignmentId = String(params.assignmentId ?? '')

  const [task, setTask] = useState<Assignment | null>(null)
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [showSource, setShowSource] = useState(true)

  const loadTask = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const response = await fetch(
        `/api/translator/tasks/${encodeURIComponent(assignmentId)}`,
        { cache: 'no-store' }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal memuat tugas.')
      }

      setTask(result.data)
      setContent(result.data.translatedContent ?? '')
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memuat tugas.'
      )
    } finally {
      setLoading(false)
    }
  }, [assignmentId])

  useEffect(() => {
    void loadTask()
  }, [loadTask])

  async function saveTranslation(submit: boolean) {
    if (saving || submitting || !task || task.status === 'APPROVED' || task.status === 'SUBMITTED') {
      return
    }

    if (submit && !content.trim()) {
      setError('Isi terjemahan sebelum mengirim tugas.')
      return
    }

    setError('')
    setMessage('')

    if (submit) setSubmitting(true)
    else setSaving(true)

    try {
      const response = await fetch(
        `/api/translator/tasks/${encodeURIComponent(assignmentId)}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            translatedContent: content,
            submit,
          }),
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal menyimpan terjemahan.')
      }

      setTask((current) =>
        current
          ? {
              ...current,
              translatedContent: content,
              status: result.data.status,
              submittedAt: result.data.submittedAt ?? null,
              reviewNote: result.data.reviewNote ?? current.reviewNote,
            }
          : current
      )

      setMessage(result.message || 'Perubahan berhasil disimpan.')
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyimpan terjemahan.'
      )
    } finally {
      setSaving(false)
      setSubmitting(false)
    }
  }

  const isDirty = Boolean(task && content !== task.translatedContent)

  useEffect(() => {
    if (!isDirty || task?.status === 'APPROVED' || task?.status === 'SUBMITTED') return

    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', warnBeforeLeaving)
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving)
  }, [isDirty, task?.status])

  useEffect(() => {
    const handleSaveShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        if (!saving && !submitting) {
          void saveTranslation(false)
        }
      }
    }

    window.addEventListener('keydown', handleSaveShortcut)
    return () => window.removeEventListener('keydown', handleSaveShortcut)
  }, [content, task?.status, saving, submitting])

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#172536] text-white">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="animate-spin text-[#DCE7F2]" size={28} />
          <p className="text-xs text-white/40">
            Memuat ruang penerjemahan...
          </p>
        </div>
      </main>
    )
  }

  if (!task) {
    return (
      <main className="min-h-screen bg-[#172536] px-3 py-8 text-white">
        <div className="mx-auto max-w-lg rounded-2xl border border-white/10 bg-[#1B2A3D]/80 p-4 text-center shadow-md backdrop-blur-md">
          <AlertCircle className="mx-auto mb-4 text-red-200" size={30} />
          <h1 className="text-xl font-semibold">Tugas tidak tersedia</h1>
          <p className="mt-2 text-sm text-white/45">{error}</p>
          <Link
            href="/translator"
            className="mt-6 inline-flex rounded-xl border border-[#DCE7F2]/20 bg-[#DCE7F2]/10 px-4 py-3 text-sm font-semibold text-[#fff7fa] transition hover:bg-[#DCE7F2]/15"
          >
            Kembali ke Translator Studio
          </Link>
        </div>
      </main>
    )
  }

  const wordCount = content.trim()
    ? content.trim().split(/\s+/u).length
    : 0

  const sourceWordCount = task.sourceSnapshot.trim()
    ? task.sourceSnapshot.trim().split(/\s+/u).length
    : 0

  const isApproved = task.status === 'APPROVED'
  const isSubmitted = task.status === 'SUBMITTED'
  const isRevisionRequested = task.status === 'REVISION_REQUESTED'
  const isLocked = isApproved || isSubmitted
  const isBusy = saving || submitting

  const statusLabel = isApproved
    ? 'Terjemahan disetujui'
    : isSubmitted
      ? 'Menunggu pemeriksaan Creator'
      : isRevisionRequested
        ? 'Perlu revisi'
        : task.status === 'IN_PROGRESS'
          ? 'Sedang dikerjakan'
          : 'Tugas baru'

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#172536] px-3 pb-24 pt-4 text-white sm:px-5 sm:pt-5">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-40 top-24 h-96 w-96 rounded-full bg-[#B8CDE2]/[0.055] blur-3xl" />
        <div className="absolute -right-40 bottom-0 h-96 w-96 rounded-full bg-[#B8CDE2]/[0.055] blur-3xl" />
      </div>

      <div className="relative mx-auto max-w-7xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/translator"
            className="inline-flex items-center gap-2 text-sm text-white/55 transition hover:text-[#DCE7F2]"
          >
            <ArrowLeft size={17} />
            Translator Studio
          </Link>

          <button
            type="button"
            onClick={() => void loadTask()}
            disabled={loading || isBusy}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.045] px-3 py-2 text-xs text-white/65 transition hover:bg-white/[0.08] disabled:opacity-40"
          >
            <RotateCw size={14} />
            Muat ulang
          </button>
        </div>

        <header className="overflow-hidden rounded-2xl border border-[#DCE7F2]/[0.12] bg-gradient-to-br from-[#493747]/90 via-[#1B2A3D]/95 to-[#172536] p-5 shadow-[0_20px_65px_rgba(0,0,0,0.2)] backdrop-blur-2xl sm:p-7">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#DCE7F2]/80">
            <Languages size={15} />
            {task.sourceLanguage} → {task.targetLanguage}
            <span className="mx-1 h-1 w-1 rounded-full bg-white/30" />
            Novel
          </div>

          <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
            {task.chapter.series.title}
          </h1>

          <p className="mt-2 text-sm text-white/50">
            Chapter {task.chapter.chapterNumber}
            {task.chapter.title ? ` · ${task.chapter.title}` : ''}
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs ${
                isApproved
                  ? 'border-emerald-100/20 bg-emerald-100/10 text-emerald-100'
                  : isRevisionRequested
                    ? 'border-amber-100/20 bg-amber-100/10 text-amber-100'
                    : isSubmitted
                      ? 'border-[#DCE7F2]/20 bg-[#DCE7F2]/10 text-[#DCE7F2]'
                      : task.status === 'IN_PROGRESS'
                        ? 'border-[#DCE7F2]/20 bg-[#DCE7F2]/10 text-[#DCE7F2]'
                        : 'border-white/15 bg-white/[0.06] text-white/65'
              }`}
            >
              {isApproved ? (
                <CheckCircle2 size={13} />
              ) : isRevisionRequested ? (
                <RotateCcw size={13} />
              ) : isLocked ? (
                <Lock size={13} />
              ) : (
                <Clock3 size={13} />
              )}
              {statusLabel}
            </span>

            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-xs text-white/55">
              <FileText size={13} />
              {sourceWordCount.toLocaleString('id-ID')} kata sumber
            </span>
          </div>
        </header>

        {isRevisionRequested && (
          <section className="mt-4 rounded-2xl border border-amber-200/20 bg-amber-200/[0.07] p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <MessageSquare
                size={20}
                className="mt-0.5 shrink-0 text-amber-100"
              />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-amber-50">
                  Catatan revisi dari Creator
                </p>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-amber-50/80">
                  {task.reviewNote || 'Creator belum memberikan catatan.'}
                </p>
                <p className="mt-3 text-xs text-amber-50/45">
                  Perbaiki terjemahan sesuai arahan, simpan draft, lalu kirim ulang.
                </p>
              </div>
            </div>
          </section>
        )}

        {isSubmitted && (
          <div className="mt-4 flex items-start gap-3 rounded-2xl border border-[#d9a0bd]/20 bg-[#d9a0bd]/[0.07] p-4 text-[#fff7fa]">
            <Clock3 size={19} className="mt-0.5 shrink-0 text-[#DCE7F2]" />
            <div>
              <p className="text-sm font-semibold">
                Terjemahan sedang diperiksa
              </p>
              <p className="mt-1 text-xs leading-6 text-[#fff7fa]/65">
                Hasil sudah dikirim kepada Creator. Editor dikunci sementara
                sampai Creator menyetujui atau meminta revisi.
              </p>
            </div>
          </div>
        )}

        {isApproved && (
          <div className="mt-4 flex items-start gap-3 rounded-2xl border border-emerald-200/20 bg-emerald-200/[0.07] p-4 text-emerald-50">
            <Lock size={19} className="mt-0.5 shrink-0 text-emerald-100" />
            <div>
              <p className="text-sm font-semibold">
                Terjemahan disetujui dan terkunci
              </p>
              <p className="mt-1 text-xs leading-6 text-emerald-50/65">
                Creator telah menyetujui hasil terjemahan ini.
                Konten hanya dapat dilihat dan tidak bisa diubah lagi.
              </p>
            </div>
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-red-200/15 bg-red-300/[0.07] p-4 text-sm text-red-100">
            <AlertCircle size={17} className="shrink-0" />
            {error}
          </div>
        )}

        {message && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200/15 bg-emerald-300/[0.07] p-4 text-sm text-emerald-100">
            <CheckCircle2 size={17} className="shrink-0" />
            {message}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Ruang penerjemahan</h2>
            <p className="mt-1 text-xs text-white/45">
              Naskah asli hanya untuk referensi. Hasil terjemahan tersimpan terpisah.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowSource((value) => !value)}
            className="rounded-xl border border-white/10 bg-white/[0.045] px-3 py-2 text-xs font-medium text-white/65 transition hover:bg-white/[0.08]"
          >
            {showSource ? 'Sembunyikan naskah asli' : 'Tampilkan naskah asli'}
          </button>
        </div>

        <div className={`mt-4 grid items-start gap-4 ${showSource ? 'lg:grid-cols-2' : 'grid-cols-1'}`}>
          {showSource && (
            <section className="overflow-hidden rounded-2xl border border-white/[0.09] bg-[#172536]/75 shadow-[0_14px_45px_rgba(0,0,0,0.12)] backdrop-blur-xl">
              <div className="border-b border-white/[0.08] bg-white/[0.025] px-5 py-4">
                <div className="flex items-center gap-2">
                  <BookOpen size={17} className="text-[#DCE7F2]/75" />
                  <h3 className="font-semibold">Naskah asli</h3>
                </div>
                <p className="mt-1 text-xs text-white/40">
                  {task.sourceLanguage} · Hanya untuk dibaca
                </p>
              </div>

              <div className="max-h-[70vh] min-h-[420px] overflow-y-auto whitespace-pre-wrap px-5 py-5 text-sm leading-7 text-white/70">
                {task.sourceSnapshot || 'Naskah sumber tidak tersedia.'}
              </div>
            </section>
          )}

          <section className="overflow-hidden rounded-2xl border border-[#DCE7F2]/[0.13] bg-[#172536]/85 shadow-[0_14px_45px_rgba(0,0,0,0.16)] backdrop-blur-xl">
            <div className="border-b border-white/[0.08] bg-[#DCE7F2]/[0.035] px-5 py-4">
              <div className="flex items-center gap-2">
                <Languages size={17} className="text-[#DCE7F2]/80" />
                <h3 className="font-semibold">Hasil terjemahan</h3>
                {isLocked && (
                  <span className="ml-auto inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2 py-1 text-[10px] text-white/45">
                    <Lock size={11} />
                    Terkunci
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-white/40">
                {task.targetLanguage} · Draft tersimpan terpisah
              </p>
            </div>

            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              maxLength={300000}
              readOnly={isLocked}
              placeholder={
                isLocked
                  ? 'Terjemahan ini sedang dikunci.'
                  : 'Mulai tulis hasil terjemahan di sini...'
              }
              spellCheck
              className={`min-h-[60vh] w-full resize-y bg-transparent px-5 py-5 text-sm leading-7 text-white outline-none placeholder:text-white/25 ${
                isLocked
                  ? 'cursor-not-allowed opacity-75'
                  : 'focus:bg-white/[0.01]'
              }`}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] px-5 py-4">
              <div className="flex items-center gap-2 text-xs text-white/40">
                <Type size={14} />
                {wordCount.toLocaleString('id-ID')} kata
                <span className="text-white/20">·</span>
                {content.length.toLocaleString('id-ID')} karakter
              </div>

              {!isLocked ? (
                <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                  <button
                    type="button"
                    onClick={() => void saveTranslation(false)}
                    disabled={isBusy}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.045] px-4 py-3 text-sm font-semibold text-white/75 transition hover:bg-white/[0.08] disabled:opacity-40 sm:flex-none"
                  >
                    {saving ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <Save size={16} />
                    )}
                    Simpan draft
                  </button>

                  <button
                    type="button"
                    onClick={() => void saveTranslation(true)}
                    disabled={isBusy || !content.trim()}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#DCE7F2]/20 bg-[#DCE7F2]/15 px-4 py-3 text-sm font-semibold text-[#fff7fa] transition hover:bg-[#DCE7F2]/20 disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none"
                  >
                    {submitting ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : isRevisionRequested ? (
                      <RefreshCw size={16} />
                    ) : (
                      <Send size={16} />
                    )}
                    {isRevisionRequested ? 'Kirim ulang revisi' : 'Kirim terjemahan'}
                  </button>
                </div>
              ) : (
                <span className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-xs text-white/45">
                  <Lock size={14} />
                  {isApproved
                    ? 'Terjemahan telah disetujui'
                    : 'Menunggu pemeriksaan'}
                </span>
              )}
            </div>
          </section>
        </div>

        <div className="mt-5 flex items-start gap-3 rounded-xl border border-white/[0.07] bg-white/[0.025] px-4 py-3">
          <FileText size={16} className="mt-0.5 shrink-0 text-[#DCE7F2]/50" />
          <p className="text-xs leading-6 text-white/40">
            Mengirim terjemahan tidak langsung menerbitkan chapter.
            Naskah Creator tetap aman dan tidak ditimpa oleh hasil terjemahan.
            Hasil akan menunggu pemeriksaan Creator.
          </p>
        </div>
      </div>
    </main>
  )
}
