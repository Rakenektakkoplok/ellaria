'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'

type BannerItem = {
  id: string
  title: string | null
  description?: string | null
  image: string
  link?: string | null
  order?: number
  isActive: boolean
}

interface BannersApiResponse {
  success?: boolean
  data?: unknown
}

const ROTATION_INTERVAL_MS = 6000
const FALLBACK_LINK = '/discover'
const FALLBACK_TITLE = 'Jelajahi Dunia Cerita'
const FALLBACK_DESCRIPTION = 'Temukan manga, manhwa, manhua, dan cerita pilihan di Ellaria.'

function isValidBannerItem(value: unknown): value is BannerItem {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return typeof record.id === 'string' &&
    (typeof record.title === 'string' || record.title === null) &&
    typeof record.image === 'string' &&
    record.isActive === true &&
    (record.description === undefined || record.description === null || typeof record.description === 'string') &&
    (record.link === undefined || record.link === null || typeof record.link === 'string')
}

function safeInternalLink(value?: string | null) {
  const link = value?.trim() || ''
  return link.startsWith('/') && !link.startsWith('//') ? link : FALLBACK_LINK
}

export default function Banner() {
  const [banners, setBanners] = useState<BannerItem[]>([])
  const [active, setActive] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [hasError, setHasError] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    async function loadBanners() {
      try {
        const response = await fetch('/api/banners', { cache: 'no-store', signal: controller.signal })
        if (!response.ok) throw new Error(`HTTP error ${response.status}`)
        const payload = (await response.json()) as BannersApiResponse
        if (!payload || payload.success !== true || !Array.isArray(payload.data)) throw new Error('Invalid banners API response')
        if (controller.signal.aborted) return
        setBanners(payload.data.filter(isValidBannerItem))
        setActive(0)
        setHasError(false)
      } catch (error) {
        if (controller.signal.aborted) return
        console.error('Failed to fetch banners:', error)
        setBanners([])
        setActive(0)
        setHasError(true)
      } finally {
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }
    void loadBanners()
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (banners.length <= 1) return
    const timer = window.setInterval(() => setActive(current => (current + 1) % banners.length), ROTATION_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [banners.length])

  const safeIndex = banners.length ? active % banners.length : 0
  const banner = banners[safeIndex] ?? null
  const canNavigate = banners.length > 1
  const title = banner?.title?.trim() || FALLBACK_TITLE
  const description = banner?.description?.trim() || FALLBACK_DESCRIPTION
  const href = safeInternalLink(banner?.link)

  const previous = () => canNavigate && setActive(current => (current - 1 + banners.length) % banners.length)
  const next = () => canNavigate && setActive(current => (current + 1) % banners.length)

  return (
    <section className="px-3 py-3 sm:px-4 sm:py-4">
      <div className="relative mx-auto grid max-w-7xl overflow-hidden rounded-[20px] border border-slate-100/15 bg-[#241d27] shadow-[0_6px_18px_rgba(0,0,0,0.18)] md:grid-cols-[1fr_1fr]">
        <div className="relative order-1 min-h-[160px] overflow-hidden bg-gradient-to-br from-[#4b3947] via-[#1B2A3D] to-[#241d27] sm:min-h-[210px] md:order-2 md:min-h-[280px]">
          {banner?.image && (
            <img
              key={banner.id}
              src={banner.image}
              alt={title}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover"
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#241d27]/25 via-transparent to-[#241d27]/10" />
          {canNavigate && (
            <>
              <button type="button" onClick={previous} aria-label="Banner sebelumnya" className="absolute left-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-[#1b1720]/45 text-white backdrop-blur-md transition hover:bg-[#1b1720]/70">
                <ChevronLeft size={18} />
              </button>
              <button type="button" onClick={next} aria-label="Banner berikutnya" className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-[#1b1720]/45 text-white backdrop-blur-md transition hover:bg-[#1b1720]/70">
                <ChevronRight size={18} />
              </button>
              <div className="absolute bottom-3 left-0 right-0 flex justify-center gap-1.5">
                {banners.map((item, index) => (
                  <button key={item.id} type="button" onClick={() => setActive(index)} aria-label={`Pilih banner ${index + 1}`} aria-current={index === safeIndex} className={`h-1.5 rounded-full transition-all ${index === safeIndex ? 'w-7 bg-slate-100' : 'w-1.5 bg-white/55'}`} />
                ))}
              </div>
            </>
          )}
          {!banner?.image && (
            <div className="absolute inset-0 flex items-center justify-center px-6 text-center text-xs text-white/50">
              {isLoading ? 'Memuat gambar pilihan...' : hasError ? 'Gambar banner belum dapat dimuat.' : 'Pilih karya unggulan untuk ditampilkan di sini.'}
            </div>
          )}
        </div>

        <div className="relative order-2 flex min-w-0 flex-col items-start justify-center px-4 py-5 sm:px-6 sm:py-7 md:order-1 md:px-8">
          <span className="inline-flex rounded-full border border-slate-100/20 bg-slate-100/[0.1] px-3 py-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-slate-100/90">
            {isLoading ? 'Ellaria Featured' : hasError ? 'Ellaria' : 'Featured Comic & Novel'}
          </span>
          <h1 className="mt-2 max-w-xl font-[var(--font-dm-serif)] text-xl leading-tight text-white sm:text-2xl md:text-3xl">
            {isLoading ? 'Memuat karya...' : hasError ? 'Banner belum tersedia' : title}
          </h1>
          <p className="mt-2 max-w-lg text-xs leading-relaxed text-white/65 sm:text-sm">
            {isLoading ? 'Sedang mengambil karya pilihan.' : hasError ? 'Coba muat ulang halaman beberapa saat lagi.' : description}
          </p>
          {!isLoading && !hasError && banner && (
            <Link href={href} className="mt-4 inline-flex items-center gap-2 rounded-xl border border-slate-100/25 bg-slate-100/[0.16] px-4 py-2.5 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] transition hover:bg-slate-100/[0.25]">
              Baca Sekarang <span aria-hidden="true">›</span>
            </Link>
          )}
        </div>
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent" />
      </div>
    </section>
  )
}
