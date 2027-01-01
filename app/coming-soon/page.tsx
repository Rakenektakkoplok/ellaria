import type { Metadata } from 'next'
import { Clock3, Sparkles } from 'lucide-react'

export const metadata: Metadata = {
  title: 'Segera Hadir',
  description: 'Ellaria sedang menyiapkan pengalaman baru. Kami akan segera kembali.',
  robots: { index: false, follow: false },
}

export default function ComingSoonPage() {
  return (
    <main className="relative flex min-h-[calc(100svh-9rem)] items-center justify-center overflow-hidden bg-[#DFE6E9] px-5 py-14 text-[#263653]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_15%_10%,rgba(151,167,211,.48),transparent_45%),radial-gradient(ellipse_at_90%_90%,rgba(151,167,211,.34),transparent_42%)]" />
      <section className="relative w-full max-w-xl rounded-[2rem] border border-white/80 bg-white/65 p-7 text-center shadow-[0_24px_80px_rgba(54,72,112,.16)] backdrop-blur-2xl sm:p-12">
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#97A7D3]/40 bg-gradient-to-br from-white to-[#97A7D3]/35 shadow-inner">
          <Sparkles size={28} className="text-[#536B9B]" />
        </div>
        <p className="text-[10px] font-bold uppercase tracking-[.28em] text-[#536B9B]">ELLARIA · UNDER CONSTRUCTION</p>
        <h1 className="mt-3 font-serif text-3xl font-bold tracking-tight sm:text-4xl">Something beautiful is coming.</h1>
        <p className="mx-auto mt-4 max-w-md text-sm leading-7 text-[#58677F]">
          Kami sedang menyiapkan pengalaman Ellaria yang lebih baik untuk cerita, kreator, dan komunitas. Sampai jumpa kembali!
        </p>
        <div className="mx-auto mt-8 inline-flex items-center gap-2 rounded-full border border-[#97A7D3]/45 bg-[#97A7D3]/20 px-4 py-2 text-xs font-semibold text-[#465B8C]">
          <Clock3 size={14} /> Sedang dalam persiapan
        </div>
        <div className="mt-9 border-t border-[#97A7D3]/25 pt-5 text-[10px] tracking-wide text-[#71809A]">© {new Date().getFullYear()} Ellaria · A place for stories, creators, and community.</div>
      </section>
    </main>
  )
}
