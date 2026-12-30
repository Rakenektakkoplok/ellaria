import Link from 'next/link'
import { ArrowRight, BookOpen, Languages, MessageCircle, Users } from 'lucide-react'

export const metadata = {
  title: 'Tentang Ellaria',
  description: 'Kenali Ellaria, ruang membaca cerita dan membangun komunitas.',
}

const areas = [
  {
    icon: BookOpen,
    title: 'Baca dan temukan cerita',
    description: 'Jelajahi manga, manhwa, manhua, novel, dan seri pilihan. Simpan bacaan dan lanjutkan dari riwayatmu.',
    href: '/discover',
    action: 'Jelajahi cerita',
  },
  {
    icon: Users,
    title: 'Bangun komunitas',
    description: 'Bagikan postingan, buat Story 24 jam, ikuti kreator, dan temukan pembaca lain.',
    href: '/discover/posts',
    action: 'Buka Discover',
  },
  {
    icon: Languages,
    title: 'Berkarya bersama',
    description: 'Creator dapat mengelola seri dan chapter. Translator dapat menerima serta mengerjakan tugas terjemahan setelah mendapat akses.',
    href: '/team/apply',
    action: 'Ajukan akses tim',
  },
  {
    icon: MessageCircle,
    title: 'Butuh bantuan?',
    description: 'Pelajari cara menggunakan fitur Ellaria melalui panduan dan bantuan yang tersedia.',
    href: '/panduan',
    action: 'Buka panduan',
  },
]

export default function AboutPage() {
  return (
    <main className="min-h-screen bg-[#241d27] px-3 pb-24 pt-5 text-white md:pb-10">
      <div className="mx-auto max-w-4xl">
        <header className="liquid-glass relative overflow-hidden rounded-2xl border border-rose-100/15 p-4 sm:p-6">
          <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-rose-300/10 blur-3xl" />
          <p className="relative text-[10px] font-semibold uppercase tracking-[0.2em] text-rose-200/70">
            エラリア · ELLARIA
          </p>
          <h1 className="relative mt-2 font-[var(--font-dm-serif)] text-2xl text-white sm:text-3xl">
            Cerita menyatukan kita.
          </h1>
          <p className="relative mt-3 max-w-2xl text-sm leading-7 text-white/60">
            Ellaria adalah ruang untuk membaca cerita, menemukan karya baru,
            berbagi hal yang kamu sukai, dan tumbuh bersama komunitas pembaca,
            Creator, serta Translator.
          </p>
        </header>

        <section className="mt-7">
          <h2 className="text-lg font-semibold">Jelajahi Ellaria</h2>
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {areas.map((area) => {
              const Icon = area.icon
              return (
                <article key={area.title} className="liquid-glass rounded-xl border border-rose-100/10 p-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-100/15 bg-rose-100/[0.08] text-rose-100">
                    <Icon size={19} />
                  </span>
                  <h3 className="mt-3 text-sm font-semibold">{area.title}</h3>
                  <p className="mt-1.5 text-xs leading-6 text-white/50">{area.description}</p>
                  <Link href={area.href} className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-rose-200 transition hover:text-white">
                    {area.action} <ArrowRight size={14} />
                  </Link>
                </article>
              )
            })}
          </div>
        </section>
      </div>
    </main>
  )
}
