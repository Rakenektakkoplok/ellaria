
'use client'

import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Eye, Lock, Users, X } from 'lucide-react'

type StoryItem = {
  id: string
  mediaUrl: string
  mediaType: 'IMAGE' | 'VIDEO'
  caption: string | null
  visibility: 'PUBLIC' | 'FOLLOWERS' | 'PRIVATE'
  createdAt: string
  user: {
    username: string
    displayName: string | null
    avatar: string | null
  }
  _count: { views: number }
}

const privacyLabels = {
  PUBLIC: 'Publik',
  FOLLOWERS: 'Pengikut',
  PRIVATE: 'Pribadi',
}

export default function ProfileStories({
  stories,
  isOwner,
}: {
  stories: StoryItem[]
  isOwner: boolean
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const [viewCounts, setViewCounts] = useState<Record<string, number>>({})
  const [loadingView, setLoadingView] = useState(false)

  async function openStory(index: number) {
    setActiveIndex(index)
    const story = stories[index]
    if (!story) return

    setLoadingView(true)
    try {
      const response = await fetch(
        `/api/stories/${encodeURIComponent(story.id)}/view`,
        { method: 'POST' }
      )
      const data = await response.json()

      if (response.ok && data.success && typeof data.viewCount === 'number') {
        setViewCounts(current => ({
          ...current,
          [story.id]: data.viewCount,
        }))
      }
    } catch {
      // Story tetap dapat dilihat jika pencatatan tayangan gagal.
    } finally {
      setLoadingView(false)
    }
  }

  function closeStory() {
    setActiveIndex(null)
  }

  function moveStory(direction: number) {
    if (activeIndex === null) return
    const next = activeIndex + direction

    if (next < 0 || next >= stories.length) {
      closeStory()
      return
    }

    void openStory(next)
  }

  useEffect(() => {
    if (activeIndex === null) return
    const currentIndex = activeIndex

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setActiveIndex(null)
        return
      }

      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return

      event.preventDefault()
      const target = currentIndex + (event.key === 'ArrowRight' ? 1 : -1)
      const nextStory = stories[target]

      if (!nextStory) {
        setActiveIndex(null)
        return
      }

      setActiveIndex(target)
      setLoadingView(true)
      void fetch(`/api/stories/${encodeURIComponent(nextStory.id)}/view`, {
        method: 'POST',
      })
        .then(response => response.json())
        .then(data => {
          if (data?.success && typeof data.viewCount === 'number') {
            setViewCounts(current => ({ ...current, [nextStory.id]: data.viewCount }))
          }
        })
        .catch(() => undefined)
        .finally(() => setLoadingView(false))
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeIndex, stories])

  if (!stories.length) {
    if (!isOwner) return null

    return (
      <section className="mt-7 rounded-2xl border border-[#97A7D3]/10 bg-white/75 p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#263653]">Story</h2>
            <p className="mt-1 text-xs text-[#7180a0]">Belum ada Story aktif.</p>
          </div>
          <a
            href="/discover/stories/create"
            className="rounded-xl bg-[#97A7D3] px-3 py-2 text-xs font-semibold text-[#263653]"
          >
            Buat Story
          </a>
        </div>
      </section>
    )
  }

  const activeStory = activeIndex === null ? null : stories[activeIndex]

  return (
    <>
      <section className="mt-7 rounded-2xl border border-[#97A7D3]/10 bg-white/75 p-4 backdrop-blur-xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#263653]">Story</h2>
            <p className="mt-1 text-xs text-[#7180a0]">
              {stories.length} Story aktif
            </p>
          </div>

          {isOwner && (
            <a
              href="/settings/story-privacy"
              className="text-xs text-[#97A7D3] hover:text-[#263653]"
            >
              Atur privasi
            </a>
          )}
        </div>

        <div className="flex gap-4 overflow-x-auto pb-2">
          {stories.map((story, index) => (
            <button
              key={story.id}
              type="button"
              onClick={() => void openStory(index)}
              aria-label={`Buka Story ${index + 1} dari ${stories.length}`}
              className="flex w-[76px] shrink-0 flex-col items-center gap-2 text-center transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#97A7D3] focus-visible:ring-offset-4 focus-visible:ring-offset-white"
            >
              <span className="h-[68px] w-[68px] rounded-full border-2 border-[#97A7D3] p-1">
                <span className="block h-full w-full overflow-hidden rounded-full bg-[#DFE6E9]">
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
                </span>
              </span>
              <span className="max-w-full truncate text-[11px] text-[#52638E]">
                {story.caption?.trim() || 'Story'}
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] text-[#7180a0]">
                {story.visibility === 'PRIVATE' ? (
                  <Lock size={10} />
                ) : story.visibility === 'FOLLOWERS' ? (
                  <Users size={10} />
                ) : null}
                {privacyLabels[story.visibility]}
              </span>
            </button>
          ))}
        </div>
      </section>

      {activeStory && (
        <div
          className="fixed inset-0 z-[160] flex items-center justify-center bg-black/95 p-3"
          onClick={closeStory}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label={`Story dari ${activeStory.user.displayName || activeStory.user.username}`}
            className="relative flex h-[min(88vh,780px)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#DFE6E9]"
            onClick={event => event.stopPropagation()}
          >
            <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between bg-gradient-to-b from-black/75 to-transparent p-4">
              <div className="flex min-w-0 items-center gap-3">
                {activeStory.user.avatar ? (
                  <img
                    src={activeStory.user.avatar}
                    alt=""
                    className="h-9 w-9 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#4b3947] text-sm">
                    {activeStory.user.username.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[#263653]">
                    {activeStory.user.displayName || activeStory.user.username}
                  </p>
                  <p className="text-[10px] text-[#263653]/55">
                    {new Date(activeStory.createdAt).toLocaleString('id-ID')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeStory}
                aria-label="Tutup Story"
                className="rounded-full bg-black/30 p-2 text-[#263653]"
              >
                <X size={19} />
              </button>
            </div>

            <div className="flex min-h-0 flex-1 items-center justify-center bg-black">
              {activeStory.mediaType === 'VIDEO' ? (
                <video
                  key={activeStory.id}
                  src={activeStory.mediaUrl}
                  controls
                  autoPlay
                  playsInline
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <img
                  src={activeStory.mediaUrl}
                  alt={activeStory.caption || 'Story'}
                  className="max-h-full max-w-full object-contain"
                />
              )}
            </div>

            {activeStory.caption && (
              <p className="bg-[#DFE6E9] px-4 py-3 text-sm leading-6 text-[#263653]/85">
                {activeStory.caption}
              </p>
            )}

            <div className="flex items-center justify-between border-t border-white/10 px-4 py-3">
              <span className="inline-flex items-center gap-2 text-xs text-[#263653]/50">
                <Eye size={14} />
                {viewCounts[activeStory.id] ?? activeStory._count.views} tayangan
                {loadingView ? ' · Memuat' : ''}
              </span>
              <span className="text-[10px] text-[#7180a0]">
                {privacyLabels[activeStory.visibility]}
              </span>
            </div>

            {stories.length > 1 && (
              <div className="absolute inset-y-1/2 left-0 right-0 z-20 flex -translate-y-1/2 justify-between px-2 pointer-events-none">
                <button
                  type="button"
                  onClick={() => moveStory(-1)}
                  aria-label="Story sebelumnya"
                  className="pointer-events-auto rounded-full bg-black/45 p-2 text-[#263653]"
                >
                  <ChevronLeft size={20} />
                </button>
                <button
                  type="button"
                  onClick={() => moveStory(1)}
                  aria-label="Story berikutnya"
                  className="pointer-events-auto rounded-full bg-black/45 p-2 text-[#263653]"
                >
                  <ChevronRight size={20} />
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </>
  )
}
    
