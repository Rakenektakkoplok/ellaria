'use client'

import NovelChapterEditor from '@/components/creator/NovelChapterEditor'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft,
  Upload,
  Trash2,
  Loader2,
  Image as ImageIcon,
  AlertCircle,
  CheckCircle2,
  Pencil,
  ChevronUp,
  ChevronDown,
} from 'lucide-react'

type Chapter = {
  id: string
  chapterNumber: number
  title?: string | null
  contentType: string
  isPublished: boolean
}

type ChapterImage = {
  id: string
  pageNumber: number
  storageKey: string
  url: string | null
  width?: number | null
  height?: number | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function isChapterImage(value: unknown): value is ChapterImage {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.pageNumber === 'number' &&
    typeof value.storageKey === 'string' &&
    (value.url === null || typeof value.url === 'string')
  )
}

export default function ChapterEditorPage() {
  const params = useParams()
  const seriesId = String(params.seriesId ?? '')
  const chapterId = String(params.chapterId ?? '')
  const inputRef = useRef<HTMLInputElement>(null)

  const [chapter, setChapter] = useState<Chapter | null>(null)
  const [images, setImages] = useState<ChapterImage[]>([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [reordering, setReordering] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [progress, setProgress] = useState({
    current: 0,
    total: 0,
  })

  const loadData = useCallback(async (silent = false) => {
    if (!chapterId) return

    if (!silent) setLoading(true)
    setError('')

    try {
      const [chapterRes, imagesRes] = await Promise.all([
        fetch(`/api/chapters/${encodeURIComponent(chapterId)}`, {
          cache: 'no-store',
        }),
        fetch(
          `/api/creator/chapters/${encodeURIComponent(chapterId)}/images`,
          { cache: 'no-store' }
        ),
      ])

      const chapterResult = await chapterRes.json()
      const imagesResult = await imagesRes.json()

      if (!chapterRes.ok || !chapterResult.success) {
        throw new Error(
          chapterResult.message || 'Gagal memuat chapter.'
        )
      }

      if (!imagesRes.ok || !imagesResult.success) {
        throw new Error(
          imagesResult.message || 'Gagal memuat halaman.'
        )
      }

      setChapter(chapterResult.data)
      setImages(imagesResult.data ?? [])
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal memuat editor.'
      )
    } finally {
      setLoading(false)
    }
  }, [chapterId])

  useEffect(() => {
    void loadData()
  }, [loadData])

  function readFile(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()

      reader.onload = () => {
        if (typeof reader.result !== 'string') {
          reject(new Error('Gagal membaca gambar.'))
          return
        }

        resolve(reader.result)
      }

      reader.onerror = () => {
        reject(new Error('Gagal membaca gambar.'))
      }

      reader.readAsDataURL(file)
    })
  }

  function getDimensions(
    file: File
  ): Promise<{ width: number; height: number }> {
    return new Promise((resolve, reject) => {
      const image = new Image()
      const objectUrl = URL.createObjectURL(file)

      image.onload = () => {
        resolve({
          width: image.naturalWidth,
          height: image.naturalHeight,
        })

        URL.revokeObjectURL(objectUrl)
      }

      image.onerror = () => {
        URL.revokeObjectURL(objectUrl)
        reject(new Error('Gambar tidak dapat dibaca.'))
      }

      image.src = objectUrl
    })
  }

  async function uploadImages(files: FileList | null) {
    if (!files || files.length === 0 || uploading) return

    setError('')
    setSuccess('')

    const selected = Array.from(files).sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    )

    if (
      selected.some(
        (file) =>
          ![
            'image/jpeg',
            'image/png',
            'image/webp',
          ].includes(file.type)
      )
    ) {
      setError('Gunakan gambar JPG, PNG, atau WebP.')
      return
    }

    if (
      selected.some(
        (file) => file.size > 3 * 1024 * 1024
      )
    ) {
      setError('Ukuran setiap gambar maksimal 3 MB agar tidak melewati batas kiriman server.')
      return
    }

    setUploading(true)
    setProgress({
      current: 0,
      total: selected.length,
    })

    let nextPage =
      images.reduce(
        (max, image) =>
          Math.max(max, image.pageNumber),
        0
      ) + 1

    let uploadedCount = 0

    try {
      for (const file of selected) {
        const [base64, dimensions] = await Promise.all([
          readFile(file),
          getDimensions(file),
        ])

        const uploadResponse = await fetch('/api/upload', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            file: base64,
            fileName: file.name,
            mimeType: file.type,
            folder: 'chapters',
            chapterId,
          }),
        })

        let uploadResult: unknown
        try {
          uploadResult = await uploadResponse.json()
        } catch {
          if (uploadResponse.status === 413) {
            throw new Error('Gambar terlalu besar untuk dikirim ke server. Maksimal 3 MB per halaman.')
          }
          throw new Error('Server tidak memberikan respons upload yang valid. Coba lagi.')
        }

        const uploadPayload = isRecord(uploadResult) ? uploadResult : null
        const uploadData = uploadPayload && isRecord(uploadPayload.data)
          ? uploadPayload.data
          : null
        if (
          !uploadResponse.ok ||
          !uploadPayload ||
          uploadPayload.success !== true ||
          !uploadData ||
          typeof uploadData.storageKey !== 'string'
        ) {
          const message = uploadPayload && typeof uploadPayload.message === 'string'
            ? uploadPayload.message
            : `Upload ${file.name} gagal.`
          throw new Error(message)
        }

        const uploadedStorageKey = uploadData.storageKey
        const saveResponse = await fetch(
          `/api/creator/chapters/${encodeURIComponent(chapterId)}/images`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              pageNumber: nextPage,
              storageKey: uploadedStorageKey,
              width: dimensions.width,
              height: dimensions.height,
            }),
          }
        )

        let saveResult: unknown = null
        try {
          saveResult = await saveResponse.json()
        } catch {
          saveResult = null
        }

        const savePayload = isRecord(saveResult) ? saveResult : null
        if (
          !saveResponse.ok ||
          !savePayload ||
          savePayload.success !== true ||
          !isChapterImage(savePayload.data)
        ) {
          // The file is already in storage at this point. Remove it when
          // the database record could not be created, so retries do not
          // leave orphaned chapter pages behind.
          try {
            await fetch(
              `/api/creator/chapters/${encodeURIComponent(chapterId)}/images`,
              {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ storageKey: uploadedStorageKey }),
              }
            )
          } catch (cleanupError) {
            console.error('CHAPTER_IMAGE_ORPHAN_CLEANUP_ERROR:', cleanupError)
          }

          if (saveResponse.status === 413) {
            throw new Error('Data halaman terlalu besar untuk disimpan. Coba unggah gambar yang lebih kecil.')
          }

          const message = savePayload && typeof savePayload.message === 'string'
            ? savePayload.message
            : `Gagal menyimpan ${file.name}. File sementara sudah dicoba dibersihkan.`
          throw new Error(message)
        }

        // Keep each confirmed database save visible immediately. If the
        // follow-up refresh fails, successfully uploaded pages must not
        // disappear from the editor's local state.
        const savedImage = savePayload.data
        setImages((current) => {
          const withoutSamePage = current.filter(
            (image) =>
              image.id !== savedImage.id &&
              image.pageNumber !== savedImage.pageNumber
          )
          return [...withoutSamePage, savedImage].sort(
            (a, b) => a.pageNumber - b.pageNumber
          )
        })

        nextPage += 1
        uploadedCount += 1

        setProgress({
          current: uploadedCount,
          total: selected.length,
        })
      }

      setSuccess(
        `${uploadedCount} halaman berhasil diunggah.`
      )

      await loadData(true)
    } catch (err) {
      const uploadError = err instanceof Error ? err.message : 'Upload gagal.'
      await loadData(true)
      setError(
        uploadedCount > 0
          ? `${uploadedCount} dari ${selected.length} halaman berhasil disimpan. Upload berhenti: ${uploadError}`
          : uploadError
      )
    } finally {
      setUploading(false)
      setProgress({
        current: 0,
        total: 0,
      })

      if (inputRef.current) {
        inputRef.current.value = ''
      }
    }
  }

  async function moveImage(index: number, direction: -1 | 1) {
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= images.length || reordering) return

    const reordered = [...images]
    const [moved] = reordered.splice(index, 1)
    reordered.splice(targetIndex, 0, moved)

    setReordering(true)
    setError('')
    setSuccess('')

    try {
      const response = await fetch(
        `/api/creator/chapters/${encodeURIComponent(chapterId)}/images`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageIds: reordered.map((image) => image.id) }),
        }
      )
      const result = await response.json()
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal mengubah urutan halaman.')
      }
      setImages(result.data ?? [])
      setSuccess('Urutan halaman berhasil disimpan.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah urutan halaman.')
    } finally {
      setReordering(false)
    }
  }

  async function deleteImage(image: ChapterImage) {
    const confirmed = window.confirm(
      `Hapus halaman ${image.pageNumber}?`
    )

    if (!confirmed) return

    setDeleting(image.id)
    setError('')
    setSuccess('')

    try {
      const response = await fetch(
        `/api/creator/chapters/${encodeURIComponent(chapterId)}/images`,
        {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            imageId: image.id,
          }),
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Gagal menghapus halaman.'
        )
      }

      setImages((current) =>
        current.filter(
          (item) => item.id !== image.id
        )
      )

      setSuccess('Halaman berhasil dihapus.')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal menghapus halaman.'
      )
    } finally {
      setDeleting(null)
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#382c39] text-white">
        <Loader2
          className="animate-spin text-[#e7a9c6]"
          size={28}
        />
      </main>
    )
  }

  if (!chapter) {
    return (
      <main className="min-h-screen bg-[#382c39] px-4 py-12 text-white">
        <div className="mx-auto max-w-lg rounded-2xl border border-white/10 bg-[#302331] p-5 text-center">
          <AlertCircle
            className="mx-auto mb-3 text-red-200"
            size={30}
          />

          <h1 className="font-['Cambria'] text-xl font-bold">
            Chapter tidak tersedia
          </h1>

          <p className="mt-2 text-sm text-white/50">
            {error}
          </p>

          <Link
            href={`/create/${seriesId}`}
            className="mt-5 inline-flex rounded-xl bg-[#e7a9c6] px-4 py-3 font-semibold text-[#382c39]"
          >
            Kembali
          </Link>
        </div>
      </main>
    )
  }

  // Novel memakai editor teks tersendiri.
  if (chapter.contentType !== 'IMAGE') {
    return (
      <NovelChapterEditor
        seriesId={seriesId}
        chapterId={chapterId}
        chapterNumber={chapter.chapterNumber}
        title={chapter.title}
        isPublished={chapter.isPublished}
      />
    )
  }

  // Editor gambar untuk Image Comic.
  return (
    <main className="min-h-screen bg-[#382c39] px-3 pb-24 pt-4 text-white md:pb-10">
      <div className="mx-auto max-w-5xl">
        <Link
          href={`/create/${seriesId}`}
          className="mb-6 inline-flex items-center gap-2 text-sm text-white/55 transition hover:text-[#e7a9c6]"
        >
          <ArrowLeft size={17} />
          Kembali ke Series
        </Link>

        <header className="mb-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-[#e7a9c6]/20 bg-[#e7a9c6]/10 px-3 py-1 text-xs text-[#e7a9c6]">
              Image Comic
            </span>

            <span className="rounded-full bg-white/5 px-3 py-1 text-xs text-white/50">
              {chapter.isPublished
                ? 'Published'
                : 'Draft'}
            </span>
          </div>

          <h1 className="mt-4 font-['Cambria'] text-xl font-bold sm:text-3xl">
            Chapter {chapter.chapterNumber}
          </h1>

          {chapter.title && (
            <p className="mt-1 text-sm text-white/55">
              {chapter.title}
            </p>
          )}

          <p className="mt-2 text-sm text-white/40">
            {images.length} halaman tersimpan
          </p>

          <Link
            href={`/create/${seriesId}/chapters/${chapterId}/settings`}
            className="mt-4 inline-flex items-center gap-2 rounded-xl border border-[#e7a9c6]/20 bg-[#e7a9c6]/[0.07] px-4 py-3 text-sm font-semibold text-[#e7a9c6] transition hover:bg-[#e7a9c6]/15"
          >
            <Pencil size={16} />
            Pengaturan Chapter
          </Link>
        </header>

        {error && (
          <div className="mb-5 flex items-start gap-3 rounded-xl border border-red-300/20 bg-red-400/10 p-4 text-sm text-red-100">
            <AlertCircle
              size={18}
              className="mt-0.5 shrink-0"
            />
            {error}
          </div>
        )}

        {success && (
          <div className="mb-5 flex items-start gap-3 rounded-xl border border-emerald-300/20 bg-emerald-400/10 p-4 text-sm text-emerald-100">
            <CheckCircle2
              size={18}
              className="mt-0.5 shrink-0"
            />
            {success}
          </div>
        )}

        <section className="rounded-2xl border border-white/10 bg-[#302331] p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-['Cambria'] text-base font-bold">
                Halaman Komik
              </h2>

              <p className="mt-1 text-xs text-white/45">
                File otomatis diurutkan berdasarkan angka pada nama file (misalnya 1, 2, 10). Kamu juga bisa mengubah urutan secara manual.
              </p>
            </div>

            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#e7a9c6] px-5 py-3 text-sm font-semibold text-[#382c39] transition hover:bg-[#f3dce8] disabled:opacity-50"
            >
              {uploading ? (
                <Loader2
                  size={17}
                  className="animate-spin"
                />
              ) : (
                <Upload size={17} />
              )}

              {uploading
                ? 'Mengunggah...'
                : 'Tambah Halaman'}
            </button>

            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              hidden
              onChange={(event) =>
                uploadImages(event.target.files)
              }
            />
          </div>

          {uploading && (
            <div className="mt-5 rounded-xl bg-white/5 p-4">
              <div className="flex justify-between text-xs text-white/60">
                <span>Mengunggah halaman...</span>
                <span>
                  {progress.current}/{progress.total}
                </span>
              </div>

              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#e7a9c6] transition-all"
                  style={{
                    width: `${
                      progress.total
                        ? (progress.current /
                            progress.total) *
                          100
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          )}

          <p className="mt-4 text-xs leading-5 text-white/35">
            Format JPG, PNG, WebP. Maksimal 3 MB per gambar.
          </p>
        </section>

        <section className="mt-7">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-['Cambria'] text-base font-bold">
              Daftar Halaman
            </h2>

            <span className="text-xs text-white/40">
              {images.length} halaman
            </span>
          </div>

          {images.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.03] px-5 py-14 text-center">
              <ImageIcon
                className="mx-auto mb-3 text-white/25"
                size={36}
              />

              <h3 className="font-['Cambria'] text-base font-bold">
                Belum ada halaman
              </h3>

              <p className="mt-2 text-sm text-white/40">
                Unggah gambar untuk mulai mengisi chapter.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {images.map((image, index) => (
                <article
                  key={image.id}
                  className="overflow-hidden rounded-2xl border border-white/10 bg-[#302331]"
                >
                  <div className="relative aspect-[3/4] bg-[#17141c]">
                    {image.url ? (
                      <img
                        src={image.url}
                        alt={`Halaman ${image.pageNumber}`}
                        loading="lazy"
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-white/25">
                        <ImageIcon size={30} />
                      </div>
                    )}

                    <span className="absolute left-2 top-2 rounded-lg bg-black/70 px-2 py-1 text-xs text-white">
                      Halaman {image.pageNumber}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 p-3">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={index === 0 || reordering || uploading || deleting !== null}
                        onClick={() => moveImage(index, -1)}
                        aria-label={`Pindahkan halaman ${image.pageNumber} ke atas`}
                        className="rounded-lg p-2 text-[#e7a9c6]/70 transition hover:bg-[#e7a9c6]/10 disabled:opacity-25"
                      >
                        <ChevronUp size={15} />
                      </button>
                      <button
                        type="button"
                        disabled={index === images.length - 1 || reordering || uploading || deleting !== null}
                        onClick={() => moveImage(index, 1)}
                        aria-label={`Pindahkan halaman ${image.pageNumber} ke bawah`}
                        className="rounded-lg p-2 text-[#e7a9c6]/70 transition hover:bg-[#e7a9c6]/10 disabled:opacity-25"
                      >
                        <ChevronDown size={15} />
                      </button>
                    </div>
                    <span className="truncate text-xs text-white/45">
                      {image.width && image.height
                        ? `${image.width} × ${image.height}`
                        : 'Gambar komik'}
                    </span>

                    <button
                      type="button"
                      disabled={
                        deleting === image.id || uploading || reordering
                      }
                      onClick={() => deleteImage(image)}
                      aria-label={`Hapus halaman ${image.pageNumber}`}
                      className="rounded-lg p-2 text-red-200/70 transition hover:bg-red-300/10 hover:text-red-200 disabled:opacity-40"
                    >
                      {deleting === image.id ? (
                        <Loader2
                          size={16}
                          className="animate-spin"
                        />
                      ) : (
                        <Trash2 size={16} />
                      )}
                    </button>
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
