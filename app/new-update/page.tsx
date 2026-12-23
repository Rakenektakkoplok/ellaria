
import Link from 'next/link'
import { prisma } from '@/lib/db/prisma'

export const dynamic = 'force-dynamic'

export default async function NewUpdatePage() {
  const chapters = await prisma.chapter.findMany({
    where: {
      isPublished: true,
      series: {
        published: true,
        is18Plus: false,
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
    <main className="min-h-screen bg-[#192838] px-3 py-7 text-white sm:px-5">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#E8C477]/70">
            Ellaria Library
          </p>
          <h1 className="mt-2 text-2xl font-bold">New Update</h1>
          <p className="mt-2 text-xs text-white/45">
            Temukan chapter terbaru dari berbagai seri di Ellaria.
          </p>
        </div>

        {chapters.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-[#292039]/60 px-4 py-10 text-center">
            <p className="text-sm font-semibold text-white/75">
              Belum ada update terbaru
            </p>
            <p className="mt-1 text-xs text-white/40">
              Chapter baru akan muncul di sini setelah diterbitkan.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {chapters.map((chapter) => (
              <Link
                key={chapter.id}
                href={`/reader/${chapter.series.slug}/${chapter.id}`}
                className="group min-w-0"
              >
                <div className="relative aspect-[9/16] overflow-hidden rounded-xl border border-white/10 bg-[#292039]">
                  {chapter.series.cover ? (
                    <img
                      src={chapter.series.cover}
                      alt={chapter.series.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[10px] text-white/35">
                      Cover belum tersedia
                    </div>
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-[#171321] via-transparent to-black/10" />

                  <span className="absolute left-2 top-2 rounded-md border border-white/15 bg-black/45 px-2 py-1 text-[9px] text-white/80">
                    {String(chapter.series.type).replace('_', ' ')}
                  </span>

                  <span className="absolute bottom-2 left-2 rounded-md bg-[#B98AFF]/90 px-2 py-1 text-[10px] font-semibold text-[#171321]">
                    Chapter {chapter.chapterNumber}
                  </span>
                </div>

                <h2 className="mt-2 line-clamp-2 text-xs font-semibold text-white/85 group-hover:text-sky-200">
                  {chapter.series.title}
                </h2>

                {chapter.title && (
                  <p className="mt-1 line-clamp-1 text-[10px] text-white/45">
                    {chapter.title}
                  </p>
                )}

                <p className="mt-1 text-[10px] text-white/35">
                  {new Date(chapter.createdAt).toLocaleDateString('id-ID', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
