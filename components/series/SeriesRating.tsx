
'use client'

import { useEffect, useState } from 'react'
import { Star } from 'lucide-react'

type RatingData = {
  average: number
  total: number
  myRating: number | null
}

type Props = {
  seriesId: string
  initialAverage: number
}

export default function SeriesRating({
  seriesId,
  initialAverage,
}: Props) {
  const [data, setData] = useState<RatingData>({
    average: initialAverage,
    total: 0,
    myRating: null,
  })
  const [hovered, setHovered] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    setData({ average: initialAverage, total: 0, myRating: null })
    setLoading(true)
    setMessage('')

    async function loadRating() {
      try {
        const response = await fetch(
          `/api/series/rating?seriesId=${encodeURIComponent(seriesId)}`,
          { cache: 'no-store' }
        )

        const result = await response.json()

        if (active && response.ok && result.success) {
          setData(result.data)
        }
      } catch {
        if (active) setMessage('Rating belum dapat dimuat.')
      } finally {
        if (active) setLoading(false)
      }
    }

    loadRating()

    return () => {
      active = false
    }
  }, [seriesId])

  async function submitRating(value: number) {
    if (saving) return

    setSaving(true)
    setMessage('')

    try {
      const response = await fetch('/api/series/rating', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seriesId,
          rating: value,
        }),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        setMessage(result.message || 'Gagal menyimpan rating.')
        return
      }

      setData(result.data)
      window.dispatchEvent(new CustomEvent('ellaria:rating-change', {
        detail: { seriesId, average: result.data.average },
      }))
      setMessage('Rating berhasil disimpan.')
    } catch {
      setMessage('Koneksi bermasalah. Coba lagi.')
    } finally {
      setSaving(false)
    }
  }

  const displayedRating = hovered || data.myRating || 0

  return (
    <section className="rounded-xl border border-[#9FB8D4]/10 bg-[#1B2A3D]/55 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-cambria text-sm tracking-wide text-[#E5EDF4]">
            Rating Pembaca
          </h2>
          <p className="mt-0.5 font-lucida-bright text-[10px] text-[#9FB8D4]">
            Bagikan penilaianmu untuk series ini.
          </p>
        </div>

        <div className="rounded-lg border border-[#d9c28d]/15 bg-[#d9c28d]/[0.07] px-2 py-1 text-right">
          <div className="flex items-center justify-end gap-1.5">
            <Star size={15} className="fill-[#d9c28d] text-[#d9c28d]" />
            <span className="text-sm font-bold text-[#f2dfad]">
              {data.average.toFixed(1)}
            </span>
            <span className="text-[10px] text-[#9FB8D4]">/ 5</span>
          </div>
          <p className="text-[10px] text-[#9FB8D4]">
            {data.total} penilai
          </p>
        </div>
      </div>

      <div className="mt-2.5 rounded-lg border border-[#9FB8D4]/10 bg-[#1B2A3D]/45 p-2">
        <p className="mb-1.5 text-[10px] font-medium text-[#B8CDE2]">
          {data.myRating
            ? 'Ubah rating kamu'
            : 'Berikan rating kamu'}
        </p>

        <div className="flex items-center gap-2">
          {[1, 2, 3, 4, 5].map((value) => {
            const active = value <= displayedRating

            return (
              <button
                key={value}
                type="button"
                disabled={saving || loading}
                aria-label={`Beri rating ${value} dari 5`}
                onMouseEnter={() => setHovered(value)}
                onMouseLeave={() => setHovered(0)}
                onFocus={() => setHovered(value)}
                onBlur={() => setHovered(0)}
                onClick={() => submitRating(value)}
                className="rounded-md p-1 transition hover:scale-105 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Star
                  size={21}
                  className={
                    active
                      ? 'fill-[#e6ca8b] text-[#e6ca8b]'
                      : 'text-[#9FB8D4]'
                  }
                />
              </button>
            )
          })}
        </div>

        <p className="mt-1 text-[9px] text-[#9FB8D4]">
          {loading
            ? 'Memuat rating...'
            : saving
              ? 'Menyimpan rating...'
              : data.myRating
                ? `Rating kamu: ${data.myRating}/5`
                : 'Pilih bintang untuk memberi penilaian.'}
        </p>
      </div>

      {message && (
        <p
          aria-live="polite"
          className="mt-3 text-[11px] text-[#DCE7F2]"
        >
          {message}
        </p>
      )}
    </section>
  )
}
    
