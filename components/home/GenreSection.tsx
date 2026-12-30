
import Link from 'next/link'

type Genre = {
  id: string
  name: string
  slug: string
}

export default function GenreSection({
  genres = [],
}: {
  genres?: Genre[]
}) {
  return (
    <section className="px-3 py-5 sm:px-4 sm:py-6">
      <div className="mx-auto max-w-7xl">
        <div className="mb-4">
          <p className="mb-1 text-[9px] font-semibold uppercase tracking-[0.16em] text-sky-200/70">
            Find your story
          </p>

          <h2 className="flex items-center gap-2 text-base font-bold text-white sm:text-lg">
            <span className="h-5 w-1 rounded-full bg-sky-200" />
            Explore Genres
          </h2>

          <p className="mt-1 text-[10px] text-white/50 sm:text-xs">
            Temukan cerita berdasarkan genre favoritmu.
          </p>
        </div>

        {genres.length === 0 ? (
          <div className="liquid-glass rounded-xl border border-slate-100/10 bg-slate-100/[0.035] px-4 py-6 text-center">
            <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl border border-slate-100/15 bg-slate-100/[0.06] text-slate-100">
              <span className="text-lg">?</span>
            </div>

            <p className="text-xs font-semibold text-white/80">
              Genre belum tersedia
            </p>

            <p className="mt-1 text-[10px] text-white/45">
              Kategori akan muncul setelah tersedia.
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {genres.map((genre) => (
              <Link
                key={genre.id}
                href={`/search?genre=${encodeURIComponent(genre.slug)}`}
                className="liquid-glass rounded-full border border-slate-100/10 bg-slate-100/[0.035] px-3.5 py-2 text-[11px] font-medium text-white/75 transition-colors hover:border-sky-200/30 hover:bg-slate-100/[0.09] hover:text-slate-100 sm:text-xs"
              >
                {genre.name}
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
      
