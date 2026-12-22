
import { unstable_cache } from 'next/cache'
import Link from 'next/link'

import Announcement from '@/components/home/Announcement'
import Community from '@/components/home/Community'
import HomeShowcase from '@/components/home/HomeShowcase'
import Trending from '@/components/home/Trending'
import NewSeries from '@/components/home/NewSeries'
import LatestRelease from '@/components/home/LatestRelease'
import GenreSection from '@/components/home/GenreSection'
import ContinueReading from '@/components/home/ContinueReading'
import { prisma } from '@/lib/db/prisma'

export const dynamic = 'force-dynamic'

const getCachedHomeData = unstable_cache(
  async () => {
    const [
      trendingSeries,
      newSeries,
      latestChapters,
      genres,
    ] = await Promise.all([
      prisma.series.findMany({
        where: { published: true, is18Plus: false },
        orderBy: [
          { readingCount: 'desc' },
          { views: 'desc' },
        ],
        take: 10,
        select: {
          id: true,
          title: true,
          slug: true,
          cover: true,
          type: true,
          is18Plus: true,
        },
      }),

      prisma.series.findMany({
        where: { published: true, is18Plus: false },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: {
          id: true,
          title: true,
          slug: true,
          cover: true,
          type: true,
          description: true,
          is18Plus: true,
        },
      }),

      prisma.chapter.findMany({
        where: {
          isPublished: true,
          series: { published: true, is18Plus: false },
        },
        orderBy: { createdAt: 'desc' },
        distinct: ['seriesId'],
        take: 12,
        select: {
          id: true,
          chapterNumber: true,
          series: {
            select: {
              id: true,
              title: true,
              slug: true,
              cover: true,
              type: true,
              is18Plus: true,
            },
          },
        },
      }),

      prisma.genre.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        take: 24,
        select: {
          id: true,
          name: true,
          slug: true,
        },
      }),
    ])

    return {
      trendingSeries,
      newSeries,
      latestChapters,
      genres,
    }
  },
  ['ellaria-home-data-v2'],
  {
    revalidate: 60,
  }
)

async function getHomeData() {
  try {
    return await getCachedHomeData()
  } catch (error) {
    console.error('HOME DATA ERROR:', error)

    return {
      trendingSeries: [],
      newSeries: [],
      latestChapters: [],
      genres: [],
    }
  }
}

function GuideSection() {
  return (
    <section className="px-3 py-5 sm:px-4">
      <div className="mx-auto max-w-7xl">
        <div className="liquid-glass rounded-2xl border border-sky-100/10 bg-sky-100/[0.045] p-4 shadow-sm sm:p-5">
          <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-sky-200/75">
            Get started with Ellaria
          </p>

          <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white sm:text-lg">
                Panduan Ellaria
              </h2>
              <p className="mt-1 max-w-lg text-[10px] leading-relaxed text-white/55 sm:text-xs">
                Kenali fitur Ellaria dan pelajari cara membaca,
                menemukan cerita, serta bergabung dengan komunitas.
              </p>
            </div>

            <Link
              href="/panduan"
              className="liquid-glass shrink-0 rounded-xl border border-sky-100/15 bg-sky-100/[0.08] px-3 py-2 text-[10px] font-semibold text-sky-100 transition hover:bg-sky-100/[0.14]"
            >
              Baca Panduan
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}

export default async function HomePage() {
  const data = await getHomeData()

  const trendingItems = data.trendingSeries.map((item) => ({
    id: item.id,
    title: item.title,
    slug: item.slug,
    cover: item.cover || null,
    type: String(item.type),
    is18Plus: item.is18Plus,
  }))

  const newSeriesItems = data.newSeries.map((item) => ({
    id: item.id,
    title: item.title,
    slug: item.slug,
    cover: item.cover || null,
    type: String(item.type),
    description: item.description || null,
    is18Plus: item.is18Plus,
  }))

  const latestItems = data.latestChapters.map((chapter) => ({
    id: chapter.series.id,
    chapterId: chapter.id,
    title: chapter.series.title,
    slug: chapter.series.slug,
    cover: chapter.series.cover || null,
    chapter: chapter.chapterNumber,
    type: String(chapter.series.type),
    is18Plus: chapter.series.is18Plus,
  }))

  return (
    <main className="relative z-[1] min-h-screen pt-[72px] text-white sm:pt-20">
      <Announcement />
      <HomeShowcase />
      <Community />

      <Trending items={trendingItems} />
      <NewSeries items={newSeriesItems} />
      <LatestRelease items={latestItems} />

      <GenreSection genres={data.genres} />
      <ContinueReading />
      <GuideSection />
    </main>
  )
}
      
