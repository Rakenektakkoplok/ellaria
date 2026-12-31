import Link from 'next/link'
import { ArrowLeft, Flag, ShieldCheck, MessageSquare, BookOpen, UserRound } from 'lucide-react'

export const metadata = {
  title: 'Pusat Pelaporan | Ellaria',
  description: 'Panduan melaporkan akun, karya, postingan, Story, dan komentar di Ellaria.',
}

const items = [
  { icon: BookOpen, title: 'Karya / series', detail: 'Buka halaman detail karya, lalu pilih tombol “Laporkan Karya”. Gunakan alasan yang paling sesuai, termasuk plagiarisme atau pelanggaran hak cipta.' },
  { icon: UserRound, title: 'Akun pengguna', detail: 'Buka profil akun yang ingin dilaporkan, lalu pilih “Laporkan Akun”. Pilihan laporan mencakup penyamaran, penipuan, pelecehan, dan spam.' },
  { icon: MessageSquare, title: 'Postingan, Story, dan komentar', detail: 'Gunakan menu atau tombol laporan yang tersedia pada konten terkait. Jangan mengirim laporan berulang untuk konten yang sama saat laporan sebelumnya masih ditinjau.' },
]

export default function ReportPage() {
  return (
    <main className="min-h-screen bg-[#241d27] px-3 pb-24 pt-5 text-white sm:px-5">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="inline-flex items-center gap-2 text-xs text-white/55 transition hover:text-white"><ArrowLeft size={15} /> Kembali ke Home</Link>
        <header className="liquid-glass mt-4 rounded-2xl border border-rose-100/15 p-5 sm:p-7">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-rose-100/15 bg-rose-100/[0.08] text-rose-100"><ShieldCheck size={21} /></div>
          <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.2em] text-rose-200/70">Keamanan komunitas</p>
          <h1 className="mt-2 font-[var(--font-dm-serif)] text-2xl sm:text-3xl">Pusat Pelaporan</h1>
          <p className="mt-3 text-sm leading-7 text-white/60">Laporkan konten atau perilaku yang melanggar aturan, merugikan pengguna, meniru identitas resmi, atau diduga melanggar hak cipta. Laporan dikirim melalui fitur pada konten atau profil terkait agar tim moderasi menerima objek yang tepat.</p>
        </header>
        <section className="mt-6 space-y-3">
          {items.map(({ icon: Icon, title, detail }) => (
            <article key={title} className="liquid-glass flex gap-3 rounded-xl border border-white/10 p-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-rose-100/15 bg-rose-100/[0.07] text-rose-100"><Icon size={17} /></span>
              <div><h2 className="text-sm font-semibold">{title}</h2><p className="mt-1.5 text-xs leading-6 text-white/55">{detail}</p></div>
            </article>
          ))}
        </section>
        <section className="mt-5 rounded-xl border border-amber-200/15 bg-amber-100/[0.04] p-4">
          <h2 className="text-sm font-semibold text-amber-100">Sebelum mengirim laporan</h2>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-6 text-white/55">
            <li>Pilih alasan yang benar dan tuliskan keterangan yang faktual.</li>
            <li>Sertakan tautan, nama akun, atau bukti yang relevan jika tersedia.</li>
            <li>Jangan mengirim laporan palsu, mengancam, atau menggunakan fitur laporan untuk mengganggu pengguna lain.</li>
            <li>Status laporan dapat dipantau oleh tim moderasi; pengiriman laporan tidak otomatis berarti konten akan dihapus.</li>
          </ul>
        </section>
        <p className="mt-5 text-xs text-white/45">Untuk informasi terkait hak cipta, baca <Link href="/copyright" className="text-rose-200 underline underline-offset-4">Panduan Hak Cipta</Link>. Untuk bantuan umum, kunjungi <Link href="/panduan" className="text-rose-200 underline underline-offset-4">Panduan Ellaria</Link>.</p>
      </div>
    </main>
  )
}
