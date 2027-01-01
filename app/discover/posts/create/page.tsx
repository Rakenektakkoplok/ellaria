
'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft,
  ImagePlus,
  X,
  Globe,
  Users,
  Lock,
  Send,
  AtSign,
} from 'lucide-react'

type Visibility = 'PUBLIC' | 'FOLLOWERS' | 'PRIVATE'

type PreviewImage = {
  id: string
  file: File
  preview: string
}

type MentionUser = {
  id: string
  username: string
  displayName: string | null
  avatar: string | null
}

const MAX_IMAGES = 10
const MAX_SIZE = 3 * 1024 * 1024

export default function CreatePostPage() {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const mentionStartRef = useRef<number | null>(null)

  const [content, setContent] = useState('')
  const [visibility, setVisibility] =
    useState<Visibility>('PUBLIC')
  const [images, setImages] = useState<PreviewImage[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [mentionQuery, setMentionQuery] = useState('')
  const [mentionUsers, setMentionUsers] = useState<MentionUser[]>([])
  const [showMentions, setShowMentions] = useState(false)
  const [searchingMentions, setSearchingMentions] = useState(false)

  useEffect(() => {
    if (!showMentions || !mentionQuery.trim()) {
      setMentionUsers([])
      setSearchingMentions(false)
      return
    }

    const controller = new AbortController()

    const timeout = window.setTimeout(async () => {
      setSearchingMentions(true)

      try {
        const response = await fetch(
          `/api/search?type=user&q=${encodeURIComponent(mentionQuery)}&limit=6`,
          {
            cache: 'no-store',
            signal: controller.signal,
          }
        )

        const data = await response.json()

        if (!response.ok || !data.success) {
          setMentionUsers([])
          return
        }

        setMentionUsers(data.data?.users || [])
      } catch (err) {
        if (err instanceof Error && err.name !== 'AbortError') {
          setMentionUsers([])
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearchingMentions(false)
        }
      }
    }, 250)

    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [mentionQuery, showMentions])

  function handleContentChange(
    event: React.ChangeEvent<HTMLTextAreaElement>
  ) {
    const value = event.target.value
    const cursor = event.target.selectionStart

    setContent(value)

    const beforeCursor = value.slice(0, cursor)
    const match = beforeCursor.match(/(^|\s)@([a-zA-Z0-9_.]*)$/)

    if (match) {
      const query = match[2]
      mentionStartRef.current = cursor - query.length - 1
      setMentionQuery(query)
      setShowMentions(query.length > 0)
    } else {
      mentionStartRef.current = null
      setShowMentions(false)
      setMentionQuery('')
      setMentionUsers([])
    }
  }

  function selectMention(user: MentionUser) {
    const textarea = textareaRef.current
    const start = mentionStartRef.current

    if (!textarea || start === null) return

    const cursor = textarea.selectionStart
    const inserted = `@${user.username} `
    const nextContent =
      content.slice(0, start) +
      inserted +
      content.slice(cursor)

    const nextCursor = start + inserted.length

    setContent(nextContent)
    setShowMentions(false)
    setMentionQuery('')
    setMentionUsers([])
    mentionStartRef.current = null

    requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(nextCursor, nextCursor)
    })
  }

  function addImages(files: FileList | null) {
    if (!files) return

    setError('')

    const selected = Array.from(files)
    const remaining = MAX_IMAGES - images.length

    if (remaining <= 0) {
      setError('Maksimal 10 gambar per postingan.')
      return
    }

    const validImages: PreviewImage[] = []

    for (const file of selected.slice(0, remaining)) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        setError('Gunakan gambar JPEG, PNG, atau WebP.')
        continue
      }

      if (file.size > MAX_SIZE) {
        setError(`${file.name} melebihi batas ukuran 3MB.`)
        continue
      }

      validImages.push({
        id: `${file.name}-${file.lastModified}-${Math.random()}`,
        file,
        preview: URL.createObjectURL(file),
      })
    }

    setImages((current) => [...current, ...validImages])

    if (selected.length > remaining) {
      setError('Sebagian gambar tidak ditambahkan karena batas maksimal 10.')
    }
  }

  function removeImage(id: string) {
    setImages((current) => {
      const target = current.find((item) => item.id === id)

      if (target) URL.revokeObjectURL(target.preview)

      return current.filter((item) => item.id !== id)
    })
  }

  async function uploadImage(file: File): Promise<string> {
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()

      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result)
        } else {
          reject(new Error('Gagal membaca gambar.'))
        }
      }

      reader.onerror = () => reject(new Error('Gagal membaca gambar.'))
      reader.readAsDataURL(file)
    })

    const response = await fetch('/api/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        file: base64,
        fileName: file.name,
        mimeType: file.type,
        folder: 'posts',
      }),
    })

    const data = await response.json()

    if (!response.ok || !data.success || !data.data?.url) {
      throw new Error(data.message || 'Gagal mengunggah gambar.')
    }

    return data.data.url
  }

  async function submitPost() {
    if (loading) return

    if (!content.trim() && images.length === 0) {
      setError('Tulis sesuatu atau tambahkan gambar terlebih dahulu.')
      return
    }

    setLoading(true)
    setError('')

    try {
      const mediaUrls: string[] = []

      for (const image of images) {
        mediaUrls.push(await uploadImage(image.file))
      }

      const type =
        content.trim() && mediaUrls.length
          ? 'MIXED'
          : mediaUrls.length
            ? 'IMAGE'
            : 'TEXT'

      const response = await fetch('/api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: content.trim() || null,
          mediaUrls,
          type,
          visibility,
        }),
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal membuat postingan.')
      }

      images.forEach((image) => URL.revokeObjectURL(image.preview))
      router.replace(`/discover/posts/${data.post.id}`)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Terjadi kesalahan.'
      )
    } finally {
      setLoading(false)
    }
  }

  const visibilityOptions = [
    {
      value: 'PUBLIC' as const,
      label: 'Publik',
      description: 'Semua orang dapat melihat',
      icon: Globe,
    },
    {
      value: 'FOLLOWERS' as const,
      label: 'Pengikut',
      description: 'Hanya pengikut yang dapat melihat',
      icon: Users,
    },
    {
      value: 'PRIVATE' as const,
      label: 'Pribadi',
      description: 'Hanya kamu yang dapat melihat',
      icon: Lock,
    },
  ]

  return (
    <main className="min-h-screen bg-[#DFE6E9] px-3 pb-24 pt-4 text-[#34496f] sm:px-5">
      <div className="mx-auto max-w-2xl">
        <header className="mb-4 flex items-center gap-3">
          <Link
            href="/discover/posts"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#97A7D3]/30 text-[#53668e]"
            aria-label="Kembali"
          >
            <ArrowLeft size={19} />
          </Link>

          <div>
            <h1 className="text-xl font-bold">Buat postingan</h1>
            <p className="text-xs text-[#748198]">
              Bagikan sesuatu dengan komunitas Ellaria.
            </p>
          </div>
        </header>

        <section className="rounded-xl border border-[#97A7D3]/30 bg-[#FFFFFF]/75 p-3 sm:p-4">
          <div className="relative">
            <textarea
              ref={textareaRef}
              value={content}
              onChange={handleContentChange}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setShowMentions(false)
                }
              }}
              placeholder="Apa yang ingin kamu bagikan? Ketik @ untuk mention pengguna."
              maxLength={5000}
              rows={7}
              className="w-full resize-y bg-transparent text-sm leading-7 text-[#34496f] outline-none placeholder:text-[#8793A7]"
            />

            {showMentions && (
              <div className="absolute left-0 right-0 top-full z-20 mt-2 max-h-64 overflow-y-auto rounded-xl border border-[#97A7D3]/30 bg-[#FFFFFF] p-2 shadow-md">
                <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#748198]">
                  Mention pengguna
                </p>

                {searchingMentions ? (
                  <p className="px-3 py-3 text-xs text-[#748198]">
                    Mencari pengguna...
                  </p>
                ) : mentionUsers.length > 0 ? (
                  mentionUsers.map((user) => (
                    <button
                      key={user.id}
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => selectMention(user)}
                      className="flex w-full items-center gap-3 rounded-lg p-2 text-left transition hover:bg-[#E7ECF5]"
                    >
                      {user.avatar ? (
                        <img
                          src={user.avatar}
                          alt=""
                          className="h-9 w-9 rounded-full object-cover"
                        />
                      ) : (
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#97A7D3]/10 text-sm font-semibold text-[#7185B8]">
                          {user.username.charAt(0).toUpperCase()}
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {user.displayName || user.username}
                        </p>
                        <p className="truncate text-xs text-[#748198]">
                          @{user.username}
                        </p>
                      </div>

                      <AtSign size={15} className="text-[#8793A7]" />
                    </button>
                  ))
                ) : (
                  <p className="px-3 py-3 text-xs text-[#748198]">
                    Pengguna tidak ditemukan.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="mt-2 flex justify-end text-[11px] text-[#8793A7]">
            {content.length}/5000
          </div>

          {images.length > 0 && (
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {images.map((image) => (
                <div
                  key={image.id}
                  className="relative aspect-square overflow-hidden rounded-xl bg-[#E7ECF5]"
                >
                  <img
                    src={image.preview}
                    alt="Pratinjau gambar"
                    className="h-full w-full object-cover"
                  />

                  <button
                    type="button"
                    onClick={() => removeImage(image.id)}
                    disabled={loading}
                    className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-[#34496f]"
                    aria-label="Hapus gambar"
                  >
                    <X size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 flex items-center justify-between border-t border-[#97A7D3]/30 pt-4">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={loading || images.length >= MAX_IMAGES}
              className="flex items-center gap-2 rounded-xl border border-[#97A7D3]/20 bg-[#97A7D3]/[0.08] px-3 py-2.5 text-xs font-medium text-[#7185B8] disabled:opacity-40"
            >
              <ImagePlus size={17} />
              Tambah gambar
            </button>

            <span className="text-[11px] text-[#748198]">
              {images.length}/{MAX_IMAGES} gambar
            </span>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              hidden
              onChange={(event) => {
                addImages(event.target.files)
                event.target.value = ''
              }}
            />
          </div>
        </section>

        <section className="mt-5">
          <h2 className="mb-3 text-sm font-semibold">
            Siapa yang dapat melihat?
          </h2>

          <div className="space-y-2">
            {visibilityOptions.map((option) => {
              const Icon = option.icon
              const active = visibility === option.value

              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setVisibility(option.value)}
                  disabled={loading}
                  className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${
                    active
                      ? 'border-[#97A7D3]/50 bg-[#97A7D3]/[0.08]'
                      : 'border-[#97A7D3]/30 bg-white'
                  }`}
                >
                  <Icon
                    size={19}
                    className={active ? 'text-[#7185B8]' : 'text-[#748198]'}
                  />

                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{option.label}</p>
                    <p className="mt-0.5 text-xs text-[#748198]">
                      {option.description}
                    </p>
                  </div>

                  <div
                    className={`h-4 w-4 rounded-full border ${
                      active
                        ? 'border-[#97A7D3] bg-[#97A7D3]'
                        : 'border-white/30'
                    }`}
                  />
                </button>
              )
            })}
          </div>
        </section>

        {error && (
          <p className="mt-4 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-xs text-red-200">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={submitPost}
          disabled={loading || (!content.trim() && images.length === 0)}
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-[#97A7D3] px-4 py-3.5 text-sm font-semibold text-[#DFE6E9] disabled:opacity-40"
        >
          <Send size={17} />
          {loading ? 'Mengunggah dan menerbitkan...' : 'Terbitkan postingan'}
        </button>

        <p className="mt-3 text-center text-[11px] text-[#8793A7]">
          Gambar maksimal 3MB per file. Format JPEG, PNG, atau WebP.
        </p>
      </div>
    </main>
  )
}
    
