
import Link from 'next/link'
import { prisma } from '@/lib/db/prisma'

export const dynamic = 'force-dynamic'

export default async function TrendingPage() {
  const series = await prisma.series.findMany({
    where: {
      published: true,
      is18Plus: false,
      OR: [{ releaseAt: null }, { releaseAt: { lte: new Date() } }],
    },
    orderBy: [
      { readingCount: 'desc' },
      { views: 'desc' },
    ],
    take: 100,
    select: {
      id: true,
      title: true,
      slug: true,
      cover: true,
      type: true,
      description: true,
      readingCount: true,
    },
  })

  return (
    <main className="min-h-screen bg-[#241d27] px-3 py-5 text-white sm:px-5">
      <div className="mx-auto max-w-7xl">
        <div className="mb-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#D9C8D8]/70">
            Pilihan pembaca
          </p>
          <h1 className="font-[Cambria,Georgia,serif] mt-2 text-2xl font-bold">Trending</h1>
          <p className="mt-2 text-xs text-white/45">
            Seri yang sedang banyak dibaca komunitas Ellaria.
          </p>
        </div>

        {series.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-[#493b49]/60 px-4 py-10 text-center">
            <p className="text-sm font-semibold text-white/75">
              Belum ada komik trending
            </p>
            <p className="mt-1 text-xs text-white/40">
              Komik populer akan muncul di sini setelah tersedia.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {series.map((item, index) => (
              <Link
                key={item.id}
                href={`/series/${item.slug}`}
                className="group min-w-0"
              >
                <div className="relative aspect-[9/16] overflow-hidden rounded-xl border border-white/10 bg-[#493b49]">
                  {item.cover ? (
                    <img
                      src={item.cover}
                      alt={item.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[10px] text-white/35">
                      Cover belum tersedia
                    </div>
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-[#241d27] via-transparent to-black/20" />

                  <span className="absolute left-2 top-2 rounded-md bg-[#493b49]/90 px-2 py-1 text-[10px] font-bold text-rose-200">
                    #{index + 1}
                  </span>

                  <span className="absolute bottom-2 left-2 rounded-md border border-white/15 bg-black/40 px-2 py-1 text-[9px] text-white/80">
                    {String(item.type).replace('_', ' ')}
                  </span>
                </div>

                <h2 className="mt-2 line-clamp-2 text-xs font-semibold text-white/85 group-hover:text-rose-200">
                  {item.title}
                </h2>

                <p className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-white/40">
                  {item.description || 'Sedang populer di Ellaria.'}
                </p>

                <p className="mt-1 text-[10px] text-[#D9C8D8]/70">
                  {item.readingCount.toLocaleString('id-ID')} kali dibaca
                </p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
