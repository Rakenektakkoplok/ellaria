
'use client'

import { useEffect, useState } from 'react'

type BannerItem = {
  id: string
  title: string
  image: string
  link?: string | null
}

const defaultBanners: BannerItem[] = [
  {
    id: 'default-1',
    title: 'Temukan Cerita Favoritmu di Ellaria',
    image: '',
    link: '/new-update',
  },
]

export default function Banner({
  items = defaultBanners,
}: {
  items?: BannerItem[]
}) {
  const [active, setActive] = useState(0)
  const [hasError, setHasError] = useState(false)

  const currentItems = items.length > 0 ? items : defaultBanners
  const banner = currentItems[active] || currentItems[0]

  useEffect(() => {
    setHasError(false)
  }, [active])

  useEffect(() => {
    if (currentItems.length <= 1) return

    const timer = setInterval(() => {
      setActive(current =>
        current >= currentItems.length - 1 ? 0 : current + 1
      )
    }, 5000)

    return () => clearInterval(timer)
  }, [currentItems.length])

  useEffect(() => {
    if (active >= currentItems.length) {
      setActive(0)
    }
  }, [active, currentItems.length])

  const destination = banner.link || '/new-update'

  return (
    <section className="px-4 py-3 sm:py-5">
      <div className="relative mx-auto max-w-7xl">
        <div className="absolute -inset-1 rounded-3xl bg-gradient-to-r from-violet-600/20 via-purple-500/10 to-indigo-600/20 blur-xl" />

        <a
          href={destination}
          className="group relative block overflow-hidden rounded-2xl border border-violet-400/20 bg-[#090817] shadow-2xl transition-all duration-300 hover:border-violet-400/50"
        >
          <div className="relative flex aspect-[16/9] w-full items-center overflow-hidden sm:aspect-[21/9] md:aspect-[3/1]">

            {!hasError && banner.image ? (
              <img
                src={banner.image}
                alt={banner.title || 'Ellaria Featured'}
                onError={() => setHasError(true)}
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-[#17102f] via-[#0b0a1c] to-[#050510]">
                <div className="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-violet-600/20 blur-3xl" />
                <div className="absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-indigo-600/20 blur-3xl" />
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_40%,rgba(139,92,246,0.12),transparent_45%)]" />
              </div>
            )}

            <div className="absolute inset-0 bg-gradient-to-r from-[#080713]/95 via-[#080713]/65 to-transparent" />

            <div className="relative z-10 max-w-2xl p-6 sm:p-10 md:p-12">
              <span className="mb-3 inline-flex rounded-full border border-violet-400/30 bg-violet-500/15 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-violet-300 sm:text-xs">
                Ellaria Featured
              </span>

              <h1 className="max-w-xl text-xl font-extrabold leading-tight tracking-tight text-white sm:text-3xl md:text-5xl">
                {banner.title || 'Jelajahi Dunia Cerita'}
              </h1>

              <p className="mt-3 max-w-md text-xs leading-relaxed text-gray-300 sm:text-sm md:text-base">
                Temukan manga, manhwa, dan novel favoritmu di Ellaria.
                Cerita baru menunggumu setiap hari.
              </p>

              <span className="mt-5 inline-flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-violet-900/30 transition-all group-hover:bg-violet-500 sm:text-sm">
                Jelajahi Sekarang
                <span aria-hidden="true">→</span>
              </span>
            </div>
          </div>
        </a>

        {currentItems.length > 1 && (
          <div className="mt-4 flex justify-center gap-2">
            {currentItems.map((item, index) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActive(index)}
                aria-label={`Pilih banner ${index + 1}`}
                aria-current={index === active}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  index === active
                    ? 'w-8 bg-violet-500'
                    : 'w-2 bg-white/20 hover:bg-white/50'
                }`}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
