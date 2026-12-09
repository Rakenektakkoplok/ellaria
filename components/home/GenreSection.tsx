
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
    <section className="relative overflow-hidden px-4 py-7">
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-48 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full bg-violet-600/10 blur-3xl" />

      <div className="relative z-10 mx-auto max-w-7xl">
        <div className="mb-5">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.25em] text-violet-300/70">
            Find your story
          </p>
          <h2 className="flex items-center gap-2 text-xl font-bold text-white">
            <span className="h-6 w-1 rounded-full bg-violet-400 shadow-[0_0_12px_rgba(167,139,250,0.6)]" />
            Explore Genres
          </h2>
        </div>

        {genres.length === 0 ? (
          <div className="rounded-2xl border border-violet-300/15 bg-white/[0.04] p-7 text-center shadow-xl backdrop-blur-2xl">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-violet-300/20 bg-violet-400/10 text-2xl">
              ✧
            </div>
            <p className="text-sm font-semibold text-white/80">
              Genre belum tersedia
            </p>
            <p className="mt-1 text-xs text-white/40">
              Kategori akan muncul setelah tersedia.
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2.5">
            {genres.map((genre) => (
              <Link
                key={genre.id}
                href={`/search?genre=${genre.slug}`}
                className="rounded-full border border-violet-300/15 bg-white/[0.04] px-4 py-2.5 text-xs font-medium text-white/70 shadow-sm backdrop-blur-xl transition duration-300 hover:border-violet-300/40 hover:bg-violet-400/10 hover:text-violet-200 sm:text-sm"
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
