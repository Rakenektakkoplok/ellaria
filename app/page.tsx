import Announcement from '@/components/home/Announcement'
import Community from '@/components/home/Community'
import HomeShowcase from '@/components/home/HomeShowcase'
import RankingPodium from '@/components/home/RankingPodium'
import Trending from '@/components/home/Trending'
import NewSeries from '@/components/home/NewSeries'
import ComingSoon from '@/components/home/ComingSoon'
import LatestRelease from '@/components/home/LatestRelease'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import type { PrismaClient } from '@prisma/client'

export const dynamic = 'force-dynamic'

async function getHomeData(db: PrismaClient) {
  try {
    // Keep database reads sequential to respect the Neon connection pool limit.
    const trendingSeries = await db.series.findMany({
      where: { published: true, is18Plus: false, OR: [{ releaseAt: null }, { releaseAt: { lte: new Date() } }] },
      orderBy: [{ readingCount: 'desc' }, { views: 'desc' }],
      take: 10,
      select: { id: true, title: true, slug: true, cover: true, type: true, description: true, rating: true, is18Plus: true },
    })

    const newSeries = await db.series.findMany({
      where: { published: true, is18Plus: false, OR: [{ releaseAt: null }, { releaseAt: { lte: new Date() } }] },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { id: true, title: true, slug: true, cover: true, type: true, description: true, rating: true, is18Plus: true },
    })

    const comingSoonSeries = await db.series.findMany({
      where: { published: true, is18Plus: false, releaseAt: { gt: new Date() }, chapters: { none: { isPublished: true } } },
      orderBy: { releaseAt: 'asc' },
      take: 10,
      select: {
        id: true, title: true, slug: true, cover: true, type: true, description: true,
        author: true, artist: true, releaseAt: true,
        genres: { select: { genre: { select: { name: true } } } },
      },
    })

    const latestChapters = await db.chapter.findMany({
      where: { isPublished: true, series: { published: true, is18Plus: false, OR: [{ releaseAt: null }, { releaseAt: { lte: new Date() } }] } },
      orderBy: { createdAt: 'desc' },
      distinct: ['seriesId'],
      take: 12,
      select: {
        id: true, chapterNumber: true, createdAt: true,
        series: { select: { id: true, title: true, slug: true, cover: true, type: true, is18Plus: true } },
      },
    })

    return { trendingSeries, newSeries, comingSoonSeries, latestChapters }
  } catch (error) {
    console.error('HOME DATA ERROR:', error)
    return { trendingSeries: [], newSeries: [], comingSoonSeries: [], latestChapters: [] }
  }
}

export default async function HomePage() {
  const data = await withRuntimePrisma((db) => getHomeData(db))
  const trendingItems = data.trendingSeries.map((item) => ({
    id: item.id, title: item.title, slug: item.slug, cover: item.cover || null,
    type: String(item.type), description: item.description || null, rating: item.rating, is18Plus: item.is18Plus,
  }))
  const newSeriesItems = data.newSeries.map((item) => ({
    id: item.id, title: item.title, slug: item.slug, cover: item.cover || null,
    type: String(item.type), description: item.description || null, rating: item.rating, is18Plus: item.is18Plus,
  }))
  const comingSoonItems = data.comingSoonSeries.map((item) => ({
    id: item.id, title: item.title, slug: item.slug, cover: item.cover || null,
    type: String(item.type), description: item.description || null,
    author: item.author || null, artist: item.artist || null, releaseAt: item.releaseAt?.toISOString() || null,
    genres: item.genres.map((entry) => entry.genre.name),
  }))
  const latestItems = data.latestChapters.map((chapter) => ({
    id: chapter.series.id, chapterId: chapter.id, title: chapter.series.title,
    slug: chapter.series.slug, cover: chapter.series.cover || null,
    chapter: chapter.chapterNumber, type: String(chapter.series.type),
    is18Plus: chapter.series.is18Plus, updatedAt: chapter.createdAt.toISOString(),
  }))

  return (
    <main className="ellaria-home-redesign relative z-[1] min-h-screen text-white">
      <Announcement />
      <HomeShowcase />
      <RankingPodium />
      <Community />
      <Trending items={trendingItems} />
      <NewSeries items={newSeriesItems} />
      <LatestRelease items={latestItems} />
      <ComingSoon items={comingSoonItems} />
    </main>
  )
}
