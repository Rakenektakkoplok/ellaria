
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'

type LatestItem = {
  id: string
  title: string
  slug: string
  cover?: string | null
  chapter?: number
  chapterId?: string | null
  type?: string
  is18Plus?: boolean
  updatedAt?: string
}

function formatRelativeTime(value?: string) {
  if (!value) return ''
  const timestamp = new Date(value).getTime()
  if (!Number.isFinite(timestamp)) return ''
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000))
  if (seconds < 60) return 'Baru saja'
  if (seconds < 3600) return Math.floor(seconds / 60) + ' menit lalu'
  if (seconds < 86400) return Math.floor(seconds / 3600) + ' jam lalu'
  if (seconds < 604800) return Math.floor(seconds / 86400) + ' hari lalu'
  return new Date(value).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}

export default function LatestRelease({
  items = [],
}: {
  items?: LatestItem[]
}) {
  return (
    <section className="px-3 py-4 sm:px-4 sm:py-5">
      <div className="mx-auto max-w-7xl">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <p className="mb-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-[#53668e]">
              Chapter terbaru
            </p>
            <h2 className="text-base font-bold text-[#263653] sm:text-lg">
              New Update
            </h2>
          </div>

          <Link
            href="/new-update"
            className="liquid-glass inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-[10px] font-semibold text-[#34496f] transition hover:bg-[#97a7d3]/20"
          >
            Lihat Semua <ArrowRight size={12} />
          </Link>
        </div>

        {items.length === 0 ? (
          <div className="liquid-glass rounded-xl px-3 py-6 text-center">
            <p className="text-xs font-semibold text-[#34496f]">
              Belum ada update terbaru
            </p>
            <p className="mt-1 text-[10px] text-[#64718a]">
              Chapter baru akan muncul setelah diterbitkan.
            </p>
          </div>
        ) : (
          <div className="-mx-3 flex snap-x snap-mandatory gap-2 overflow-x-auto px-3 pb-2 scrollbar-hide sm:-mx-4 sm:gap-4 sm:px-4">
            {items.map((item) => {
              const href = item.chapterId
                ? `/reader/${item.slug}/${item.chapterId}`
                : `/series/${item.slug}`

              return (
                <Link
                  key={item.id}
                  href={href}
                  className="group w-[116px] shrink-0 snap-start sm:w-[136px]"
                >
                  <div className="liquid-glass relative aspect-[9/14] overflow-hidden rounded-2xl">
                    {item.cover ? (
                      <img
                        src={item.cover}
                        alt={item.title}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[10px] text-white/40">
                        Cover belum tersedia
                      </div>
                    )}

                    <div className="absolute inset-0 bg-gradient-to-t from-[#241d27]/75 via-[#241d27]/5 to-transparent" />

                    {item.type && (
                      <span className="absolute left-2 top-2 rounded-lg border border-white/20 bg-[#241d27]/70 px-1.5 py-0.5 text-[8px] text-white/90 backdrop-blur-xl">
                        {item.type}
                      </span>
                    )}

                    {item.is18Plus && (
                      <span className="absolute right-2 top-2 rounded-lg border border-red-300/30 bg-red-500/75 px-2 py-1 text-[8px] font-bold text-white backdrop-blur-xl">
                        18+
                      </span>
                    )}

                    {item.chapter !== undefined && (
                      <span className="absolute bottom-2 left-2 rounded-lg border border-white/20 bg-[#241d27]/75 px-2 py-1 text-[9px] font-semibold text-white backdrop-blur-xl">
                        Ch. {item.chapter}
                      </span>
                    )}
                  </div>

                  <p className="mt-1.5 line-clamp-2 font-lucida-bright text-[10px] font-semibold leading-snug text-[#34496f] transition-colors group-hover:text-[#536b9b] sm:text-xs">
                    {item.title}
                  </p>
                  <p className="mt-1 line-clamp-1 text-[9px] font-medium text-[#64718a]">{item.chapter !== undefined ? 'Ch. ' + item.chapter : 'Chapter terbaru'}{formatRelativeTime(item.updatedAt) ? ' · ' + formatRelativeTime(item.updatedAt) : ''}</p>
                </Link>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
      
