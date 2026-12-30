'use client'

import { useEffect, useState } from 'react'

type Props = {
  seriesId: string
  initialCount: number
}

export default function SeriesBookmarkCount({ seriesId, initialCount }: Props) {
  const [count, setCount] = useState(initialCount)

  useEffect(() => {
    setCount(initialCount)
  }, [seriesId, initialCount])

  useEffect(() => {
    const handleChange = (event: Event) => {
      const detail = (event as CustomEvent<{ seriesId?: string; delta?: number }>).detail
      const delta = detail?.delta
      if (detail?.seriesId !== seriesId || typeof delta !== 'number') return
      setCount((current) => Math.max(0, current + delta))
    }

    window.addEventListener('ellaria:bookmark-change', handleChange)
    return () => window.removeEventListener('ellaria:bookmark-change', handleChange)
  }, [seriesId])

  return <>{count.toLocaleString('id-ID')}</>
}
