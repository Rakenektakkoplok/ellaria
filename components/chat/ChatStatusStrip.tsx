'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Plus, Loader2, CircleUserRound } from 'lucide-react'

type Story = {
  id: string
  hasViewed: boolean
  user: {
    id: string
    username: string
    displayName: string | null
    avatar: string | null
  }
}

type StoryGroup = {
  user: Story['user']
  firstStoryId: string
  hasUnseen: boolean
}

export default function ChatStatusStrip({ userId }: { userId: string }) {
  const [stories, setStories] = useState<Story[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      try {
        const response = await fetch('/api/stories?limit=60', {
          cache: 'no-store',
          signal: controller.signal,
        })
        if (!response.ok) return

        const result = await response.json()
        if (result?.success && Array.isArray(result.stories)) {
          setStories(result.stories)
        }
      } catch (error) {
        if (error instanceof Error && error.name !== 'AbortError') {
          console.error('Gagal memuat status chat:', error)
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void load()
    return () => controller.abort()
  }, [])

  const groups = useMemo(() => {
    const map = new Map<string, StoryGroup>()

    for (const story of stories) {
      const existing = map.get(story.user.id)
      if (existing) {
        existing.hasUnseen ||= !story.hasViewed
      } else {
        map.set(story.user.id, {
          user: story.user,
          firstStoryId: story.id,
          hasUnseen: !story.hasViewed,
        })
      }
    }

    return Array.from(map.values())
  }, [stories])

  const ownStory = groups.find((group) => group.user.id === userId)
  const otherStories = groups.filter((group) => group.user.id !== userId)

  return (
    <section className="mb-4 rounded-2xl border border-white/[0.08] bg-white/[0.025] px-3 py-3">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white/90">Status</h2>
          <p className="mt-0.5 text-[10px] text-white/40">Momen komunitas selama 24 jam</p>
        </div>
        <Link href="/discover/stories" className="text-[11px] font-semibold text-sky-200/80 transition hover:text-sky-100">
          Lihat semua
        </Link>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-1">
        <Link
          href={ownStory ? `/discover/stories?story=${encodeURIComponent(ownStory.firstStoryId)}` : '/discover/stories/create'}
          className="flex w-[66px] shrink-0 flex-col items-center gap-1.5"
          aria-label={ownStory ? 'Lihat status kamu' : 'Buat status'}
        >
          <span className={`relative flex h-[58px] w-[58px] items-center justify-center rounded-full border p-[3px] ${ownStory ? 'border-sky-200/70 bg-sky-200/15' : 'border-dashed border-sky-100/35 bg-sky-100/[0.04]'}`}>
            <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full border-2 border-[#0c1421] bg-[#17283a] text-sky-100">
              {ownStory?.user.avatar ? <img src={ownStory.user.avatar} alt="" className="h-full w-full object-cover" /> : <CircleUserRound size={23} />}
            </span>
            {!ownStory && <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#0c1421] bg-sky-200 text-[#0c1421]"><Plus size={12} /></span>}
          </span>
          <span className="w-full truncate text-center text-[10px] text-white/65">Status kamu</span>
        </Link>

        {loading ? (
          <div className="flex h-[76px] items-center gap-2 px-2 text-[10px] text-white/40">
            <Loader2 size={14} className="animate-spin" /> Memuat status
          </div>
        ) : otherStories.length === 0 ? (
          <div className="flex min-w-0 items-center px-2 text-[10px] text-white/35">
            Belum ada status baru.
          </div>
        ) : (
          otherStories.slice(0, 14).map((group) => (
            <Link
              key={group.user.id}
              href={`/discover/stories?story=${encodeURIComponent(group.firstStoryId)}`}
              className="flex w-[66px] shrink-0 flex-col items-center gap-1.5"
              aria-label={`Lihat status ${group.user.displayName || group.user.username}`}
            >
              <span className={`flex h-[58px] w-[58px] items-center justify-center rounded-full border p-[3px] ${group.hasUnseen ? 'border-sky-200/80 bg-sky-200/15' : 'border-white/20 bg-white/[0.04]'}`}>
                <span className="h-full w-full overflow-hidden rounded-full border-2 border-[#0c1421] bg-[#17283a]">
                  {group.user.avatar ? <img src={group.user.avatar} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center text-sm font-semibold text-sky-100">{(group.user.displayName || group.user.username).slice(0, 1).toUpperCase()}</span>}
                </span>
              </span>
              <span className="w-full truncate text-center text-[10px] text-white/65">{group.user.displayName || group.user.username}</span>
            </Link>
          ))
        )}
      </div>
    </section>
  )
}
