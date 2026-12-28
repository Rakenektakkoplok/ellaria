
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import Link from 'next/link'
import { prisma } from '@/lib/db/prisma'
import type { SeriesStatus, SeriesType } from '@prisma/client'
import BookmarkButton from '@/components/series/BookmarkButton'
import SeriesViewCount from '@/components/series/SeriesViewCount'
import SeriesBookmarkCount from '@/components/series/SeriesBookmarkCount'
import SeriesRatingAverage from '@/components/series/SeriesRatingAverage'
import ReportSeriesButton from '@/components/series/ReportSeriesButton'
import SeriesRating from '@/components/series/SeriesRating'
import SeriesReviews from '@/components/series/SeriesReviews'
import SeriesSynopsis from '@/components/series/SeriesSynopsis'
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

export const dynamic = 'force-dynamic'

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
    <main className="min-h-screen bg-[#241d27] px-3 py-4 font-times text-[#f3eaf0] sm:px-5 sm:py-5">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/"
          className="mb-5 inline-flex items-center gap-2 text-xs text-[#c9aebb] transition hover:text-[#f3dce8]"
        >
          Ellaria
          <ChevronRight size={13} />
          <span>Comics</span>
        </Link>

        <section className="relative isolate overflow-hidden rounded-2xl border border-[#d9a0bd]/15 bg-[#382c39]/75 p-4 sm:p-6">
          {series.cover && (
            <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden="true">
              <img src={series.cover} alt="" loading="lazy" decoding="async" className="h-full w-full scale-110 object-cover opacity-[0.12] blur-2xl" />
              <div className="absolute inset-0 bg-gradient-to-b from-[#241d27]/80 via-[#241d27]/90 to-[#1b141d]/95" />
            </div>
          )}

          <div className="mx-auto flex max-w-4xl flex-col items-center text-center">
            <div className="relative w-[168px] shrink-0 overflow-hidden rounded-xl border border-[#e7b4cb]/25 bg-[#4b3947] shadow-xl shadow-black/30 sm:w-[196px]">
              <div className="aspect-[3/4]">
                <img
                  src={series.cover || '/images/placeholder-cover.jpg'}
                  alt={series.title}
                  className="h-full w-full object-cover"
                  fetchPriority="high"
                />
              </div>
              {series.isPremium && (
                <span className="absolute right-1.5 top-1.5 rounded-md border border-[#e6d2a0]/30 bg-[#b99b5e] px-2 py-1 text-[9px] font-bold text-[#241d27]">
                  Premium
                </span>
              )}
              {series.is18Plus && (
                <span className="absolute left-1.5 top-1.5 rounded-md border border-red-200/20 bg-red-500/90 px-2 py-1 text-[9px] font-bold text-white">
                  18+
                </span>
              )}
            </div>

            <div className="mt-4 flex flex-wrap justify-center gap-1.5">
              <span className="rounded-full border border-[#d9a0bd]/20 bg-[#d9a0bd]/15 px-2.5 py-1 text-[10px] font-semibold text-[#f3dce8]">{getTypeLabel(series.type)}</span>
              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] text-[#d9ccd6]">{getStatusLabel(series.status)}</span>
              {!hasChapters && <span className="rounded-full border border-amber-300/30 bg-amber-300/15 px-2.5 py-1 text-[10px] font-bold text-amber-200">COMING SOON</span>}
            </div>

            <h1 className="mt-2 max-w-2xl font-ellaria-title text-[1.65rem] tracking-[0.01em] text-[#f3eaf0] sm:text-3xl">{series.title}</h1>
            {series.alternativeTitle && <p className="mt-1 font-lucida-bright text-[11px] italic tracking-wide text-[#bda9ba]">{series.alternativeTitle}</p>}

            {series.genres.length > 0 && (
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {series.genres.map(({ genre }) => (
                  <Link key={genre.id} href={`/search?type=series&genre=${genre.slug}`} className="rounded-full border border-[#d9a0bd]/20 bg-[#d9a0bd]/10 px-2.5 py-1 text-[10px] text-[#f3dce8] transition hover:bg-[#d9a0bd]/20">
                    {genre.name}
                  </Link>
                ))}
              </div>
            )}

            <div className="mt-4 flex w-full max-w-md flex-wrap items-center justify-center gap-2">
              {firstChapter ? (
                <Link href={`/reader/${series.slug}/${firstChapter.id}`} className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[#d98eae] px-4 text-xs font-bold text-[#241d27] transition hover:bg-[#f3c1d7]">
                  <Play size={15} fill="currentColor" /> Mulai Membaca
                </Link>
              ) : (
                <button disabled className="min-h-10 flex-1 rounded-xl border border-white/10 bg-white/5 px-4 text-xs text-white/35">Belum Ada Chapter</button>
              )}
              <div className="min-w-[110px] flex-1"><BookmarkButton seriesId={series.id} /></div>
              <div className="min-w-[110px] flex-1"><ReportSeriesButton seriesId={series.id} seriesTitle={series.title} /></div>
            </div>

            <div className="mt-5 grid w-full grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-[#d9a0bd]/15 bg-[#4b3947]/55 px-3 py-3 shadow-sm shadow-black/10">
                <Eye size={17} className="mx-auto mb-1.5 text-[#e7b4cb]" />
                <p className="font-cambria text-base font-bold tabular-nums text-white"><SeriesViewCount seriesSlug={slug} initialViews={series.views} /></p>
                <p className="mt-0.5 text-[11px] font-medium text-[#c9aebb]">Views</p>
              </div>
              <div className="rounded-xl border border-[#d9a0bd]/15 bg-[#4b3947]/55 px-3 py-3">
                <Star size={17} className="mx-auto mb-1.5 text-[#d9c28d]" />
                <p className="font-cambria text-base font-bold tabular-nums text-white"><SeriesRatingAverage seriesId={series.id} initialAverage={series.rating} /></p>
                <p className="mt-0.5 text-[11px] font-medium text-[#c9aebb]">Rating</p>
              </div>
              <div className="rounded-xl border border-[#d9a0bd]/15 bg-[#4b3947]/55 px-3 py-3">
                <BookOpen size={14} className="mx-auto mb-1 text-[#e7b4cb]" />
                <p className="font-cambria text-base font-bold tabular-nums text-white">{series._count.chapters}</p>
                <p className="mt-0.5 text-[11px] font-medium text-[#c9aebb]">Chapters</p>
              </div>
              <div className="rounded-xl border border-[#d9a0bd]/15 bg-[#4b3947]/55 px-3 py-3">
                <Bookmark size={14} className="mx-auto mb-1 text-[#e7b4cb]" />
                <p className="font-cambria text-base font-bold tabular-nums text-white"><SeriesBookmarkCount seriesId={series.id} initialCount={series._count.bookmarks} /></p>
                <p className="mt-0.5 text-[11px] font-medium text-[#c9aebb]">Bookmarks</p>
              </div>
            </div>
          </div>

          <div className="mx-auto mt-5 grid max-w-4xl gap-3 sm:grid-cols-[0.9fr_1.1fr]">
            <div className="min-w-0 rounded-xl border border-[#d9a0bd]/15 bg-[#4b3947]/55 p-4">
              <SeriesRating seriesId={series.id} initialAverage={series.rating} />
            </div>
            <div className="min-w-0 rounded-xl border border-[#d9a0bd]/15 bg-[#4b3947]/55 p-4 text-left">
              <div className="mb-3 flex items-center gap-2">
                <span className="h-px flex-1 bg-[#d9a0bd]/15" />
                <h2 className="font-ellaria-title text-lg tracking-wide text-[#f3eaf0]">Sinopsis</h2>
                <span className="h-px flex-1 bg-[#d9a0bd]/15" />
              </div>
              <SeriesSynopsis description={series.description || 'Belum ada sinopsis.'} />
              {(series.author || series.artist || series.owner) && (
                <div className="mt-3 grid gap-2 border-t border-white/10 pt-3 sm:grid-cols-3">
                  {series.author && <div className="rounded-lg border border-[#d9a0bd]/10 bg-[#302331]/65 px-2.5 py-2"><p className="font-ellaria-title text-[11px] italic text-[#bda9ba]">Author</p><p className="mt-0.5 break-words text-[11px] font-semibold text-[#f3eaf0]">{series.author}</p></div>}
                  {series.artist && <div className="rounded-lg border border-[#d9a0bd]/10 bg-[#302331]/65 px-2.5 py-2"><p className="font-ellaria-title text-[11px] italic text-[#bda9ba]">Artist</p><p className="mt-0.5 break-words text-[11px] font-semibold text-[#f3eaf0]">{series.artist}</p></div>}
                  {series.owner && <div className="rounded-lg border border-[#d9a0bd]/10 bg-[#302331]/65 px-2.5 py-2"><p className="font-ellaria-title text-[11px] italic text-[#bda9ba]">Pengunggah</p><Link href={`/profile/${series.owner.username}`} className="mt-0.5 block break-words text-[11px] font-semibold text-[#f3dce8] hover:text-white">{series.owner.displayName || series.owner.username}</Link></div>}
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="mt-5 rounded-xl border border-[#d9a0bd]/15 bg-[#382c39]/65 p-3 sm:mt-6 sm:p-4">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-cambria text-base font-bold text-[#f3eaf0]">
                Daftar Chapter
              </h2>
              <p className="mt-1 text-[10px] text-[#bda9ba]">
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
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#d9a0bd]/10 bg-[#4b3947]/55 px-3 py-2.5 transition hover:border-[#d9a0bd]/30 hover:bg-[#4b3947]/80"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-lucida-bright text-xs font-semibold text-[#f3eaf0]">
                          Chapter {chapter.chapterNumber}
                        </p>

                        {isNew && (
                          <span className="rounded border border-[#f3c1d7]/20 bg-[#d98eae]/20 px-1.5 py-0.5 text-[8px] font-bold text-[#f3dce8]">
                            NEW
                          </span>
                        )}
                      </div>

                      {chapter.title && (
                        <p className="mt-1 truncate font-lucida-bright text-[10px] text-[#bda9ba]">
                          {chapter.title}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {chapter.isPremium && (
                        <Lock size={13} className="text-[#d9c28d]" />
                      )}
                      <span className="text-[10px] text-[#bda9ba]">
                        {formatNumber(chapter.views)} views
                      </span>
                      <ChevronRight size={15} className="text-[#bda9ba]/60" />
                    </div>
                  </Link>
                )
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-amber-200/20 bg-gradient-to-br from-amber-200/[0.10] via-[#4b3947]/70 to-[#4b3947]/50 px-4 py-8 text-center">
              <p className="text-xs font-bold tracking-[0.2em] text-amber-200">COMING SOON</p>
              <p className="mt-2 text-sm font-semibold text-[#f3eaf0]">Cerita ini sedang disiapkan.</p>
              <p className="mt-1 text-xs leading-5 text-[#bda9ba]">Sambil menunggu chapter pertama, tinggalkan komentar dan bagikan teori kamu!</p>
            </div>
          )}
        </section>

        <SeriesReviews seriesId={series.id} />
        {!hasChapters && <CommentsSection seriesId={series.id} />}
      </div>
    </main>
  )
}
    
