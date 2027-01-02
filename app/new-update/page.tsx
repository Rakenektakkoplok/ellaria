import Link from 'next/link'
import { withRuntimePrisma } from '@/lib/db/cloudflare'

export const dynamic = 'force-dynamic'

export default async function NewUpdatePage() {
  return withRuntimePrisma(async (db) => {
  const chapters = await db.chapter.findMany({
    where: {
      isPublished: true,
      series: { published: true, is18Plus: false, OR: [{ releaseAt: null }, { releaseAt: { lte: new Date() } }] },
    },
    orderBy: { createdAt: 'desc' },
    take: 150,
    select: {
      id: true,
      chapterNumber: true,
      title: true,
      createdAt: true,
      series: {
        select: { id: true, title: true, slug: true, cover: true, type: true },
      },
    },
  })

  const grouped = new Map<string, {
    series: (typeof chapters)[number]['series']
    chapters: typeof chapters
  }>()

  for (const chapter of chapters) {
    const existing = grouped.get(chapter.series.id)
    if (existing) existing.chapters.push(chapter)
    else grouped.set(chapter.series.id, { series: chapter.series, chapters: [chapter] })
  }

  const updates = Array.from(grouped.values())

  return (
    <main className="ellaria-home-redesign min-h-screen bg-[#DFE6E9] px-3 py-5 text-[#34496f] sm:px-5 sm:py-6">
      <div className="mx-auto max-w-7xl">
        <header className="mb-4">
          <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[#53668e]">Ellaria Library</p>
          <h1 className="font-[Cambria,Georgia,serif] mt-1 text-xl font-bold sm:text-2xl">New Update</h1>
          <p className="mt-1 text-[11px] text-[#64718a]">Update terbaru dikelompokkan berdasarkan seri.</p>
        </header>

        {updates.length === 0 ? (
          <div className="liquid-glass rounded-2xl border border-white/50 px-4 py-8 text-center">
            <p className="text-sm font-semibold text-[#34496f]">Belum ada update terbaru</p>
            <p className="mt-1 text-xs text-[#64718a]">Chapter baru akan muncul di sini setelah diterbitkan.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {updates.map(({ series, chapters: seriesChapters }) => (
              <article key={series.id} className="flex min-w-0 gap-3 liquid-glass rounded-2xl border border-white/50 p-3">
                <Link href={`/series/${series.slug}`} className="h-[88px] w-[66px] shrink-0 overflow-hidden rounded-lg bg-[#97A7D3]/20">
                  {series.cover ? <img src={series.cover} alt={series.title} loading="lazy" className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center px-1 text-center text-[9px] text-[#64718a]">Cover belum ada</span>}
                </Link>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[9px] uppercase tracking-wide text-[#536b9b]">{String(series.type).replace('_', ' ')}</span>
                    <span className="shrink-0 rounded-full bg-[#97A7D3]/35 px-2 py-0.5 text-[9px] text-[#34496f]">{seriesChapters.length} chapter baru</span>
                  </div>
                  <Link href={`/series/${series.slug}`} className="mt-1 block truncate text-xs font-semibold text-[#34496f] hover:text-[#536b9b]">{series.title}</Link>
                  <ul className="mt-1.5 space-y-1">
                    {seriesChapters.slice(0, 3).map(chapter => (
                      <li key={chapter.id}>
                        <Link href={`/reader/${series.slug}/${chapter.id}`} className="flex min-w-0 items-center justify-between gap-2 text-[10px] text-[#53668e] hover:text-[#34496f]">
                          <span className="min-w-0 truncate">Chapter {chapter.chapterNumber}{chapter.title ? ` · ${chapter.title}` : ''}</span>
                          <span className="shrink-0 text-[9px] text-[#64718a]">{new Date(chapter.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {seriesChapters.length > 3 && <p className="mt-1 text-[9px] text-[#64718a]">+{seriesChapters.length - 3} chapter lainnya</p>}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  )
  })
}
