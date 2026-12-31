import Link from 'next/link'
import { ArrowLeft, ExternalLink, MessageCircle } from 'lucide-react'

const TIKTOK_URL = 'https://www.tiktok.com/@itsravynnn'

export const metadata = {
  title: 'Kontak Ellaria',
  description: 'Kanal publik Ellaria untuk informasi dan pengumuman.',
}

export default function ContactPage() {
  return (
    <main className="min-h-screen bg-[#241d27] px-3 pb-24 pt-5 text-white sm:px-5">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="inline-flex items-center gap-2 text-xs text-white/55 transition hover:text-white"><ArrowLeft size={15} /> Kembali ke Home</Link>
        <section className="liquid-glass mt-4 rounded-2xl border border-rose-100/15 p-5 sm:p-7">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-rose-100/15 bg-rose-100/[0.08] text-rose-100"><MessageCircle size={21} /></div>
          <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.2em] text-rose-200/70">Kanal resmi publik</p>
          <h1 className="mt-2 font-[var(--font-dm-serif)] text-2xl sm:text-3xl">Kontak Ellaria</h1>
          <p className="mt-3 text-sm leading-7 text-white/60">Untuk mengikuti pengumuman, pembaruan, dan informasi kegiatan Ellaria, gunakan kanal publik berikut.</p>
          <a href={TIKTOK_URL} target="_blank" rel="noopener noreferrer" className="mt-5 flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3 transition hover:bg-white/[0.07]">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100/[0.08] text-rose-100"><MessageCircle size={18} /></span>
            <span className="min-w-0 flex-1"><span className="block text-xs font-semibold text-white">TikTok Ellaria</span><span className="mt-1 block text-xs text-white/50">@itsravynnn</span></span>
            <ExternalLink size={16} className="text-white/45" />
          </a>
          <p className="mt-4 text-xs leading-6 text-white/45">Pastikan akun yang kamu hubungi adalah kanal yang tercantum di halaman ini. Ellaria tidak meminta kata sandi atau kode verifikasi melalui pesan.</p>
        </section>
      </div>
    </main>
  )
}
