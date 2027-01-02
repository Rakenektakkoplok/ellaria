
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import Link from 'next/link'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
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
import BackButton from '@/components/series/BackButton'
import CommentsSection from '@/components/reader/CommentsSection'
import {
  Bookmark,
  BookOpen,
  Eye,
  Play,
  Star,
  User,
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
  const series = await withRuntimePrisma((db) => db.series.findFirst({
    where: { slug, published: true },
    select: {
      title: true,
      description: true,
      cover: true,
      is18Plus: true,
    },
  }))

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
  const series = await withRuntimePrisma((db) => db.series.findUnique({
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
      owner: { select: { id: true, username: true, displayName: true, avatar: true, frames: { where: { isActive: true }, take: 1, select: { frame: { select: { image: true, name: true } } } } } },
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
  }))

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
    <main className="ellaria-series-detail min-h-screen px-3 py-4 font-times text-[#263653] sm:px-5 sm:py-6">
      <div className="mx-auto max-w-5xl">
        <div className="mb-4">
          <BackButton />
        </div>

        <section className="relative isolate overflow-hidden rounded-[28px] border border-[#97A7D3]/55 bg-[#DFE6E9] shadow-[0_20px_60px_rgba(38,54,83,0.12)]">
          {series.cover && (
            <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden="true">
              <img src={series.cover} alt="" loading="eager" decoding="async" className="h-full w-full scale-125 object-cover opacity-20 blur-3xl" />
              <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(223,230,233,.70)_0%,rgba(223,230,233,.82)_48%,rgba(223,230,233,.94)_100%)]" />
            </div>
          )}
          <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle_at_50%_5%,rgba(151,167,211,.38),transparent_55%)]" />

          <div className="relative mx-auto flex max-w-4xl flex-col items-center px-4 pb-5 pt-6 text-center sm:px-8 sm:pb-7 sm:pt-8">
            <div className="relative w-[174px] shrink-0 overflow-hidden rounded-2xl border border-[#97A7D3]/55 bg-transparent shadow-[0_14px_35px_rgba(38,54,83,.22)] sm:w-[210px]">
              <div className="aspect-[3/4] bg-transparent">
                <img
                  src={series.cover || '/images/placeholder-cover.jpg'}
                  alt={series.title}
                  className="h-full w-full object-cover"
                  fetchPriority="high"
                  decoding="async"
                  style={{ imageRendering: 'auto' }}
                />
              </div>
              {series.isPremium && <span className="absolute right-2 top-2 rounded-full border border-[#DFE6E9]/50 bg-[#DFE6E9]/90 px-2.5 py-1 text-[9px] font-bold text-[#263653] shadow-lg backdrop-blur-xl">Premium</span>}
              {series.is18Plus && <AgeRatingBadge className="left-2 right-auto top-2" />}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <span className="rounded-full border border-[#97A7D3]/55 bg-white/65 px-3 py-1 text-[10px] font-semibold text-[#34496f] backdrop-blur-xl">{getTypeLabel(series.type)}</span>
              <span className="rounded-full border border-[#97A7D3]/55 bg-white/65 px-3 py-1 text-[10px] text-[#34496f] backdrop-blur-xl">{getStatusLabel(series.status)}</span>
              {!hasChapters && <span className="rounded-full border border-[#97A7D3]/55 bg-[#97A7D3]/25 px-3 py-1 text-[10px] font-bold text-[#263653]">COMING SOON</span>}
            </div>

            <h1 className="mt-3 max-w-3xl font-ellaria-title text-3xl tracking-wide text-[#263653] drop-shadow-sm sm:text-4xl">{series.title}</h1>
            {series.alternativeTitle && <p className="mt-1 font-lucida-bright text-sm italic tracking-wide text-[#52658b]">{series.alternativeTitle}</p>}

            {series.genres.length > 0 && (
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {series.genres.map(({ genre }) => (
                  <Link key={genre.id} href={`/search?type=series&genre=${genre.slug}`} className="rounded-full border border-[#97A7D3]/50 bg-white/65 px-3 py-1.5 text-[11px] font-medium text-[#34496f] backdrop-blur-xl transition hover:border-[#7188bd] hover:bg-white/90">{genre.name}</Link>
                ))}
              </div>
            )}

            {(series.author || series.artist || series.owner) && (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5 text-xs text-[#34496f]">
                {series.author && <span className="inline-flex items-center gap-2 rounded-full border border-[#97A7D3]/35 bg-white/55 px-3 py-2"><PenLine size={14} className="text-[#6379aa]" /> Author: {series.author}</span>}
                {series.artist && <span className="inline-flex items-center gap-2 rounded-full border border-[#97A7D3]/35 bg-white/55 px-3 py-2"><Palette size={14} className="text-[#6379aa]" /> Artist: {series.artist}</span>}
                {series.owner && (
                  <Link href={`/profile/${series.owner.username}`} className="group relative inline-flex items-center gap-2 rounded-full border border-[#97A7D3]/60 bg-white/75 py-1.5 pl-1.5 pr-3 shadow-[0_3px_12px_rgba(38,54,83,.08)] transition hover:-translate-y-0.5 hover:border-[#7188bd] hover:bg-white">
                    <span className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-visible" style={{ border: '0', boxShadow: 'none', background: 'transparent' }}>
                      <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border-0 bg-[#97A7D3]/35 text-[#34496f] ring-0 shadow-none">
                        {series.owner.avatar ? <img src={series.owner.avatar} alt="" className="h-full w-full object-cover" /> : <User size={15} />}
                      </span>
                      {series.owner.frames[0]?.frame.image && (
                        <img
                          src={series.owner.frames[0].frame.image}
                          alt={series.owner.frames[0].frame.name}
                          title={series.owner.frames[0].frame.name}
                          draggable={false}
                          className="pointer-events-none absolute left-1/2 top-1/2 z-10 h-[46px] w-[46px] max-w-none -translate-x-1/2 -translate-y-1/2 object-contain mix-blend-multiply"
                        />
                      )}
                    </span>
                    <span className="flex min-w-0 flex-col items-start leading-tight">
                      <span className="text-[9px] font-medium uppercase tracking-[.12em] text-[#7180a0]">Diunggah oleh</span>
                      <span className="max-w-[150px] truncate text-[11px] font-semibold text-[#263653] group-hover:text-[#526895]">{series.owner.displayName || series.owner.username}</span>
                    </span>
                  </Link>
                )}
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-[#34496f]">
              <span className="inline-flex items-center gap-1.5"><Star size={15} className="fill-[#F1D38A] text-[#F1D38A]" /><strong><SeriesRatingAverage seriesId={series.id} initialAverage={series.rating} /></strong><span className="text-[#7180a0]">Rating</span></span>
              <span className="inline-flex items-center gap-1.5"><Eye size={15} className="text-[#6379aa]" /><strong><SeriesViewCount seriesSlug={slug} initialViews={series.views} /></strong><span className="text-[#7180a0]">Views</span></span>
              <span className="inline-flex items-center gap-1.5"><Bookmark size={15} className="text-[#BFCBE8]" /><strong><SeriesBookmarkCount seriesId={series.id} initialCount={series._count.bookmarks} /></strong><span className="text-[#7180a0]">Library</span></span>
              <span className="inline-flex items-center gap-1.5"><BookOpen size={15} className="text-[#BFCBE8]" /><strong>{series._count.chapters}</strong><span className="text-[#7180a0]">Chapter</span></span>
            </div>

            <div className="mt-4 w-full max-w-xs">
              <ReportSeriesButton seriesId={series.id} seriesTitle={series.title} />
            </div>

            <div className="mt-3 flex w-full max-w-2xl flex-wrap items-center justify-center gap-2.5">
              {firstChapter ? (
                <Link href={`/reader/${series.slug}/${firstChapter.id}`} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#DFE6E9] to-[#97A7D3] px-5 text-sm font-bold text-[#263653] shadow-[0_8px_24px_rgba(151,167,211,.28)] transition hover:brightness-105">
                  <Play size={16} fill="currentColor" /> Mulai Membaca
                </Link>
              ) : <button disabled className="min-h-12 flex-1 rounded-full border border-[#97A7D3]/40 bg-white/55 px-5 text-sm text-[#7180a0]">Belum Ada Chapter</button>}
              <div className="min-w-[132px] flex-1"><BookmarkButton seriesId={series.id} /></div>
            </div>
          </div>
        </section>

        <section className="series-detail-panel mt-4 rounded-[22px] p-4 shadow-[0_8px_28px_rgba(38,54,83,.07)] backdrop-blur-2xl sm:p-5">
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
    
