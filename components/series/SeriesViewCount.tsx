'use client'

import { useEffect, useRef, useState } from 'react'

type SeriesViewCountProps = {
  seriesSlug: string
  initialViews: number
}

export default function SeriesViewCount({
  seriesSlug,
  initialViews,
}: SeriesViewCountProps) {
  const [views, setViews] = useState(initialViews)
  const trackedRef = useRef<string | null>(null)

  useEffect(() => {
    setViews(initialViews)
  }, [seriesSlug, initialViews])

  useEffect(() => {
    if (!seriesSlug || trackedRef.current === seriesSlug) return
    trackedRef.current = seriesSlug
    let active = true

    fetch(`/api/series/${encodeURIComponent(seriesSlug)}/view`, {
      method: 'POST',
      cache: 'no-store',
      keepalive: true,
    })
      .then((response) => {
        if (!response.ok) throw new Error('View tracking failed')
        if (active) setViews((current) => current + 1)
      })
      .catch(() => {
        if (active && trackedRef.current === seriesSlug) trackedRef.current = null
      })

    return () => {
      active = false
    }
  }, [seriesSlug])

  return <>{views.toLocaleString('id-ID')}</>
}
