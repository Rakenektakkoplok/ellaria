'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'

type BannerItem = {
  id: string
  title: string | null
  description?: string | null
  image: string
  link?: string | null
  order?: number
  isPinned?: boolean
  isActive: boolean
}

interface BannersApiResponse {
  success?: boolean
  data?: unknown
}

const ROTATION_INTERVAL_MS = 6000
const FALLBACK_LINK = '/discover'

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
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    async function loadBanners() {
      try {
        const response = await fetch('/api/banners', { cache: 'no-store', signal: controller.signal })
        if (!response.ok) throw new Error(`HTTP error ${response.status}`)
        const payload = (await response.json()) as BannersApiResponse
        if (!payload || payload.success !== true || !Array.isArray(payload.data)) throw new Error('Invalid banners API response')
        if (controller.signal.aborted) return
        const valid = payload.data.filter(isValidBannerItem)
          .sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || (a.order ?? 0) - (b.order ?? 0))
        setBanners(valid)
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
    if (paused || banners.length <= 1) return
    const timer = window.setInterval(() => setActive(current => (current + 1) % banners.length), ROTATION_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [banners.length, paused])

  const safeIndex = banners.length ? active % banners.length : 0
  const banner = banners[safeIndex] ?? null
  const canNavigate = banners.length > 1
  const title = banner?.title?.trim() || 'Jelajahi Dunia Cerita'
  const description = banner?.description?.trim() || 'Temukan manga, manhwa, manhua, dan cerita pilihan di Ellaria.'
  const href = safeInternalLink(banner?.link)

  const previous = () => canNavigate && setActive(current => (current - 1 + banners.length) % banners.length)
  const next = () => canNavigate && setActive(current => (current + 1) % banners.length)

  return (
    <section aria-label="Karya pilihan Ellaria" className="px-3 py-2 sm:px-4 sm:py-3">
      <div className="relative mx-auto aspect-video max-w-7xl overflow-hidden rounded-[22px] border border-[#97a7d3]/45 bg-[#97a7d3] shadow-[0_12px_32px_rgba(22,36,62,0.16)]">
        {banner?.image ? (
          <img key={banner.id} src={banner.image} alt="" loading="eager" fetchPriority="high" decoding="async" className="absolute inset-0 h-full w-full object-cover animate-[ellaria-banner-fade_.65s_ease-out]" />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#97a7d3] via-[#b9c6df] to-[#dfe6e9]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#17243c]/90 via-[#17243c]/60 to-[#17243c]/10" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#17243c]/85 via-[#17243c]/15 to-[#17243c]/20" />

        <Link href={href} aria-label={`Buka karya: ${title}`} className="absolute inset-0 z-[1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-5px] focus-visible:outline-white" />

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] p-4 sm:p-6 md:p-8">
          <span className="inline-flex rounded-full border border-white/50 bg-[#dfe6e9]/90 px-3 py-1 text-[8px] font-bold uppercase tracking-[0.12em] text-[#263653] shadow-sm backdrop-blur-md sm:text-[9px]">
            Editor&apos;s Pick
          </span>
          <h1 className="mt-2 max-w-2xl line-clamp-2 font-[var(--font-dm-serif)] text-xl leading-tight text-[#DFE6E9] drop-shadow-[0_2px_8px_rgba(10,18,35,0.95)] sm:text-2xl md:text-4xl">
            {isLoading ? 'Memuat karya pilihan...' : hasError ? 'Jelajahi Ellaria' : title}
          </h1>
          <p className="mt-1.5 max-w-xl line-clamp-2 text-[10px] leading-relaxed text-[#DFE6E9]/95 drop-shadow-[0_1px_5px_rgba(10,18,35,0.95)] sm:text-xs md:text-sm">
            {isLoading ? 'Sedang mengambil karya pilihan.' : hasError ? 'Karya pilihan belum dapat dimuat saat ini.' : description}
          </p>
        </div>

        {canNavigate && (
          <div className="absolute right-3 top-3 z-[3] flex items-center gap-1.5 sm:right-4 sm:top-4">
            <button type="button" onClick={previous} aria-label="Banner sebelumnya" className="flex h-8 w-8 items-center justify-center rounded-full border border-white/35 bg-[#17243c]/70 text-[#DFE6E9] backdrop-blur-md transition hover:bg-[#17243c]/90">
              <ChevronLeft size={16} />
            </button>
            <button type="button" onClick={() => setPaused(value => !value)} aria-label={paused ? 'Lanjutkan carousel' : 'Jeda carousel'} aria-pressed={paused} className="flex h-8 w-8 items-center justify-center rounded-full border border-white/35 bg-[#17243c]/40 text-[#DFE6E9] backdrop-blur-md transition hover:bg-[#17243c]/90">
              {paused ? <Play size={13} /> : <Pause size={13} />}
            </button>
            <button type="button" onClick={next} aria-label="Banner berikutnya" className="flex h-8 w-8 items-center justify-center rounded-full border border-white/35 bg-[#17243c]/40 text-[#DFE6E9] backdrop-blur-md transition hover:bg-[#17243c]/90">
              <ChevronRight size={16} />
            </button>
          </div>
        )}

        {canNavigate && (
          <div className="pointer-events-none absolute bottom-3 right-4 z-[3] flex gap-1.5 sm:bottom-4 sm:right-6">
            {banners.map((item, index) => (
              <span key={item.id} className={`h-1.5 rounded-full transition-all ${index === safeIndex ? 'w-6 bg-white' : 'w-1.5 bg-white/55'}`} />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
