import Link from 'next/link'
import { BookOpen } from 'lucide-react'

import Announcement from '@/components/home/Announcement'
import Community from '@/components/home/Community'
import HomeShowcase from '@/components/home/HomeShowcase'
import RankingPodium from '@/components/home/RankingPodium'
import Trending from '@/components/home/Trending'
import NewSeries from '@/components/home/NewSeries'
import ComingSoon from '@/components/home/ComingSoon'
import LatestRelease from '@/components/home/LatestRelease'
import GenreSection from '@/components/home/GenreSection'
import { prisma } from '@/lib/db/prisma'

export const dynamic = 'force-dynamic'

async function getHomeData() {
  try {
    // Keep database reads sequential: the Neon pool has a small per-instance
    // connection limit, and parallel queries here can exhaust it under load.
    const trendingSeries = await prisma.series.findMany({
      where: { published: true, is18Plus: false },
      orderBy: [{ readingCount: 'desc' }, { views: 'desc' }],
      take: 10,
      select: { id: true, title: true, slug: true, cover: true, type: true, description: true, is18Plus: true },
    })

    const newSeries = await prisma.series.findMany({
      where: { published: true, is18Plus: false },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { id: true, title: true, slug: true, cover: true, type: true, description: true, is18Plus: true },
    })

    const comingSoonSeries = await prisma.series.findMany({
      where: {
        published: true,
        is18Plus: false,
        chapters: { none: { isPublished: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: {
        id: true,
        title: true,
        slug: true,
        cover: true,
        type: true,
        description: true,
        author: true,
        artist: true,
        genres: { select: { genre: { select: { name: true } } } },
      },
    })

    const latestChapters = await prisma.chapter.findMany({
      where: { isPublished: true, series: { published: true, is18Plus: false } },
      orderBy: { createdAt: 'desc' },
      distinct: ['seriesId'],
      take: 12,
      select: {
        id: true,
        chapterNumber: true,
        series: { select: { id: true, title: true, slug: true, cover: true, type: true, is18Plus: true } },
      },
    })

    const genres = await prisma.genre.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
      take: 24,
      select: { id: true, name: true, slug: true },
    })

    return { trendingSeries, newSeries, comingSoonSeries, latestChapters, genres }
  } catch (error) {
    console.error('HOME DATA ERROR:', error)
    return { trendingSeries: [], newSeries: [], comingSoonSeries: [], latestChapters: [], genres: [] }
  }
}

function GuideShortcut() {
  return (
    <section className="px-3 py-2 sm:px-4">
      <div className="mx-auto max-w-7xl">
        <Link
          href="/panduan"
          className="group flex items-center gap-3 rounded-xl border border-slate-100/10 bg-slate-100/[0.025] px-3 py-2.5 transition hover:bg-slate-100/[0.06]"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-100/15 bg-slate-100/[0.06] text-slate-100">
            <BookOpen size={17} strokeWidth={1.8} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-semibold text-white/80">Panduan Ellaria</span>
            <span className="mt-0.5 block text-[9px] text-white/45">Bantuan dan cara menggunakan fitur</span>
          </span>
          <span className="text-xs text-slate-100/65 transition group-hover:translate-x-0.5">›</span>
        </Link>
      </div>
    </section>
  )
}

export default async function HomePage() {
  const data = await getHomeData()
  const trendingItems = data.trendingSeries.map((item) => ({
    id: item.id, title: item.title, slug: item.slug, cover: item.cover || null,
    type: String(item.type), description: item.description || null, is18Plus: item.is18Plus,
  }))
  const newSeriesItems = data.newSeries.map((item) => ({
    id: item.id, title: item.title, slug: item.slug, cover: item.cover || null,
    type: String(item.type), description: item.description || null, is18Plus: item.is18Plus,
  }))
  const comingSoonItems = data.comingSoonSeries.map((item) => ({
    id: item.id,
    title: item.title,
    slug: item.slug,
    cover: item.cover || null,
    type: String(item.type),
    description: item.description || null,
    author: item.author || null,
    artist: item.artist || null,
    genres: item.genres.map((entry) => entry.genre.name),
  }))

  const latestItems = data.latestChapters.map((chapter) => ({
    id: chapter.series.id, chapterId: chapter.id, title: chapter.series.title,
    slug: chapter.series.slug, cover: chapter.series.cover || null,
    chapter: chapter.chapterNumber, type: String(chapter.series.type), is18Plus: chapter.series.is18Plus,
  }))

  return (
    <main className="relative z-[1] min-h-screen text-white">
      <Announcement />
      <HomeShowcase />
      <RankingPodium />
      <Community />
      <Trending items={trendingItems} />
      <NewSeries items={newSeriesItems} />
      <ComingSoon items={comingSoonItems} />
      <LatestRelease items={latestItems} />
      <GenreSection genres={data.genres} />
      <GuideShortcut />
    </main>
  )
}
