'use client'

import { useEffect } from 'react'

type ViewTrackerProps = {
  chapterId: string
}

/** Counts one chapter view per browser tab session. */
export default function ViewTracker({ chapterId }: ViewTrackerProps) {
  useEffect(() => {
    if (!chapterId) return

    const key = `ellaria:view:chapter:${chapterId}`
    try {
      if (window.sessionStorage.getItem(key)) return
      window.sessionStorage.setItem(key, 'pending')
    } catch {
      // Continue tracking when browser storage is restricted.
    }

    let active = true

    fetch(`/api/chapters/${encodeURIComponent(chapterId)}/view`, {
      method: 'POST',
      cache: 'no-store',
      keepalive: true,
    })
      .then((response) => {
        if (!response.ok) throw new Error('Chapter view tracking failed')
        try {
          window.sessionStorage.setItem(key, 'counted')
        } catch {
          // The server-side increment still succeeded.
        }
      })
      .catch(() => {
        if (!active) return
        try {
          window.sessionStorage.removeItem(key)
        } catch {
          // Ignore unavailable browser storage.
        }
      })

    return () => {
      active = false
    }
  }, [chapterId])

  return null
}
