
import Link from 'next/link'
import { withRuntimePrisma } from '@/lib/db/cloudflare'

export const dynamic = 'force-dynamic'

export default async function NewSeriesPage() {
  return withRuntimePrisma(async (db) => {
  const series = await db.series.findMany({
    where: {
      published: true,
      is18Plus: false,
      OR: [{ releaseAt: null }, { releaseAt: { lte: new Date() } }],
    },
    orderBy: {
      createdAt: 'desc',
    },
    take: 100,
    select: {
      id: true,
      title: true,
      slug: true,
      cover: true,
      type: true,
      description: true,
      createdAt: true,
    },
  })

  return (
    <main className="ellaria-home-redesign min-h-screen bg-[#DFE6E9] px-3 py-5 text-[#34496f] sm:px-5">
      <div className="mx-auto max-w-7xl">
        <div className="mb-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#53668e]">
            Ellaria Library
          </p>
          <h1 className="font-[Cambria,Georgia,serif] mt-2 text-2xl font-bold">New Series</h1>
          <p className="mt-2 text-xs text-[#64718a]">
            Jelajahi seri terbaru yang hadir di Ellaria.
          </p>
        </div>

        {series.length === 0 ? (
          <div className="liquid-glass rounded-2xl border border-white/50 px-4 py-10 text-center">
            <p className="text-sm font-semibold text-[#34496f]">
              Belum ada seri baru
            </p>
            <p className="mt-1 text-xs text-[#64718a]">
              Seri yang baru diterbitkan akan muncul di sini.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {series.map((item) => (
              <Link
                key={item.id}
                href={`/series/${item.slug}`}
                className="group min-w-0"
              >
                <div className="relative aspect-[9/16] overflow-hidden rounded-xl border border-white/40 bg-[#97A7D3]/20">
                  {item.cover ? (
                    <img
                      src={item.cover}
                      alt={item.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[10px] text-[#34496f]/50">
                      Cover belum tersedia
                    </div>
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-[#34496f]/75 via-transparent to-black/10" />

                  <span className="absolute left-2 top-2 rounded-md bg-[#97A7D3]/90 px-2 py-1 text-[9px] font-bold text-[#34496f]">
                    BARU
                  </span>

                  <span className="absolute bottom-2 left-2 rounded-md border border-white/25 bg-[#34496f]/65 px-2 py-1 text-[9px] text-white">
                    {String(item.type).replace('_', ' ')}
                  </span>
                </div>

                <h2 className="mt-2 line-clamp-2 text-xs font-semibold text-[#34496f] group-hover:text-[#536b9b]">
                  {item.title}
                </h2>

                <p className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-[#64718a]">
                  {item.description || 'Cerita baru untuk kamu jelajahi.'}
                </p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </main>
  )
  })
}
