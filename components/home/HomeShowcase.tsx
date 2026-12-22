'use client'

import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Images, Trophy } from 'lucide-react'
import Banner from '@/components/home/Banner'
import RankingPodium from '@/components/home/RankingPodium'

const slides = [
  { label: 'Featured', icon: Images },
  { label: 'Leaderboard', icon: Trophy },
]

export default function HomeShowcase() {
  const [active, setActive] = useState(0)

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActive((current) => (current + 1) % slides.length)
    }, 12000)

    return () => window.clearInterval(timer)
  }, [])

  const previous = () => setActive((current) => (current - 1 + slides.length) % slides.length)
  const next = () => setActive((current) => (current + 1) % slides.length)

  return (
    <section aria-label="Featured dan leaderboard Ellaria">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-3 pt-3 sm:px-4">
        <div className="min-w-0">
          <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-sky-200/65">
            Jelajahi Ellaria
          </p>
          <p className="mt-0.5 text-xs text-white/55">
            Banner pilihan dan pencapaian komunitas
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={previous}
            aria-label="Slide sebelumnya"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-100/15 bg-sky-100/[0.05] text-white/70 transition hover:bg-sky-100/[0.12]"
          >
            <ChevronLeft size={16} />
          </button>
          <div className="flex items-center gap-1 rounded-lg border border-sky-100/10 bg-sky-100/[0.04] p-1">
            {slides.map((slide, index) => {
              const Icon = slide.icon
              return (
                <button
                  key={slide.label}
                  type="button"
                  onClick={() => setActive(index)}
                  aria-label={slide.label}
                  aria-pressed={active === index}
                  className={`flex h-7 items-center gap-1.5 rounded-md px-2 text-[9px] font-semibold transition ${active === index ? 'bg-sky-200/15 text-sky-100' : 'text-white/45 hover:text-white/75'}`}
                >
                  <Icon size={13} />
                  <span className="hidden sm:inline">{slide.label}</span>
                </button>
              )
            })}
          </div>
          <button
            type="button"
            onClick={next}
            aria-label="Slide berikutnya"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-100/15 bg-sky-100/[0.05] text-white/70 transition hover:bg-sky-100/[0.12]"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div className={active === 0 ? 'block' : 'hidden'} aria-hidden={active !== 0}>
        <Banner />
      </div>
      <div className={active === 1 ? 'block' : 'hidden'} aria-hidden={active !== 1}>
        <RankingPodium />
      </div>
    </section>
  )
}
