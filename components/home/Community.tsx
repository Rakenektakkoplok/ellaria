import Link from 'next/link'
import { BookOpen, MessageCircle, MessagesSquare } from 'lucide-react'

const shortcuts = [
  { href: '/discover/posts', title: 'Community Feed', icon: MessageCircle },
  { href: '/community/chat', title: 'Global Chat', icon: MessagesSquare },
  { href: '/community', title: 'Groups', icon: BookOpen },
]

export default function Community() {
  return (
    <section className="px-3 py-3 sm:px-4 sm:py-4" aria-label="Community">
      <div className="mx-auto max-w-7xl">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xs font-semibold text-white/75">Community</h2>
          <Link href="/community" className="text-[10px] font-medium text-sky-200/75 transition hover:text-slate-100">
            Buka halaman
          </Link>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {shortcuts.map(({ href, title, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="group flex min-h-[76px] flex-col items-center justify-center gap-2 rounded-xl border border-slate-100/10 bg-slate-100/[0.035] px-2 py-3 text-center transition hover:border-slate-100/20 hover:bg-slate-100/[0.07]"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-100/15 bg-slate-100/[0.07] text-slate-100 transition group-hover:bg-slate-100/[0.12]">
                <Icon size={17} strokeWidth={1.8} />
              </span>
              <span className="text-[10px] font-semibold text-white/75">{title}</span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}
