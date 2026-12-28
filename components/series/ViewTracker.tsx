'use client'

import { useEffect, useRef } from 'react'

type ViewTrackerProps = {
  chapterId: string
}

/** Counts each reader visit once, including revisits in the same tab. */
export default function ViewTracker({ chapterId }: ViewTrackerProps) {
  const trackedRef = useRef(false)

  useEffect(() => {
    if (!chapterId || trackedRef.current) return
    trackedRef.current = true
    let active = true

    fetch(`/api/chapters/${encodeURIComponent(chapterId)}/view`, {
      method: 'POST',
      cache: 'no-store',
      keepalive: true,
    })
      .catch(() => {
        if (active) trackedRef.current = false
      })

    return () => {
      active = false
    }
  }, [chapterId])

  return null
}
