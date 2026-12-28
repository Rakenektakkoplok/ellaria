'use client'

import { useEffect, useState } from 'react'

type SeriesViewCountProps = {
  seriesSlug: string
  initialViews: number
}

export default function SeriesViewCount({
  seriesSlug,
  initialViews,
}: SeriesViewCountProps) {
  const [views, setViews] = useState(initialViews)

  useEffect(() => {
    if (!seriesSlug) return

    const key = `ellaria:view:series:${seriesSlug}`
    try {
      if (window.sessionStorage.getItem(key)) return
      window.sessionStorage.setItem(key, 'pending')
    } catch {
      // Continue tracking even when browser storage is restricted.
    }

    let active = true

    fetch(`/api/series/${encodeURIComponent(seriesSlug)}`, {
      method: 'GET',
      cache: 'no-store',
      keepalive: true,
    })
      .then((response) => {
        if (!response.ok) throw new Error('View tracking failed')
        if (active) setViews((current) => current + 1)
        try {
          window.sessionStorage.setItem(key, 'counted')
        } catch {
          // The server-side increment still succeeded.
        }
      })
      .catch(() => {
        try {
          window.sessionStorage.removeItem(key)
        } catch {
          // Ignore unavailable browser storage.
        }
      })

    return () => {
      active = false
    }
  }, [seriesSlug])

  return <>{views.toLocaleString('id-ID')}</>
}
