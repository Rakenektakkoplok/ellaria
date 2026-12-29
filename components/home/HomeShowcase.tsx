'use client'

import { Image, Trophy } from 'lucide-react'
import Link from 'next/link'
import Banner from '@/components/home/Banner'

export default function HomeShowcase() {
  return (
    <section aria-label="Featured Ellaria" className="mx-auto max-w-7xl px-3 pt-3 sm:px-4">
      <div className="mb-2 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Image size={15} className="shrink-0 text-sky-200/70" />
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-sky-200/65">Pilihan Ellaria</p>
            <p className="text-xs text-white/50">Cerita dan karya pilihan</p>
          </div>
        </div>
        <Link href="/leaderboard" className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-100/10 bg-slate-100/[0.05] px-2.5 py-2 text-[10px] font-semibold text-slate-100/75 transition hover:bg-slate-100/10">
          <Trophy size={13} />
          Leaderboard
        </Link>
      </div>
      <Banner />
    </section>
  )
}
