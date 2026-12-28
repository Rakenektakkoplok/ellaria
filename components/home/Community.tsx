
import Link from 'next/link'
import {
  ArrowRight,
  MessagesSquare,
  Users,
  BookOpen,
  MessageCircle,
} from 'lucide-react'

const features = [
  {
    icon: MessageCircle,
    title: 'Community Feed',
    description: 'Berbagi cerita dan rekomendasi.',
  },
  {
    icon: MessagesSquare,
    title: 'Global Chat',
    description: 'Mengobrol dengan pengguna Ellaria.',
  },
  {
    icon: BookOpen,
    title: 'Series Community',
    description: 'Diskusi bersama penggemar series.',
  },
]

export default function Community() {
  return (
    <section className="px-3 py-4 sm:px-4 sm:py-5">
      <div className="mx-auto max-w-7xl">
        <div className="liquid-glass relative overflow-hidden rounded-[26px] border border-sky-200/15 bg-gradient-to-br from-[#29445c]/90 via-[#1b3046]/95 to-[#142438] p-4 shadow-[0_10px_28px_rgba(0,0,0,0.18)] sm:p-6">
          <div className="pointer-events-none absolute right-0 top-0 h-32 w-32 rounded-full bg-sky-300/[0.08]" />
          <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent" />

          <div className="relative">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-100/20 bg-sky-100/[0.1] text-sky-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
                <Users size={18} />
              </div>
              <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-sky-100/85">
                Connect with everyone
              </span>
            </div>

            <div className="mt-4 max-w-xl">
              <h2 className="font-[var(--font-dm-serif)] text-xl text-white sm:text-3xl">
                Ellaria Community
              </h2>
              <p className="mt-2 text-[11px] leading-relaxed text-white/60 sm:text-sm">
                Bukan hanya tempat membaca. Temukan teman, bagikan pendapat,
                dan ikut menjadi bagian dari komunitas Ellaria.
              </p>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2.5 sm:gap-3">
              {features.map((feature) => {
                const Icon = feature.icon

                return (
                  <div
                    key={feature.title}
                    className="glass-card min-w-0 rounded-2xl border border-sky-100/10 bg-sky-100/[0.045] p-2.5 transition-colors duration-200 hover:bg-sky-100/[0.09] sm:p-4"
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-sky-100/15 bg-sky-100/[0.08] text-sky-100 sm:h-9 sm:w-9">
                      <Icon size={16} />
                    </div>

                    <h3 className="mt-2.5 text-[10px] font-semibold leading-tight text-white sm:text-xs">
                      {feature.title}
                    </h3>

                    <p className="mt-1.5 text-[9px] leading-relaxed text-white/50 sm:text-[10px]">
                      {feature.description}
                    </p>
                  </div>
                )
              })}
            </div>

            <div className="mt-5 flex flex-wrap gap-2.5">
              <Link
                href="/community"
                className="inline-flex items-center gap-2 rounded-xl border border-sky-100/25 bg-sky-100/[0.15] px-4 py-2.5 text-[10px] font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] backdrop-blur-xl transition hover:bg-sky-100/[0.22] sm:text-xs"
              >
                Jelajahi Community
                <ArrowRight size={13} />
              </Link>

              <Link
                href="/community/chat"
                className="inline-flex items-center gap-2 rounded-xl border border-sky-100/15 bg-sky-100/[0.06] px-4 py-2.5 text-[10px] font-semibold text-white/85 backdrop-blur-xl transition hover:bg-sky-100/[0.12] sm:text-xs"
              >
                <MessagesSquare size={13} />
                Global Chat
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
    
