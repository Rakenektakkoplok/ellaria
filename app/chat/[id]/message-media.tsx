
'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'

type MediaItem = {
  id: string
  type: string
  url?: string
}

type Props = {
  conversationId: string
  media: MediaItem[]
  storyReply?: boolean
}

export default function MessageMedia({
  conversationId,
  media,
  storyReply = false,
}: Props) {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState<Record<string, boolean>>({})

  useEffect(() => {
    const controller = new AbortController()

    async function loadMedia() {
      setUrls({})
      setFailed({})

      const entries = await Promise.all(
        media.map(async (item) => {
          try {
            const response = await fetch(
              `/api/messages/conversations/${encodeURIComponent(conversationId)}/media/${encodeURIComponent(item.id)}`,
              {
                cache: 'no-store',
                signal: controller.signal,
              }
            )

            const result = await response.json()

            if (!response.ok || !result.success || !result.data?.url) {
              throw new Error('Media tidak tersedia')
            }

            return [item.id, result.data.url] as const
          } catch {
            if (!controller.signal.aborted) {
              setFailed((current) => ({
                ...current,
                [item.id]: true,
              }))
            }

            return null
          }
        })
      )

      if (controller.signal.aborted) return

      const nextUrls: Record<string, string> = {}

      for (const entry of entries) {
        if (entry) nextUrls[entry[0]] = entry[1]
      }

      setUrls(nextUrls)
    }

    if (media.length > 0) {
      void loadMedia()
    } else {
      setUrls({})
      setFailed({})
    }

    return () => controller.abort()
  }, [conversationId, media])

  if (!media.length) return null

  return (
    <div className="mt-2">
      {storyReply && (
        <div className="mb-2 flex items-center gap-2 rounded-lg border border-rose-200/20 bg-rose-200/[0.08] px-2.5 py-2 text-[10px] font-medium text-rose-100">
          <span className="flex h-5 w-5 items-center justify-center rounded-md bg-rose-200/15">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              className="h-3 w-3"
            >
              <rect x="4" y="3" width="16" height="18" rx="3" />
              <path d="M8 8h8M8 12h5" />
            </svg>
          </span>
          Membalas Story
        </div>
      )}

      <div className="grid gap-2">
        {media.map((item) => {
          const url = urls[item.id]
          const isVideo = item.type === 'VIDEO'

          if (failed[item.id]) {
            return (
              <div
                key={item.id}
                className="flex min-h-20 items-center justify-center rounded-xl bg-black/10 px-4 text-xs opacity-60"
              >
                Media tidak dapat dimuat
              </div>
            )
          }

          if (!url) {
            return (
              <div
                key={item.id}
                className="flex min-h-24 items-center justify-center rounded-xl bg-black/10"
              >
                <Loader2 size={18} className="animate-spin opacity-60" />
              </div>
            )
          }

          if (isVideo) {
            return (
              <video
                key={item.id}
                src={url}
                controls
                playsInline
                preload="metadata"
                className="max-h-80 w-full rounded-xl bg-black object-contain"
              />
            )
          }

          return (
            <a
              key={item.id}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="block overflow-hidden rounded-xl"
            >
              <img
                src={url}
                alt="Media pesan"
                loading="lazy"
                className="max-h-80 w-full object-contain"
              />
            </a>
          )
        })}
      </div>
    </div>
  )
}
    
