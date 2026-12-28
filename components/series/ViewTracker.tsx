'use client'

import { useEffect } from 'react'

type ViewTrackerProps = {
  seriesSlug: string
  chapterId?: string
}

/**
 * Counts one view per item per browser tab session.
 * The server remains the source of truth; sessionStorage prevents
 * React remounts and route refreshes in the same tab from inflating counts.
 */
export default function ViewTracker({ seriesSlug, chapterId }: ViewTrackerProps) {
  useEffect(() => {
    if (!seriesSlug) return

    const track = async (key: string, url: string, method: 'GET' | 'POST') => {
      try {
        if (window.sessionStorage.getItem(key)) return
        window.sessionStorage.setItem(key, 'pending')

        const response = await fetch(url, {
          method,
          cache: 'no-store',
          keepalive: true,
        })

        if (response.ok) {
          window.sessionStorage.setItem(key, 'counted')
        } else {
          window.sessionStorage.removeItem(key)
        }
      } catch {
        try {
          window.sessionStorage.removeItem(key)
        } catch {
          // Storage can be unavailable in private or restricted browser contexts.
        }
      }
    }

    void track(
      `ellaria:view:series:${seriesSlug}`,
      `/api/series/${encodeURIComponent(seriesSlug)}`,
      'GET'
    )

    if (chapterId) {
      void track(
        `ellaria:view:chapter:${chapterId}`,
        `/api/chapters/${encodeURIComponent(chapterId)}/view`,
        'POST'
      )
    }
  }, [seriesSlug, chapterId])

  return null
}
