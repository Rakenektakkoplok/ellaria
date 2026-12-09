
import Link from 'next/link'
import { prisma } from '@/lib/db/prisma'

export const dynamic = 'force-dynamic'

export default async function NewUpdatePage() {
  const chapters = await prisma.chapter.findMany({
    where: {
      isPublished: true,
      series: {
        published: true,
      },
    },
    orderBy: {
      createdAt: 'desc',
    },
    take: 100,
    select: {
      id: true,
      chapterNumber: true,
      title: true,
      createdAt: true,
      series: {
        select: {
          title: true,
          slug: true,
          cover: true,
          type: true,
        },
      },
    },
  })

  return (
    <main className="min-h-screen px-4 py-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-8">
          <p className="text-sm font-semibold uppercase tracking-widest text-violet-400">
            Ellaria Library
          </p>
          <h1 className="mt-2 text-3xl font-bold text-white">
            New Update
          </h1>
          <p className="mt-2 text-sm text-white/50">
            Temukan chapter terbaru dari komik favoritmu.
          </p>
        </div>

        {chapters.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-10 text-center">
            <h2 className="font-semibold text-white">
              Belum ada update terbaru
            </h2>
            <p className="mt-2 text-sm text-white/50">
              Chapter baru akan muncul di sini setelah diterbitkan.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {chapters.map((chapter) => (
              <Link
                key={chapter.id}
                href={`/series/${chapter.series.slug}`}
                className="group overflow-hidden rounded-xl border border-white/10 bg-[#100e1c] transition hover:border-violet-500/50"
              >
                <div className="aspect-[3/4] overflow-hidden bg-white/5">
                  <img
                    src={chapter.series.cover || '/images/placeholder-cover.jpg'}
                    alt={chapter.series.title}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                </div>

                <div className="p-3">
                  <h2 className="line-clamp-2 text-sm font-semibold text-white group-hover:text-violet-400">
                    {chapter.series.title}
                  </h2>

                  <p className="mt-2 text-xs text-violet-400">
                    Chapter {chapter.chapterNumber}
                  </p>

                  {chapter.title && (
                    <p className="mt-1 truncate text-xs text-white/50">
                      {chapter.title}
                    </p>
                  )}

                  <p className="mt-2 text-[10px] text-white/35">
                    {new Date(chapter.createdAt).toLocaleDateString('id-ID', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </main>
  )
      }
            
