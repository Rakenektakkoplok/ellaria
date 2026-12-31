import Link from 'next/link'
import { BookOpen, Gift, MessageCircle, MessagesSquare, Users, CircleHelp } from 'lucide-react'

const shortcuts = [
  { href: '/discover/posts', title: 'Community Feed', description: 'Cerita dari pengguna', icon: MessageCircle },
  { href: null, title: 'Threads', description: 'Segera hadir di Ellaria', icon: Users, disabled: true },
  { href: '/community/chat', title: 'Global Chat', description: 'Ngobrol bersama', icon: MessagesSquare },
  { href: '/daily-reward', title: 'Rewards', description: 'Klaim hadiah harian', icon: Gift },
  { href: '/chat', title: 'Chat & Grup', description: 'Pesan pribadi dan grup', icon: MessagesSquare },
  { href: '/panduan', title: 'Panduan Ellaria', description: 'Pelajari fitur Ellaria', icon: CircleHelp },
]

export default function Community() {
  return (
    <section className="px-3 py-4 sm:px-4 sm:py-5" aria-label="Jelajahi Ellaria">
      <div className="mx-auto max-w-7xl">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <p className="mb-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-[#53668e]">Ruang untuk semua</p>
            <h2 className="text-base font-bold text-[#263653] sm:text-lg">Lainnya di Ellaria</h2>
            <p className="mt-1 text-[10px] text-[#526078] sm:text-[11px]">Jelajahi komunitas dan fitur favoritmu.</p>
          </div>
          <Link href="/panduan" className="shrink-0 text-[10px] font-semibold text-[#53668e] hover:text-[#263653]">Panduan</Link>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {shortcuts.map(({ href, title, description, icon: Icon, disabled }) => {
            const card = (
              <>
                <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl border border-[#97a7d3]/45 bg-[#97a7d3]/25 text-[#34496f]">
                  <Icon size={17} strokeWidth={1.8} />
                </span>
                <span className="text-[10px] font-bold text-[#263653] sm:text-[11px]">{title}</span>
                <span className="mt-1 line-clamp-2 text-[8px] leading-relaxed text-[#64718a] sm:text-[9px]">{description}</span>
              </>
            )
            const className = "group flex min-h-[104px] flex-col items-center justify-center rounded-2xl border border-[#8799c2]/30 bg-[#dfe6e9]/[0.88] px-2 py-3 text-center shadow-[0_5px_16px_rgba(31,48,76,0.06)] transition hover:-translate-y-0.5 hover:border-[#7186b7]/50 hover:bg-white"
            return disabled || !href ? (
              <div key={title} aria-disabled="true" className={className + " cursor-not-allowed opacity-65"}>
                {card}
              </div>
            ) : (
              <Link key={href} href={href} className={className}>
                {card}
              </Link>
            )
          })}
        </div>
      </div>
    </section>
  )
}
