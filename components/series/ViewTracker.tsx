'use client'

import { useEffect, useRef } from 'react'

type ViewTrackerProps = {
  chapterId: string
}

/** Counts each reader visit once, including revisits in the same tab. */
export default function ViewTracker({ chapterId }: ViewTrackerProps) {
  const trackedRef = useRef<string | null>(null)

  useEffect(() => {
    if (!chapterId || trackedRef.current === chapterId) return
    trackedRef.current = chapterId
    let active = true

    fetch(`/api/chapters/${encodeURIComponent(chapterId)}/view`, {
      method: 'POST',
      cache: 'no-store',
      keepalive: true,
    })
      .then((response) => {
        if (!response.ok) throw new Error('Chapter view tracking failed')
      })
      .catch(() => {
        if (active && trackedRef.current === chapterId) trackedRef.current = null
      })

    return () => {
      active = false
    }
  }, [chapterId])

  return null
}
