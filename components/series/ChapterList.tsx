'use client'

import Link from 'next/link'
import { ChevronRight, Lock, BookOpen } from 'lucide-react'

type ChapterItem = {
  id: string
  chapterNumber: number
  title: string | null
  isPremium: boolean
  views: number
  createdAt: string
}

type ChapterListProps = {
  slug: string
  chapters: ChapterItem[]
}

function formatNumber(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`
  return String(value)
}

export default function ChapterList({ slug, chapters }: ChapterListProps) {
  const newChapterLimit = Date.now() - 7 * 24 * 60 * 60 * 1000
  const orderedChapters = [...chapters].sort((a, b) =>
    a.chapterNumber - b.chapterNumber ||
    new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() ||
    a.id.localeCompare(b.id)
  )

  return (
    <section className="series-detail-panel mt-5 rounded-[22px] p-4 sm:mt-6 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#97A7D3]/25 text-[#435985]">
            <BookOpen size={19} />
          </span>
          <div>
            <h2 className="font-ellaria-title text-lg font-bold text-[#263653]">Daftar Chapter</h2>
            <p className="mt-0.5 text-[11px] text-[#586B91]">{chapters.length} chapter tersedia</p>
          </div>
        </div>
      </div>

      {chapters.length === 0 ? (
        <div className="rounded-2xl border border-[#97A7D3]/25 bg-white/45 px-4 py-8 text-center">
          <p className="text-xs font-bold tracking-[0.16em] text-[#526895]">COMING SOON</p>
          <p className="mt-2 text-sm font-semibold text-[#263653]">Cerita ini sedang disiapkan.</p>
          <p className="mt-1 text-xs leading-5 text-[#586B91]">Chapter pertama akan tersedia di sini.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {orderedChapters.map((chapter) => {
            const isNew = new Date(chapter.createdAt).getTime() >= newChapterLimit
            return (
              <Link
                key={chapter.id}
                href={`/reader/${encodeURIComponent(slug)}/${chapter.id}`}
                className="group flex min-h-[66px] items-center justify-between gap-3 rounded-2xl border border-[#97A7D3]/25 bg-white/55 px-3.5 py-3 shadow-[0_2px_8px_rgba(38,54,83,.035)] transition hover:-translate-y-px hover:border-[#97A7D3]/55 hover:bg-white/85 hover:shadow-[0_8px_18px_rgba(38,54,83,.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#97A7D3]"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-[13px] text-[#263653]">Chapter {chapter.chapterNumber}</p>
                    {isNew && <span className="rounded-full border border-[#D77FA2]/30 bg-[#F4DCE7] px-2 py-0.5 text-[9px] font-bold text-[#914568]">NEW</span>}
                    {chapter.isPremium && <span className="rounded-full border border-[#B89A5B]/30 bg-[#F5EBD2] px-2 py-0.5 text-[9px] font-bold text-[#80652E]">PREMIUM</span>}
                  </div>
                  {chapter.title && <p className="mt-1 truncate text-[11px] text-[#607092]">{chapter.title}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  <span className="text-[10px] text-[#667797]">{formatNumber(chapter.views)} views</span>
                  {chapter.isPremium && <Lock size={13} className="text-[#987A3D]" aria-label="Premium" />}
                  <ChevronRight size={16} className="text-[#8292B5] transition group-hover:translate-x-0.5 group-hover:text-[#435985]" />
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </section>
  )
}
