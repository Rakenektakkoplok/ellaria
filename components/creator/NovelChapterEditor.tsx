'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Eye,
  FileText,
  Loader2,
  Save,
  Type,
  Pencil,
  AlertCircle,
  Languages,
  Send,

} from 'lucide-react'

type Props = {
  seriesId: string
  chapterId: string
  chapterNumber: number
  title?: string | null
  isPublished: boolean
}

type Translator = {
  id: string
  username: string
  displayName: string | null
  avatar: string | null
  translatorProfile: {
    displayName: string | null
    languages: string[]
  } | null
}

export default function NovelChapterEditor({
  seriesId,
  chapterId,
  chapterNumber,
  title,
  isPublished,
}: Props) {
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [preview, setPreview] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [savedContent, setSavedContent] = useState('')

  const [translators, setTranslators] = useState<Translator[]>([])
  const [loadingTranslators, setLoadingTranslators] = useState(false)
  const [translatorId, setTranslatorId] = useState('')
  const [sourceLanguage, setSourceLanguage] = useState('Indonesian')
  const [targetLanguage, setTargetLanguage] = useState('English')
  const [assigning, setAssigning] = useState(false)
  const [assignmentMessage, setAssignmentMessage] = useState('')
  const [assignmentError, setAssignmentError] = useState('')

  const wordCount = useMemo(() => {
    const trimmed = content.trim()
    return trimmed ? trimmed.split(/\s+/u).length : 0
  }, [content])

  const characterCount = content.length
  const isDirty = content !== savedContent

  useEffect(() => {
    const controller = new AbortController()

    async function loadContent() {
      setLoading(true)
      setError('')

      try {
        const response = await fetch(
          `/api/creator/chapters/${encodeURIComponent(chapterId)}/content`,
          {
            cache: 'no-store',
            signal: controller.signal,
          }
        )

        const result = await response.json()

        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Gagal memuat isi Novel.')
        }

        const saved = String(result.data?.content ?? '')
        setContent(saved)
        setSavedContent(saved)
      } catch (cause) {
        if (
          cause instanceof Error &&
          cause.name === 'AbortError'
        ) return

        setError(
          cause instanceof Error
            ? cause.message
            : 'Gagal memuat isi Novel.'
        )
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    if (chapterId) void loadContent()

    return () => controller.abort()
  }, [chapterId])

  async function loadTranslators() {
    setLoadingTranslators(true)
    setAssignmentError('')

    try {
      const response = await fetch('/api/creator/translators', {
        cache: 'no-store',
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal memuat Translator.')
      }

      setTranslators(result.data ?? [])
    } catch (cause) {
      setAssignmentError(
        cause instanceof Error
          ? cause.message
          : 'Gagal memuat Translator.'
      )
    } finally {
      setLoadingTranslators(false)
    }
  }

  async function saveContent() {
    if (saving || !isDirty) return

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      const response = await fetch(
        `/api/creator/chapters/${encodeURIComponent(chapterId)}/content`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content }),
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal menyimpan isi Novel.')
      }

      setSavedContent(content)
      setSuccess('Perubahan berhasil disimpan.')
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Gagal menyimpan isi Novel.'
      )
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    if (!isDirty) return

    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', warnBeforeLeaving)
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving)
  }, [isDirty])

  useEffect(() => {
    const handleSaveShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void saveContent()
      }
    }

    window.addEventListener('keydown', handleSaveShortcut)
    return () => window.removeEventListener('keydown', handleSaveShortcut)
  }, [content, savedContent, saving])

  async function assignTranslator() {
    if (!savedContent.trim() || isDirty) {
      setAssignmentError(
        'Simpan naskah terlebih dahulu sebelum memberikan tugas.'
      )
      return
    }

    if (!translatorId) {
      setAssignmentError('Pilih Translator terlebih dahulu.')
      return
    }

    setAssigning(true)
    setAssignmentError('')
    setAssignmentMessage('')

    try {
      const response = await fetch(
        `/api/creator/chapters/${encodeURIComponent(chapterId)}/translations`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            translatorId,
            sourceLanguage,
            targetLanguage,
          }),
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal memberikan tugas.')
      }

      setAssignmentMessage(result.message)
    } catch (cause) {
      setAssignmentError(
        cause instanceof Error
          ? cause.message
          : 'Gagal memberikan tugas.'
      )
    } finally {
      setAssigning(false)
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-[70vh] items-center justify-center bg-[#1B2A3D] text-white">
        <Loader2 size={26} className="animate-spin text-[#d9a0bd]" />
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#1B2A3D] px-3 pb-28 pt-5 text-white sm:px-5 md:pb-12">
      <div className="mx-auto max-w-5xl">
        <Link
          href={`/create/${seriesId}`}
          className="mb-5 inline-flex items-center gap-2 text-sm text-white/55 transition hover:text-[#DCE7F2]"
        >
          <ArrowLeft size={17} />
          Kembali ke Series
        </Link>

        <header className="mb-6 overflow-hidden rounded-3xl border border-[#DCE7F2]/10 bg-gradient-to-br from-[#493747]/90 via-[#4b3947]/95 to-[#302331] p-5 shadow-xl sm:p-7">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d9a0bd]/20 bg-[#d9a0bd]/10 px-3 py-1 text-xs font-medium text-[#DCE7F2]">
              <BookOpen size={13} />
              Novel Studio
            </span>

            <span className={`rounded-full px-3 py-1 text-xs ${
              isPublished
                ? 'bg-emerald-300/10 text-emerald-200'
                : 'bg-amber-300/10 text-amber-200'
            }`}>
              {isPublished ? 'Published' : 'Draft'}
            </span>
          </div>

          <h1 className="mt-4 font-['DM_Serif_Display'] text-2xl font-semibold sm:text-3xl">
            Chapter {chapterNumber}
          </h1>

          <p className="mt-1 text-sm text-white/50">
            {title || 'Tanpa judul'}
          </p>

          <p className="mt-4 max-w-2xl text-sm leading-6 text-white/55">
            Kelola naskah Novel dan berikan pekerjaan penerjemahan kepada
            Translator tanpa mengubah naskah asli.
          </p>
        </header>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200/15 bg-red-300/[0.07] p-3 text-sm text-red-100">
            <AlertCircle size={17} className="mt-0.5 shrink-0" />
            {error}
          </div>
        )}

        {success && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200/15 bg-emerald-300/[0.07] p-3 text-sm text-emerald-100">
            <CheckCircle2 size={17} className="mt-0.5 shrink-0" />
            {success}
          </div>
        )}

        <section className="overflow-hidden rounded-3xl border border-[#DCE7F2]/10 bg-[#4b3947]/70 shadow-xl backdrop-blur-xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-white/80">
              {preview
                ? <Eye size={17} className="text-[#DCE7F2]" />
                : <Pencil size={17} className="text-[#DCE7F2]" />}
              {preview ? 'Pratinjau cerita' : 'Editor cerita'}
            </div>

            <button
              type="button"
              onClick={() => setPreview((value) => !value)}
              className="inline-flex items-center gap-2 rounded-lg border border-[#DCE7F2]/15 bg-[#DCE7F2]/[0.06] px-3 py-2 text-xs font-medium text-[#DCE7F2] transition hover:bg-[#DCE7F2]/[0.12]"
            >
              {preview ? <Pencil size={14} /> : <Eye size={14} />}
              {preview ? 'Kembali Edit' : 'Pratinjau'}
            </button>
          </div>

          {preview ? (
            <article className="min-h-[420px] px-5 py-8 sm:px-10 sm:py-10">
              <div className="mx-auto max-w-2xl">
                <p className="mb-6 text-center text-xs font-semibold uppercase tracking-[0.2em] text-[#DCE7F2]/50">
                  ELLARIA
                </p>

                <h2 className="mb-8 text-center font-['DM_Serif_Display'] text-2xl font-semibold">
                  {title || `Chapter ${chapterNumber}`}
                </h2>

                {content.trim() ? (
                  content.split(/\n{2,}/).map((paragraph, index) => (
                    <p
                      key={index}
                      className="mb-6 whitespace-pre-wrap font-serif text-[17px] leading-8 text-white/80"
                    >
                      {paragraph.trim()}
                    </p>
                  ))
                ) : (
                  <p className="text-center text-sm text-white/35">
                    Belum ada isi cerita.
                  </p>
                )}
              </div>
            </article>
          ) : (
            <div className="p-3 sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#302331]/70 px-3 py-2">
                <span className="inline-flex items-center gap-2 text-xs text-white/50">
                  <Type size={15} />
                  Editor teks
                </span>
                <span className="text-xs text-white/45">
                  {wordCount.toLocaleString('id-ID')} kata
                </span>
              </div>

              <textarea
                value={content}
                onChange={(event) => {
                  setContent(event.target.value)
                  setSuccess('')
                }}
                maxLength={300000}
                spellCheck
                placeholder="Mulai tulis cerita Novel di sini..."
                className="min-h-[420px] w-full resize-y rounded-2xl border border-[#DCE7F2]/10 bg-[#302331] px-4 py-5 font-serif text-base leading-8 text-white/90 outline-none transition placeholder:font-sans placeholder:text-sm placeholder:text-white/25 focus:border-[#DCE7F2]/30 sm:min-h-[560px] sm:px-6"
              />
            </div>
          )}

          <div className="flex flex-col gap-3 border-t border-white/[0.08] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-white/40">
              <span className="inline-flex items-center gap-1.5">
                <FileText size={13} />
                {wordCount.toLocaleString('id-ID')} kata
              </span>
              <span>{characterCount.toLocaleString('id-ID')} karakter</span>
              <span className={isDirty ? 'text-amber-100' : 'text-emerald-100/70'}>
                {isDirty ? 'Belum disimpan' : 'Tersimpan'}
              </span>
            </div>

            <button
              type="button"
              onClick={saveContent}
              disabled={saving || !isDirty}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#DCE7F2] px-5 py-3 text-sm font-semibold text-[#302331] transition hover:bg-white disabled:opacity-40"
            >
              {saving
                ? <Loader2 size={17} className="animate-spin" />
                : <Save size={17} />}
              {saving ? 'Menyimpan...' : 'Simpan Novel'}
            </button>
          </div>
        </section>

        <section className="mt-6 overflow-hidden rounded-3xl border border-[#DCE7F2]/10 bg-gradient-to-br from-[#493747]/85 to-[#302331]/90 shadow-xl backdrop-blur-xl">
          <div className="border-b border-white/[0.08] px-5 py-5">
            <div className="flex items-center gap-2">
              <Languages size={19} className="text-[#DCE7F2]" />
              <h2 className="font-['DM_Serif_Display'] font-semibold">Penugasan Translator</h2>
            </div>
            <p className="mt-2 text-xs leading-5 text-white/45">
              Berikan salinan naskah tersimpan kepada Translator. Naskah
              asli Creator tidak akan ditimpa.
            </p>
          </div>

          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-2 block text-xs font-medium text-white/55">
                Pilih Translator
              </label>

              <select
                value={translatorId}
                onChange={(event) => setTranslatorId(event.target.value)}
                onFocus={() => {
                  if (translators.length === 0 && !loadingTranslators) {
                    void loadTranslators()
                  }
                }}
                className="h-12 w-full rounded-xl border border-white/10 bg-[#302331] px-3 text-sm text-white outline-none focus:border-[#DCE7F2]/30"
              >
                <option value="">
                  {loadingTranslators
                    ? 'Memuat Translator...'
                    : 'Pilih akun Translator'}
                </option>

                {translators.map((translator) => (
                  <option key={translator.id} value={translator.id}>
                    {translator.translatorProfile?.displayName ||
                      translator.displayName ||
                      translator.username}
                    {' · @'}
                    {translator.username}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => void loadTranslators()}
                disabled={loadingTranslators}
                className="mt-2 text-xs text-[#DCE7F2]/65 transition hover:text-[#DCE7F2] disabled:opacity-40"
              >
                {loadingTranslators ? 'Memuat...' : 'Muat ulang daftar Translator'}
              </button>

              {translators.length === 0 && !loadingTranslators && (
                <p className="mt-2 text-xs text-white/35">
                  Daftar akan dimuat ketika kamu membuka pilihan Translator.
                </p>
              )}
            </div>

            <div>
              <label className="mb-2 block text-xs font-medium text-white/55">
                Bahasa sumber
              </label>
              <select
                value={sourceLanguage}
                onChange={(event) => setSourceLanguage(event.target.value)}
                className="h-12 w-full rounded-xl border border-white/10 bg-[#302331] px-3 text-sm text-white outline-none focus:border-[#DCE7F2]/30"
              >
                <option>Indonesian</option>
                <option>English</option>
                <option>Japanese</option>
                <option>Korean</option>
                <option>Chinese</option>
              </select>
            </div>

            <div>
              <label className="mb-2 block text-xs font-medium text-white/55">
                Bahasa target
              </label>
              <select
                value={targetLanguage}
                onChange={(event) => setTargetLanguage(event.target.value)}
                className="h-12 w-full rounded-xl border border-white/10 bg-[#302331] px-3 text-sm text-white outline-none focus:border-[#DCE7F2]/30"
              >
                <option>English</option>
                <option>Indonesian</option>
                <option>Japanese</option>
                <option>Korean</option>
                <option>Chinese</option>
              </select>
            </div>

            {assignmentError && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200/15 bg-red-300/[0.07] p-3 text-xs text-red-100 sm:col-span-2">
                <AlertCircle size={16} className="mt-0.5 shrink-0" />
                {assignmentError}
              </div>
            )}

            {assignmentMessage && (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-200/15 bg-emerald-300/[0.07] p-3 text-xs text-emerald-100 sm:col-span-2">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
                {assignmentMessage}
              </div>
            )}

            <div className="sm:col-span-2">
              <button
                type="button"
                onClick={assignTranslator}
                disabled={
                  assigning ||
                  !translatorId ||
                  !savedContent.trim() ||
                  isDirty
                }
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#DCE7F2]/20 bg-[#DCE7F2]/15 px-5 py-3 text-sm font-semibold text-[#fff7fa] transition hover:bg-[#DCE7F2]/20 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {assigning
                  ? <Loader2 size={17} className="animate-spin" />
                  : <Send size={17} />}
                {assigning ? 'Memberikan tugas...' : 'Berikan tugas terjemahan'}
              </button>

              <p className="mt-3 text-center text-[11px] leading-5 text-white/35">
                {isDirty
                  ? 'Simpan perubahan naskah sebelum memberikan tugas.'
                  : !savedContent.trim()
                    ? 'Isi naskah Novel terlebih dahulu.'
                    : 'Translator akan menerima salinan naskah yang terakhir disimpan.'}
              </p>
            </div>
          </div>
        </section>

        <p className="mt-4 text-center text-[11px] leading-5 text-white/30">
          Naskah asli dan hasil terjemahan disimpan secara terpisah.
        </p>
      </div>
    </main>
  )
}
