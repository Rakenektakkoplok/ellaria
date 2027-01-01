'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ImagePlus, Loader2, Upload, X, Video } from 'lucide-react'

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const VIDEO_TYPES = ['video/mp4', 'video/webm']
const IMAGE_LIMIT = 3 * 1024 * 1024
const VIDEO_LIMIT = 3 * 1024 * 1024

export default function CreateStoryPage() {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [caption, setCaption] = useState('')
  const [visibility, setVisibility] = useState('PUBLIC')
  const [allowSave, setAllowSave] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    return () => {
      if (preview.startsWith('blob:')) URL.revokeObjectURL(preview)
    }
  }, [preview])

  function chooseFile(selected?: File) {
    if (!selected) return
    const isImage = IMAGE_TYPES.includes(selected.type)
    const isVideo = VIDEO_TYPES.includes(selected.type)

    if (!isImage && !isVideo) {
      setFile(null)
      setPreview('')
      if (inputRef.current) inputRef.current.value = ''
      setError('Gunakan gambar JPG, PNG, WEBP atau video MP4, WEBM.')
      return
    }
    if (isImage && selected.size > IMAGE_LIMIT) {
      setFile(null)
      setPreview('')
      if (inputRef.current) inputRef.current.value = ''
      setError('Ukuran gambar maksimal 3 MB agar proses upload tetap stabil.')
      return
    }
    if (isVideo && selected.size > VIDEO_LIMIT) {
      setFile(null)
      setPreview('')
      if (inputRef.current) inputRef.current.value = ''
      setError('Ukuran video maksimal 3 MB.')
      return
    }

    setError('')
    setFile(selected)
    setPreview(URL.createObjectURL(selected))
  }

  function removeFile() {
    setFile(null)
    setPreview('')
    if (inputRef.current) inputRef.current.value = ''
  }

  async function publish() {
    if (!file || uploading) return
    setUploading(true)
    setError('')

    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(new Error('Gagal membaca file.'))
        reader.readAsDataURL(file)
      })

      const uploadResponse = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          file: base64,
          fileName: file.name,
          mimeType: file.type,
          folder: 'posts',
        }),
      })
      const uploadData = await uploadResponse.json()
      if (!uploadResponse.ok || !uploadData.success || !uploadData.data?.url) {
        throw new Error(uploadData.message || 'Upload media gagal.')
      }

      const response = await fetch('/api/stories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mediaUrl: uploadData.data.url,
          mediaType: VIDEO_TYPES.includes(file.type) ? 'VIDEO' : 'IMAGE',
          caption: caption.trim() || null,
          visibility,
          allowSave,
        }),
      })
      const data = await response.json()
      if (response.status === 401) {
        router.replace('/login')
        return
      }
      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal menerbitkan Story.')
      }
      router.push('/discover/stories')
      router.refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Terjadi kesalahan.')
    } finally {
      setUploading(false)
    }
  }

  const isVideo = Boolean(file && VIDEO_TYPES.includes(file.type))

  return (
    <main className="min-h-screen bg-[#DFE6E9] px-3 pb-24 pt-4 text-[#34496f] sm:px-5">
      <div className="mx-auto max-w-xl">
        <Link href="/discover/stories" className="mb-5 inline-flex items-center gap-2 text-xs text-[#97A7D3]/70">
          <ArrowLeft size={15} /> Kembali ke Stories
        </Link>

        <div className="rounded-xl border border-[#97A7D3]/15 bg-[#FFFFFF]/90 p-3 shadow-md shadow-black/10 sm:p-4">
          <h1 className="text-lg font-bold">Buat Story</h1>
          <p className="mt-1 text-xs text-[#748198]">Bagikan momen yang akan tayang selama 24 jam.</p>

          {preview && file ? (
            <div className="relative mt-4 flex aspect-[4/5] w-full items-center justify-center overflow-hidden rounded-2xl border border-dashed border-[#97A7D3]/25 bg-[#DFE6E9]">
              {isVideo ? (
                <video src={preview} controls playsInline className="h-full w-full object-contain" />
              ) : (
                <img src={preview} alt="Pratinjau Story" className="h-full w-full object-contain" />
              )}
              <span className="pointer-events-none absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1.5 text-[10px] text-[#34496f]">
                {isVideo ? <Video size={12} /> : <ImagePlus size={12} />}
                {isVideo ? 'Video' : 'Foto'}
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="mt-4 flex aspect-[4/5] w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed border-[#97A7D3]/25 bg-[#DFE6E9] text-[#97A7D3]"
            >
              <ImagePlus size={34} />
              <span className="mt-3 text-sm font-semibold">Pilih foto atau video</span>
              <span className="mt-1 text-center text-xs text-[#748198]">JPG, PNG, WEBP · 3 MB</span>
              <span className="mt-1 text-center text-xs text-[#748198]">MP4, WEBM · 3 MB</span>
            </button>
          )}
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
            disabled={uploading}
            hidden
            onChange={event => chooseFile(event.target.files?.[0])}
          />

          {preview && (
            <button type="button" onClick={removeFile} className="mt-2 inline-flex items-center gap-1 text-xs text-red-200">
              <X size={13} /> Hapus media
            </button>
          )}

          <label className="mt-5 block text-xs font-medium text-[#53668e]">Caption</label>
          <textarea
            value={caption}
            onChange={event => setCaption(event.target.value.slice(0, 500))}
            rows={3}
            placeholder="Tulis sesuatu tentang Story ini..."
            className="mt-2 w-full resize-none rounded-xl border border-[#97A7D3]/30 bg-[#DFE6E9] p-3 text-sm outline-none placeholder:text-[#8793A7] focus:border-[#97A7D3]/50"
          />
          <p className="mt-1 text-right text-[10px] text-[#8793A7]">{caption.length}/500</p>

          <label className="mt-4 block text-xs font-medium text-[#53668e]">Siapa yang dapat melihat?</label>
          <select
            value={visibility}
            onChange={event => setVisibility(event.target.value)}
            className="mt-2 h-11 w-full rounded-xl border border-[#97A7D3]/30 bg-[#FFFFFF] px-3 text-sm text-[#34496f] outline-none"
          >
            <option value="PUBLIC">Publik</option>
            <option value="FOLLOWERS">Pengikut</option>
            <option value="PRIVATE">Pribadi</option>
          </select>

          <label className="mt-4 flex items-center gap-3 rounded-xl border border-[#97A7D3]/30 bg-[#DFE6E9]/70 p-3">
            <input type="checkbox" checked={allowSave} onChange={event => setAllowSave(event.target.checked)} className="h-4 w-4 accent-rose-300" />
            <span>
              <span className="block text-xs font-medium">Izinkan Story disimpan</span>
              <span className="mt-1 block text-[10px] text-[#748198]">Pengguna yang memiliki akses dapat menyimpannya.</span>
            </span>
          </label>

          {error && <p className="mt-4 rounded-xl border border-red-300/20 bg-red-300/[0.06] p-3 text-xs text-red-200">{error}</p>}

          <button
            type="button"
            onClick={publish}
            disabled={!file || uploading}
            className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#97A7D3] text-sm font-semibold text-[#FFFFFF] transition hover:bg-[#97A7D3] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {uploading ? <Loader2 size={17} className="animate-spin" /> : <Upload size={17} />}
            {uploading ? 'Mengunggah Story...' : 'Terbitkan Story'}
          </button>
        </div>
      </div>
    </main>
  )
}
