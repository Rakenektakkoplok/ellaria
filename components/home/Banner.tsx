
'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'

type BannerItem = {
  id: string
  title: string
  image: string
  link?: string | null
  order?: number
  isActive: boolean
  createdAt?: string
  updatedAt?: string
}

interface BannersApiResponse {
  success?: boolean
  data?: unknown
}

const ROTATION_INTERVAL_MS = 6000
const FALLBACK_LINK = '/new-update'
const FALLBACK_TITLE = 'Jelajahi Dunia Cerita'

function isValidBannerItem(value: unknown): value is BannerItem {
  if (typeof value !== 'object' || value === null) return false

  const record = value as Record<string, unknown>

  return (
    typeof record.id === 'string' &&
    typeof record.title === 'string' &&
    typeof record.image === 'string' &&
    record.isActive === true &&
    (record.link === undefined ||
      record.link === null ||
      typeof record.link === 'string')
  )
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
        const response = await fetch('/api/banners', {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        })

        if (!response.ok) {
          throw new Error(`HTTP error ${response.status}`)
        }

        const payload = (await response.json()) as BannersApiResponse

        if (
          typeof payload !== 'object' ||
          payload === null ||
          payload.success !== true ||
          !Array.isArray(payload.data)
        ) {
          throw new Error('Invalid banners API response')
        }

        const validBanners = payload.data.filter(isValidBannerItem)

        if (controller.signal.aborted) return

        setBanners(validBanners)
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

    const timer = window.setInterval(() => {
      setActive((current) => (current + 1) % banners.length)
    }, ROTATION_INTERVAL_MS)

    return () => window.clearInterval(timer)
  }, [banners.length])

  const safeIndex = banners.length > 0 ? active % banners.length : 0
  const banner = banners[safeIndex] ?? null
  const canNavigate = banners.length > 1

  const previous = () => {
    if (!canNavigate) return
    setActive((current) => (current - 1 + banners.length) % banners.length)
  }

  const next = () => {
    if (!canNavigate) return
    setActive((current) => (current + 1) % banners.length)
  }

  const trimmedTitle = banner?.title.trim() || ''
  const trimmedLink = banner?.link?.trim() || ''

  let headingText = FALLBACK_TITLE
  let descriptionText =
    'Temukan manga, manhwa, manhua, dan cerita pilihan. Ikuti seri favoritmu dan temukan bacaan berikutnya.'
  let hrefTarget = FALLBACK_LINK

  if (isLoading) {
    headingText = 'Memuat banner...'
    descriptionText = 'Sedang mengambil data banner aktif.'
  } else if (hasError) {
    headingText = 'Gagal memuat banner.'
    descriptionText = 'Terjadi kendala saat memuat data banner.'
  } else if (!banner) {
    headingText = 'Belum ada banner aktif.'
    descriptionText = 'Belum ada banner yang tersedia untuk ditampilkan saat ini.'
  } else {
    headingText = trimmedTitle || FALLBACK_TITLE
    hrefTarget = trimmedLink || FALLBACK_LINK
  }

  const showCtaButton = !isLoading && !hasError && Boolean(banner)

  return (
    <section className="px-3 py-4 sm:px-4 sm:py-5">
      <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[24px] border border-sky-100/15 bg-slate-900/50 shadow-[0_10px_28px_rgba(0,0,0,0.22)]">
        {banner?.image ? (
          <img
            key={banner.id}
            src={banner.image}
            alt={trimmedTitle || 'Ellaria Featured'}
            loading="eager"
            fetchPriority="high"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#263e5b] via-[#17283d] to-[#0c1421]" />
        )}

        <div className="absolute inset-0 bg-gradient-to-r from-[#081522]/95 via-[#081522]/82 to-[#081522]/25" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#081522]/70 via-transparent to-[#081522]/15" />

        <div className="relative flex min-h-[260px] items-end px-5 pb-9 pt-7 sm:min-h-[300px] sm:px-10 sm:pb-10 md:min-h-[340px]">
          <div className="max-w-[min(78%,560px)] rounded-2xl border border-white/10 bg-[#081522]/35 p-3 shadow-[0_10px_35px_rgba(0,0,0,0.22)] backdrop-blur-[3px] sm:p-4">
            <span className="inline-flex rounded-full border border-sky-100/20 bg-sky-100/[0.1] px-3 py-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-sky-100/90 shadow-inner backdrop-blur-[4px]">
              Ellaria Featured
            </span>

            <h1 className="mt-4 font-[var(--font-dm-serif)] text-xl leading-tight text-white sm:text-4xl md:text-5xl">
              {headingText}
            </h1>

            <p className="mt-3 max-w-md text-xs leading-relaxed text-white/75 sm:text-sm">
              {descriptionText}
            </p>

            {showCtaButton && (
              <Link
                href={hrefTarget}
                className="mt-5 inline-flex rounded-xl border border-sky-100/25 bg-sky-100/[0.14] px-4 py-2.5 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-[4px] transition-colors hover:bg-sky-100/[0.22]"
              >
                Jelajahi Sekarang
              </Link>
            )}
          </div>
        </div>

        {canNavigate && (
          <>
            <button
              type="button"
              onClick={previous}
              aria-label="Banner sebelumnya"
              className="absolute left-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-sky-100/20 bg-slate-900/45 text-white transition-colors hover:bg-sky-100/20 sm:left-4 sm:h-9 sm:w-9"
            >
              <ChevronLeft size={18} />
            </button>

            <button
              type="button"
              onClick={next}
              aria-label="Banner berikutnya"
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-sky-100/20 bg-slate-900/45 text-white transition-colors hover:bg-sky-100/20 sm:right-4 sm:h-9 sm:w-9"
            >
              <ChevronRight size={18} />
            </button>

            <div className="absolute bottom-3 left-0 right-0 flex justify-center gap-1.5">
              {banners.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActive(index)}
                  aria-label={`Pilih banner ${index + 1}`}
                  aria-current={index === safeIndex}
                  className={`h-1.5 rounded-full transition-all ${
                    index === safeIndex
                      ? 'w-7 bg-sky-100'
                      : 'w-1.5 bg-white/45'
                  }`}
                />
              ))}
            </div>
          </>
        )}

        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent" />
      </div>
    </section>
  )
}
    
