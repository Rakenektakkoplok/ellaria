
'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import {
  ArrowLeft,
  Eye,
  Loader2,
  Lock,
  RefreshCw,
  Users,
  Globe,
  Check,
} from 'lucide-react'

type Visibility = 'PUBLIC' | 'FOLLOWERS' | 'PRIVATE'

type Story = {
  id: string
  mediaUrl: string
  mediaType: 'IMAGE' | 'VIDEO'
  caption: string | null
  visibility: Visibility
  createdAt: string
  expiresAt: string
  _count: { views: number }
}

const options: {
  value: Visibility
  label: string
  description: string
  icon: typeof Globe
}[] = [
  {
    value: 'PUBLIC',
    label: 'Publik',
    description: 'Semua pengguna dapat melihat Story ini.',
    icon: Globe,
  },
  {
    value: 'FOLLOWERS',
    label: 'Pengikut',
    description: 'Hanya pengikut akunmu yang dapat melihat.',
    icon: Users,
  },
  {
    value: 'PRIVATE',
    label: 'Pribadi',
    description: 'Hanya kamu yang dapat melihat Story ini.',
    icon: Lock,
  },
]

export default function StoryPrivacyPage() {
  const router = useRouter()
  const { status } = useSession()

  const [stories, setStories] = useState<Story[]>([])
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const loadStories = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const response = await fetch('/api/users/story-privacy', {
        cache: 'no-store',
      })

      const data = await response.json()

      if (response.status === 401) {
        router.replace('/login')
        return
      }

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal memuat Story.')
      }

      setStories(data.stories || [])
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Terjadi kesalahan.'
      )
    } finally {
      setLoading(false)
    }
  }, [router])

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login')
    } else if (status === 'authenticated') {
      void loadStories()
    }
  }, [status, router, loadStories])

  async function updatePrivacy(
    storyId: string,
    visibility: Visibility
  ) {
    const current = stories.find(item => item.id === storyId)

    if (
      !current ||
      current.visibility === visibility ||
      savingId
    ) {
      return
    }

    setSavingId(storyId)
    setError('')
    setMessage('')

    try {
      const response = await fetch('/api/users/story-privacy', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          storyId,
          visibility,
        }),
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Gagal memperbarui privasi.'
        )
      }

      setStories(items =>
        items.map(item =>
          item.id === storyId
            ? { ...item, visibility }
            : item
        )
      )

      setMessage('Privasi Story berhasil diperbarui.')
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Terjadi kesalahan.'
      )
    } finally {
      setSavingId('')
    }
  }

  if (status === 'loading' || loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#211923] text-white">
        <div className="flex items-center gap-3 text-sm text-white/55">
          <Loader2 className="h-5 w-5 animate-spin text-[#e7a9c6]" />
          Memuat pengaturan Story...
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#211923] px-3 pb-24 pt-4 text-white sm:px-5">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/"
          className="mb-6 inline-flex items-center gap-2 rounded-xl border border-[#e7a9c6]/10 bg-[#302331]/70 px-4 py-2.5 text-sm text-white/70 transition hover:border-[#e7a9c6]/30 hover:text-white"
        >
          <ArrowLeft size={16} />
          Kembali ke Beranda
        </Link>

        <section className="rounded-xl border border-[#e7a9c6]/15 bg-[#302331]/85 p-4 shadow-md shadow-black/10 backdrop-blur-md sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="font-[Cambria,Georgia,serif] text-lg font-bold">
                Privasi Story
              </h1>

              <p className="mt-2 max-w-xl text-xs leading-5 text-white/45">
                Atur siapa yang dapat melihat setiap Story
                yang masih aktif. Pengaturan ini dapat diubah
                selama Story belum kedaluwarsa.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void loadStories()}
              disabled={loading}
              aria-label="Muat ulang"
              className="rounded-xl border border-white/10 p-2 text-[#e7a9c6] transition hover:bg-white/5 disabled:opacity-40"
            >
              <RefreshCw size={17} />
            </button>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/discover/stories/create"
              className="rounded-xl bg-[#e7a9c6] px-4 py-2.5 text-xs font-semibold text-[#211923] transition hover:bg-[#f3dce8]"
            >
              Buat Story
            </Link>

            <Link
              href="/settings/story-archive"
              className="rounded-xl border border-[#e7a9c6]/20 px-4 py-2.5 text-xs text-[#f3dce8] transition hover:bg-[#e7a9c6]/10"
            >
              Buka Arsip
            </Link>
          </div>

          {error && (
            <div className="mt-5 rounded-xl border border-red-300/20 bg-red-300/[0.06] p-3 text-xs text-red-200">
              {error}
            </div>
          )}

          {message && (
            <div className="mt-5 flex items-center gap-2 rounded-xl border border-[#e7a9c6]/20 bg-[#e7a9c6]/10 p-3 text-xs text-[#f3e4ee]">
              <Check size={15} />
              {message}
            </div>
          )}

          {stories.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-[#e7a9c6]/20 bg-[#211923]/60 px-5 py-14 text-center">
              <Eye className="mx-auto h-7 w-7 text-white/25" />

              <h2 className="mt-4 text-sm font-semibold">
                Belum ada Story aktif
              </h2>

              <p className="mt-2 text-xs text-white/40">
                Story yang kamu terbitkan akan muncul di sini.
              </p>
            </div>
          ) : (
            <div className="mt-6 space-y-3">
              {stories.map(story => (
                <article
                  key={story.id}
                  className="rounded-2xl border border-[#e7a9c6]/10 bg-[#211923]/65 p-3 sm:p-4"
                >
                  <div className="flex gap-3">
                    <div className="h-24 w-20 shrink-0 overflow-hidden rounded-xl bg-[#1b141d]">
                      {story.mediaType === 'VIDEO' ? (
                        <video
                          src={story.mediaUrl}
                          muted
                          playsInline
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <img
                          src={story.mediaUrl}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm font-semibold text-white/90">
                        {story.caption || 'Story tanpa caption'}
                      </p>

                      <p className="mt-1 text-[10px] text-white/40">
                        Berakhir{' '}
                        {new Date(story.expiresAt).toLocaleString('id-ID')}
                      </p>

                      <p className="mt-2 inline-flex items-center gap-1 text-[10px] text-white/45">
                        <Eye size={12} />
                        {story._count.views} tayangan
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2">
                    {options.map(option => {
                      const Icon = option.icon
                      const selected =
                        story.visibility === option.value

                      const isSaving = savingId === story.id

                      return (
                        <button
                          key={option.value}
                          type="button"
                          disabled={Boolean(savingId)}
                          onClick={() =>
                            void updatePrivacy(
                              story.id,
                              option.value
                            )
                          }
                          className={`flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-center transition disabled:opacity-50 ${
                            selected
                              ? 'border-[#e7a9c6]/50 bg-[#e7a9c6]/15 text-[#f3e4ee]'
                              : 'border-white/10 bg-[#1b141d]/60 text-white/50 hover:border-[#e7a9c6]/25'
                          }`}
                        >
                          {isSaving && selected ? (
                            <Loader2
                              size={15}
                              className="animate-spin"
                            />
                          ) : (
                            <Icon size={15} />
                          )}

                          <span className="text-[10px] font-semibold">
                            {option.label}
                          </span>
                        </button>
                      )
                    })}
                  </div>

                  <p className="mt-2 text-[10px] leading-4 text-white/35">
                    {
                      options.find(
                        option =>
                          option.value === story.visibility
                      )?.description
                    }
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
    
