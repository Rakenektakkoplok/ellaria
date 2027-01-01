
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
import AgeRatingBadge from '@/components/series/AgeRatingBadge'
import ChapterList from '@/components/series/ChapterList'
import CommentsSection from '@/components/reader/CommentsSection'
import {
  Bookmark,
  BookOpen,
  ChevronRight,
  Eye,
  Play,
  Star,
  UserRound,
  Palette,
  PenLine,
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

  // Never expose adult-series metadata, synopsis, cover, or chapter listings
  // on the public detail page. The badge is informational, not an access gate.
  if (series.is18Plus) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#DFE6E9] px-4 py-12 text-[#263653]">
        <section className="relative w-full max-w-md rounded-2xl border border-[#97A7D3]/50 bg-white/75 px-6 py-10 text-center shadow-xl shadow-[#263653]/10 backdrop-blur-2xl">
          <AgeRatingBadge />
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#97A7D3]/50 bg-[#97A7D3]/20 text-lg font-black text-[#263653]">
            18+
          </div>
          <h1 className="mt-4 font-ellaria-title text-xl">Konten dibatasi</h1>
          <p className="mt-2 text-sm leading-6 text-[#52638E]">
            Halaman seri ini memiliki batas usia 18 tahun ke atas dan tidak tersedia melalui akses publik.
          </p>
          <Link href="/" className="mt-6 inline-flex min-h-10 items-center justify-center rounded-xl border border-[#52638E]/20 bg-[#263653] px-5 text-sm font-semibold text-[#DFE6E9] transition hover:bg-[#34496f]">
            Kembali ke Ellaria
          </Link>
        </section>
      </main>
    )
  }

  const hasChapters = series.chapters.length > 0
  const firstChapter = hasChapters
    ? series.chapters[0]
    : null

  return (
    <main className="min-h-screen bg-[#DFE6E9] px-3 py-4 font-times text-[#263653] sm:px-5 sm:py-6">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/"
          className="mb-5 inline-flex items-center gap-2 text-xs text-[#9FB8D4] transition hover:text-[#DCE7F2]"
        >
          Ellaria
          <ChevronRight size={13} />
          <span>Comics</span>
        </Link>

        <section className="relative isolate overflow-hidden rounded-[28px] border border-white/40 bg-[#263653] shadow-[0_20px_60px_rgba(38,54,83,0.20)]">
          {series.cover && (
            <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden="true">
              <img src={series.cover} alt="" loading="eager" decoding="async" className="h-full w-full scale-125 object-cover opacity-35 blur-3xl" />
              <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(29,42,68,.64)_0%,rgba(38,54,83,.84)_52%,rgba(38,54,83,.97)_100%)]" />
            </div>
          )}
          <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle_at_50%_5%,rgba(151,167,211,.30),transparent_48%)]" />

          <div className="relative mx-auto flex max-w-4xl flex-col items-center px-4 pb-5 pt-6 text-center sm:px-8 sm:pb-7 sm:pt-8">
            <div className="relative w-[174px] shrink-0 overflow-hidden rounded-2xl border border-white/35 bg-[#DFE6E9]/10 shadow-[0_18px_45px_rgba(10,18,35,.42)] ring-1 ring-white/10 sm:w-[210px]">
              <div className="aspect-[3/4]">
                <img src={series.cover || '/images/placeholder-cover.jpg'} alt={series.title} className="h-full w-full object-cover" fetchPriority="high" />
              </div>
              {series.isPremium && <span className="absolute right-2 top-2 rounded-full border border-[#DFE6E9]/50 bg-[#DFE6E9]/90 px-2.5 py-1 text-[9px] font-bold text-[#263653] shadow-lg backdrop-blur-xl">Premium</span>}
              {series.is18Plus && <AgeRatingBadge className="left-2 right-auto top-2" />}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[10px] font-semibold text-[#DFE6E9] backdrop-blur-xl">{getTypeLabel(series.type)}</span>
              <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[10px] text-[#DFE6E9] backdrop-blur-xl">{getStatusLabel(series.status)}</span>
              {!hasChapters && <span className="rounded-full border border-[#97A7D3]/40 bg-[#97A7D3]/25 px-3 py-1 text-[10px] font-bold text-white">COMING SOON</span>}
            </div>

            <h1 className="mt-3 max-w-3xl font-ellaria-title text-3xl tracking-wide text-white drop-shadow sm:text-4xl">{series.title}</h1>
            {series.alternativeTitle && <p className="mt-1 font-lucida-bright text-sm italic tracking-wide text-[#DFE6E9]/80">{series.alternativeTitle}</p>}

            {series.genres.length > 0 && (
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {series.genres.map(({ genre }) => (
                  <Link key={genre.id} href={`/search?type=series&genre=${genre.slug}`} className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-medium text-white/90 backdrop-blur-xl transition hover:border-[#97A7D3] hover:bg-[#97A7D3]/25">{genre.name}</Link>
                ))}
              </div>
            )}

            {(series.author || series.artist || series.owner) && (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-[#DFE6E9]/90">
                {series.author && <span className="inline-flex items-center gap-2"><PenLine size={14} className="text-[#97A7D3]" /> Author: {series.author}</span>}
                {series.artist && <span className="inline-flex items-center gap-2"><Palette size={14} className="text-[#97A7D3]" /> Artist: {series.artist}</span>}
                {series.owner && <Link href={`/profile/${series.owner.username}`} className="inline-flex items-center gap-2 transition hover:text-white"><UserRound size={14} className="text-[#97A7D3]" />{series.owner.displayName || series.owner.username}</Link>}
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-white/90">
              <span className="inline-flex items-center gap-1.5"><Star size={15} className="fill-[#F1D38A] text-[#F1D38A]" /><strong><SeriesRatingAverage seriesId={series.id} initialAverage={series.rating} /></strong><span className="text-white/65">Rating</span></span>
              <span className="inline-flex items-center gap-1.5"><Eye size={15} className="text-[#BFCBE8]" /><strong><SeriesViewCount seriesSlug={slug} initialViews={series.views} /></strong><span className="text-white/65">Views</span></span>
              <span className="inline-flex items-center gap-1.5"><Bookmark size={15} className="text-[#BFCBE8]" /><strong><SeriesBookmarkCount seriesId={series.id} initialCount={series._count.bookmarks} /></strong><span className="text-white/65">Library</span></span>
              <span className="inline-flex items-center gap-1.5"><BookOpen size={15} className="text-[#BFCBE8]" /><strong>{series._count.chapters}</strong><span className="text-white/65">Chapter</span></span>
            </div>

            <div className="mt-5 flex w-full max-w-2xl flex-wrap items-center justify-center gap-2.5">
              {firstChapter ? (
                <Link href={`/reader/${series.slug}/${firstChapter.id}`} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#DFE6E9] to-[#97A7D3] px-5 text-sm font-bold text-[#263653] shadow-[0_8px_24px_rgba(151,167,211,.28)] transition hover:brightness-105">
                  <Play size={16} fill="currentColor" /> Mulai Membaca
                </Link>
              ) : <button disabled className="min-h-12 flex-1 rounded-full border border-white/15 bg-white/10 px-5 text-sm text-white/45">Belum Ada Chapter</button>}
              <div className="min-w-[132px] flex-1"><BookmarkButton seriesId={series.id} /></div>
              <div className="min-w-[132px] flex-1"><ReportSeriesButton seriesId={series.id} seriesTitle={series.title} /></div>
            </div>
          </div>
        </section>

        <section className="mt-4 rounded-2xl border border-white/70 bg-white/55 p-4 shadow-[0_8px_28px_rgba(38,54,83,.07)] backdrop-blur-2xl sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-ellaria-title text-lg font-bold text-[#263653]">Sinopsis</h2>
            <span className="rounded-full border border-[#97A7D3]/40 bg-[#97A7D3]/15 px-2.5 py-1 text-[9px] font-semibold text-[#34496f]">Tentang cerita</span>
          </div>
          <SeriesSynopsis description={series.description || 'Belum ada sinopsis.'} />
          <div className="mt-4 border-t border-[#97A7D3]/25 pt-4">
            <SeriesRating seriesId={series.id} initialAverage={series.rating} />
          </div>
        </section>

        <ChapterList
          slug={series.slug}
          chapters={series.chapters.map((chapter) => ({
            ...chapter,
            createdAt: chapter.createdAt.toISOString(),
          }))}
        />

        <SeriesReviews seriesId={series.id} />
        {!hasChapters && <CommentsSection seriesId={series.id} />}
      </div>
    </main>
  )
}
    
