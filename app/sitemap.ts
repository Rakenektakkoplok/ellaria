import type { MetadataRoute } from 'next'
import { prisma } from '@/lib/db/prisma'

const BASE_URL = 'https://ellaria-nine.vercel.app'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticPages: MetadataRoute.Sitemap = [
    { url: BASE_URL, changeFrequency: 'daily', priority: 1 },
    { url: `${BASE_URL}/discover`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${BASE_URL}/panduan`, changeFrequency: 'monthly', priority: 0.5 },
  ]

  // CI builds may intentionally run without production database credentials.
  // Keep the static sitemap available there; production still includes published
  // series whenever DATABASE_URL is configured.
  if (!process.env.DATABASE_URL) {
    return staticPages
  }

  try {
    const series = await prisma.series.findMany({
      where: { published: true, is18Plus: false },
      select: { slug: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
      take: 5000,
    })

    const seriesPages: MetadataRoute.Sitemap = series.map((item) => ({
      url: `${BASE_URL}/series/${item.slug}`,
      lastModified: item.updatedAt,
      changeFrequency: 'weekly',
      priority: 0.8,
    }))

    return [...staticPages, ...seriesPages]
  } catch (error) {
    console.error('SITEMAP GENERATION ERROR:', error)
    return staticPages
  }
}
