'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronRight, Lock, Search, X } from 'lucide-react'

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
  const [query, setQuery] = useState('')
  const newChapterLimit = Date.now() - 7 * 24 * 60 * 60 * 1000
  const filteredChapters = useMemo(() => {
    // Sort locally as a final guard so the visible order stays stable even
    // when the data source returns rows in a different order.
    const ordered = [...chapters].sort((a, b) =>
      a.chapterNumber - b.chapterNumber ||
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() ||
      a.id.localeCompare(b.id)
    )
    const normalized = query.trim().toLocaleLowerCase('id-ID')
    if (!normalized) return ordered
    return ordered.filter((chapter) =>
      [String(chapter.chapterNumber), chapter.title ?? '']
        .some((value) => value.toLocaleLowerCase('id-ID').includes(normalized))
    )
  }, [chapters, query])

  return (
    <section className="mt-5 rounded-xl border border-[#9FB8D4]/15 bg-[#1B2A3D]/65 p-3 sm:mt-6 sm:p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-cambria text-base font-bold text-[#E5EDF4]">Daftar Chapter</h2>
          <p className="mt-1 text-[10px] text-[#9FB8D4]">
            {chapters.length} chapter tersedia
            {query.trim() ? ` · ${filteredChapters.length} ditemukan` : ''}
          </p>
        </div>
        {chapters.length > 0 && (
          <label className="flex min-w-0 w-full items-center gap-2 rounded-xl border border-[#9FB8D4]/15 bg-[#172536]/75 px-3 py-2.5 sm:w-64">
            <Search size={15} className="shrink-0 text-[#9FB8D4]" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari nomor atau judul chapter..."
              aria-label="Cari chapter"
              className="min-w-0 flex-1 bg-transparent text-xs text-[#E5EDF4] outline-none placeholder:text-[#9FB8D4]/60"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="Hapus pencarian" className="rounded-md p-0.5 text-[#9FB8D4] hover:text-white">
                <X size={14} />
              </button>
            )}
          </label>
        )}
      </div>

      {chapters.length === 0 ? (
        <div className="rounded-xl border border-amber-200/20 bg-gradient-to-br from-amber-200/[0.10] via-[#22364C]/70 to-[#22364C]/50 px-4 py-8 text-center">
          <p className="text-xs font-bold tracking-[0.2em] text-amber-200">COMING SOON</p>
          <p className="mt-2 text-sm font-semibold text-[#E5EDF4]">Cerita ini sedang disiapkan.</p>
          <p className="mt-1 text-xs leading-5 text-[#9FB8D4]">Sambil menunggu chapter pertama, tinggalkan komentar dan bagikan teori kamu!</p>
        </div>
      ) : filteredChapters.length > 0 ? (
        <div className="max-h-[min(65vh,680px)] space-y-2 overflow-y-auto overscroll-contain pr-1 [scrollbar-color:rgba(217,160,189,.35)_transparent] [scrollbar-width:thin]">
          {filteredChapters.map((chapter) => {
            const isNew = new Date(chapter.createdAt).getTime() >= newChapterLimit
            return (
              <Link
                key={chapter.id}
                href={`/reader/${encodeURIComponent(slug)}/${chapter.id}`}
                className="flex min-h-12 items-center justify-between gap-3 rounded-lg border border-[#9FB8D4]/10 bg-[#22364C]/55 px-3 py-2.5 transition hover:border-[#9FB8D4]/30 hover:bg-[#22364C]/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DCE7F2]/50"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-lucida-bright text-xs font-semibold text-[#E5EDF4]">Chapter {chapter.chapterNumber}</p>
                    {isNew && <span className="rounded border border-[#DCE7F2]/20 bg-[#9FB8D4]/20 px-1.5 py-0.5 text-[8px] font-bold text-[#DCE7F2]">NEW</span>}
                  </div>
                  {chapter.title && <p className="mt-1 truncate font-lucida-bright text-[10px] text-[#9FB8D4]">{chapter.title}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {chapter.isPremium && <Lock size={13} className="text-[#d9c28d]" aria-label="Premium" />}
                  <span className="text-[10px] text-[#9FB8D4]">{formatNumber(chapter.views)} views</span>
                  <ChevronRight size={15} className="text-[#9FB8D4]/60" />
                </div>
              </Link>
            )
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-[#9FB8D4]/20 px-4 py-9 text-center">
          <Search className="mx-auto h-6 w-6 text-[#9FB8D4]/50" />
          <p className="mt-2 text-sm font-semibold text-[#E5EDF4]">Chapter tidak ditemukan</p>
          <p className="mt-1 text-xs text-[#9FB8D4]">Coba kata kunci atau nomor chapter yang lain.</p>
          <button type="button" onClick={() => setQuery('')} className="mt-3 rounded-lg bg-[#9FB8D4]/15 px-3 py-2 text-xs font-semibold text-[#DCE7F2] hover:bg-[#9FB8D4]/25">Hapus pencarian</button>
        </div>
      )}
    </section>
  )
}
