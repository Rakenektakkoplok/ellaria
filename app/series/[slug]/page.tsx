
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import Link from 'next/link'
import { prisma } from '@/lib/db/prisma'
import type { SeriesStatus, SeriesType } from '@prisma/client'
import BookmarkButton from '@/components/series/BookmarkButton'
import ReportSeriesButton from '@/components/series/ReportSeriesButton'
import SeriesRating from '@/components/series/SeriesRating'
import SeriesReviews from '@/components/series/SeriesReviews'
import CommentsSection from '@/components/reader/CommentsSection'
import {
  Bookmark,
  BookOpen,
  ChevronRight,
  Eye,
  Lock,
  Play,
  Star,
} from 'lucide-react'

type SeriesPageProps = {
  params: Promise<{
    slug: string
  }>
}

function getStatusLabel(status: SeriesStatus) {
  switch (status) {
    case 'ONGOING':
      return 'Ongoing'
    case 'COMPLETED':
      return 'Completed'
    case 'HIATUS':
      return 'Hiatus'
    default:
      return status
  }
}

function getTypeLabel(type: SeriesType) {
  switch (type) {
    case 'MANGA':
      return 'Manga'
    case 'MANHWA':
      return 'Manhwa'
    case 'MANHUA':
      return 'Manhua'
    case 'NOVEL':
      return 'Novel'
    case 'ONE_SHOT':
      return 'One Shot'
    default:
      return type
  }
}

function formatNumber(value: number) {
  if (value >= 1000000) return `${(value / 1000000).toFixed(1)}M`
  if (value >= 1000) return `${(value / 1000).toFixed(1)}K`
  return String(value)
}

export async function generateMetadata({ params }: SeriesPageProps): Promise<Metadata> {
  const { slug } = await params
  const series = await prisma.series.findFirst({
    where: { slug, published: true },
    select: {
      title: true,
      description: true,
      cover: true,
      is18Plus: true,
    },
  })

  if (!series) {
    return {
      title: 'Cerita tidak ditemukan',
      robots: { index: false, follow: false },
    }
  }

  const description = (series.description || `Baca ${series.title} di Ellaria.`).slice(0, 160)
  const canonical = `/series/${slug}`

  return {
    title: series.title,
    description,
    alternates: { canonical },
    robots: series.is18Plus
      ? { index: false, follow: false }
      : { index: true, follow: true },
    openGraph: {
      type: 'website',
      title: `${series.title} | Ellaria`,
      description,
      url: canonical,
      siteName: 'Ellaria',
      images: series.cover ? [{ url: series.cover, alt: series.title }] : undefined,
    },
    twitter: {
      card: series.cover ? 'summary_large_image' : 'summary',
      title: `${series.title} | Ellaria`,
      description,
      images: series.cover ? [series.cover] : undefined,
    },
  }
}

export default async function SeriesPage({ params }: SeriesPageProps) {
  const { slug } = await params
  const series = await prisma.series.findUnique({
    where: {
      slug,
      published: true,
    },
    select: {
      id: true,
      title: true,
      slug: true,
      alternativeTitle: true,
      description: true,
      cover: true,
      author: true,
      artist: true,
      owner: { select: { id: true, username: true, displayName: true, avatar: true } },
      status: true,
      type: true,
      rating: true,
      views: true,
      is18Plus: true,
      isPremium: true,
      genres: {
        select: {
          genre: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
        },
      },
      chapters: {
        where: {
          isPublished: true,
        },
        orderBy: [
          { chapterNumber: 'asc' },
          { createdAt: 'asc' },
          { id: 'asc' },
        ],
        select: {
          id: true,
          chapterNumber: true,
          title: true,
          isPremium: true,
          views: true,
          createdAt: true,
        },
      },
      _count: {
        select: {
          chapters: { where: { isPublished: true } },
          bookmarks: true,
        },
      },
    },
  })

  if (!series) notFound()

  const hasChapters = series.chapters.length > 0
  const firstChapter = hasChapters
    ? series.chapters[0]
    : null

  const newChapterLimit = Date.now() - 7 * 24 * 60 * 60 * 1000

  return (
    <main className="min-h-screen bg-[#192838] px-3 py-6 text-[#edf5ff] sm:px-5">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/"
          className="mb-5 inline-flex items-center gap-2 text-xs text-[#a9bfd4] transition hover:text-[#d7eaff]"
        >
          Ellaria
          <ChevronRight size={13} />
          <span>Comics</span>
        </Link>

        <section className="relative isolate overflow-hidden rounded-2xl border border-[#91b9d8]/15 bg-[#192a3d]/75 p-3 shadow-lg shadow-black/10 backdrop-blur-sm sm:p-5">
          {series.cover && <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"><img src={series.cover} alt="" loading="lazy" decoding="async" className="h-full w-full scale-105 object-cover opacity-[0.09]"/><div className="absolute inset-0 bg-gradient-to-br from-[#14263a]/90 via-[#14263a]/85 to-[#0d1b2a]/95"/></div>}
          <div className="relative grid grid-cols-[88px_minmax(0,1fr)] items-start gap-3 sm:grid-cols-[112px_minmax(0,1fr)] sm:gap-4">
          <div className="w-full">
            <div className="relative aspect-[3/4] overflow-hidden rounded-lg border border-[#a7cce8]/20 bg-[#20364b] shadow-lg shadow-black/20">
              <img
                src={series.cover || '/images/placeholder-cover.jpg'}
                alt={series.title}
                className="h-full w-full object-cover"
              />

              <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#081321]/70 to-transparent" />

              {series.isPremium && (
                <span className="absolute right-2 top-2 rounded-md border border-[#e6d2a0]/30 bg-[#b99b5e] px-2 py-1 text-[10px] font-bold text-[#172334]">
                  Premium
                </span>
              )}

              {series.is18Plus && (
                <span className="absolute left-2 top-2 rounded-md border border-red-200/20 bg-red-500/90 px-2 py-1 text-[10px] font-bold text-white">
                  18+
                </span>
              )}
            </div>

            <div className="mt-3 space-y-2">
              {firstChapter ? (
                <Link
                  href={`/reader/${series.slug}/${firstChapter.id}`}
                  className="flex h-10 w-full items-center justify-center gap-1 rounded-xl border border-[#c4e2fa]/20 bg-[#8db9d8] px-1 text-[10px] font-bold text-[#102033] shadow-lg shadow-black/10 transition hover:bg-[#b1d5ee] sm:gap-2 sm:px-2 sm:text-xs"
                >
                  <Play size={15} fill="currentColor" />
                  Mulai Membaca
                </Link>
              ) : (
                <button
                  disabled
                  className="h-10 w-full rounded-xl border border-white/10 bg-white/5 text-xs text-white/35"
                >
                  Belum Ada Chapter
                </button>
              )}

              <BookmarkButton seriesId={series.id} />

              <ReportSeriesButton
                seriesId={series.id}
                seriesTitle={series.title}
              />
            </div>
          </div>

          <div className="min-w-0">
            <div className="mb-3 flex flex-wrap gap-2">
              <span className="rounded-md border border-[#8ebbdc]/20 bg-[#8ebbdc]/15 px-2.5 py-1 text-[10px] font-semibold text-[#b9dcf5]">
                {getTypeLabel(series.type)}
              </span>
              <span className="rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] text-[#c1d0df]">
                {getStatusLabel(series.status)}
              </span>
              {!hasChapters && <span className="rounded-md border border-amber-300/30 bg-amber-300/15 px-2.5 py-1 text-[10px] font-bold tracking-wide text-amber-200">COMING SOON</span>}
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-[#f0f7ff] sm:text-3xl">
              {series.title}
            </h1>

            {series.alternativeTitle && (
              <p className="mt-1 text-xs text-[#91a9bf]">
                {series.alternativeTitle}
              </p>
            )}

            {series.genres.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {series.genres.map(({ genre }) => (
                  <Link
                    key={genre.id}
                    href={`/search?type=series&genre=${genre.slug}`}
                    className="rounded-full border border-[#8ebbdc]/20 bg-[#8ebbdc]/10 px-3 py-1 text-[10px] text-[#c0e0f8] transition hover:bg-[#8ebbdc]/20"
                  >
                    {genre.name}
                  </Link>
                ))}
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              <div className="rounded-lg border border-[#9bbbd5]/10 bg-[#20364b]/55 p-2.5">
                <Eye size={14} className="mb-1 text-[#a9cce8]" />
                <p className="text-sm font-semibold text-white">
                  {formatNumber(series.views)}
                </p>
                <p className="text-[10px] text-[#91a9bf]">Views</p>
              </div>

              <div className="rounded-xl border border-[#9bbbd5]/10 bg-[#20364b]/80 p-3">
                <Star size={14} className="mb-1 text-[#d9c28d]" />
                <p className="text-sm font-semibold text-white">
                  {series.rating.toFixed(1)}
                </p>
                <p className="text-[10px] text-[#91a9bf]">Rating</p>
              </div>

              <div className="rounded-xl border border-[#9bbbd5]/10 bg-[#20364b]/80 p-3">
                <BookOpen size={14} className="mb-2 text-[#a9cce8]" />
                <p className="text-sm font-semibold text-white">
                  {series._count.chapters}
                </p>
                <p className="text-[10px] text-[#91a9bf]">Chapters</p>
              </div>

              <div className="rounded-xl border border-[#9bbbd5]/10 bg-[#20364b]/80 p-3">
                <Bookmark size={14} className="mb-2 text-[#a9cce8]" />
                <p className="text-sm font-semibold text-white">
                  {series._count.bookmarks}
                </p>
                <p className="text-[10px] text-[#91a9bf]">Bookmarks</p>
              </div>
            </div>

          </div>
          </div>

          <div className="mt-3 grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-[0.85fr_1.15fr]">
            <div className="min-w-0">
              <SeriesRating
                seriesId={series.id}
                initialAverage={series.rating}
              />
            </div>
            <div className="min-w-0 rounded-xl border border-[#9bbbd5]/10 bg-[#20364b]/45 p-4">
              <h2 className="mb-2 text-sm font-bold text-[#e5f2ff]">
                Sinopsis
              </h2>
              <p className="whitespace-pre-line text-xs leading-6 text-[#b2c3d3]">
                {series.description || 'Belum ada sinopsis.'}
              </p>

              {(series.author || series.artist || series.owner) && (
                <div className="mt-4 space-y-1 border-t border-white/10 pt-3 text-xs text-[#91a9bf]">
                  {series.owner && <p className="flex items-center gap-2">Pengunggah: <Link href={`/profile/${series.owner.username}`} className="font-semibold text-[#dceafa] hover:text-white">{series.owner.displayName || series.owner.username}</Link></p>}
                  {series.author && (
                    <p>
                      Author:{' '}
                      <span className="text-[#dceafa]">{series.author}</span>
                    </p>
                  )}
                  {series.artist && (
                    <p>
                      Artist:{' '}
                      <span className="text-[#dceafa]">{series.artist}</span>
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="mt-5 rounded-xl border border-[#91b9d8]/15 bg-[#192a3d]/65 p-3 sm:mt-6 sm:p-4">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-[#edf5ff]">
                Daftar Chapter
              </h2>
              <p className="mt-1 text-[10px] text-[#91a9bf]">
                {series._count.chapters} chapter tersedia
              </p>
            </div>
          </div>

          {hasChapters ? (
            <div className="space-y-2">
              {series.chapters.map((chapter) => {
                const isNew =
                  chapter.createdAt.getTime() >= newChapterLimit

                return (
                  <Link
                    key={chapter.id}
                    href={`/reader/${series.slug}/${chapter.id}`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#9bbbd5]/10 bg-[#20364b]/55 px-3 py-2.5 transition hover:border-[#9bbbd5]/30 hover:bg-[#29445c]/80"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs font-semibold text-[#edf5ff]">
                          Chapter {chapter.chapterNumber}
                        </p>

                        {isNew && (
                          <span className="rounded border border-[#b5d9f2]/20 bg-[#8db9d8]/20 px-1.5 py-0.5 text-[8px] font-bold text-[#c7e6ff]">
                            NEW
                          </span>
                        )}
                      </div>

                      {chapter.title && (
                        <p className="mt-1 truncate text-[10px] text-[#91a9bf]">
                          {chapter.title}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {chapter.isPremium && (
                        <Lock size={13} className="text-[#d9c28d]" />
                      )}
                      <span className="text-[10px] text-[#91a9bf]">
                        {formatNumber(chapter.views)} views
                      </span>
                      <ChevronRight size={15} className="text-[#91a9bf]/60" />
                    </div>
                  </Link>
                )
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-amber-200/20 bg-gradient-to-br from-amber-200/[0.10] via-[#20364b]/70 to-[#20364b]/50 px-4 py-8 text-center">
              <p className="text-xs font-bold tracking-[0.2em] text-amber-200">COMING SOON</p>
              <p className="mt-2 text-sm font-semibold text-[#edf5ff]">Cerita ini sedang disiapkan.</p>
              <p className="mt-1 text-xs leading-5 text-[#91a9bf]">Sambil menunggu chapter pertama, tinggalkan komentar dan bagikan teori kamu!</p>
            </div>
          )}
        </section>

        <SeriesReviews seriesId={series.id} />
        {!hasChapters && <CommentsSection seriesId={series.id} />}
      </div>
    </main>
  )
}
    
