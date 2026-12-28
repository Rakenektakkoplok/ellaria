'use client'

import { useEffect, useState } from 'react'

type Props = {
  seriesId: string
  initialAverage: number
}

export default function SeriesRatingAverage({ seriesId, initialAverage }: Props) {
  const [average, setAverage] = useState(initialAverage)

  useEffect(() => {
    setAverage(initialAverage)
  }, [seriesId, initialAverage])

  useEffect(() => {
    const handleChange = (event: Event) => {
      const detail = (event as CustomEvent<{ seriesId?: string; average?: number }>).detail
      if (detail?.seriesId !== seriesId || typeof detail.average !== 'number') return
      setAverage(detail.average)
    }

    window.addEventListener('ellaria:rating-change', handleChange)
    return () => window.removeEventListener('ellaria:rating-change', handleChange)
  }, [seriesId])

  return <>{average.toFixed(1)}</>
}
