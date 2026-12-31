import Link from 'next/link'
import { ArrowLeft, FileCheck2, ShieldAlert } from 'lucide-react'

export const metadata = {
  title: 'Hak Cipta | Ellaria',
  description: 'Informasi pelaporan dugaan pelanggaran hak cipta di Ellaria.',
}

export default function CopyrightPage() {
  return (
    <main className="min-h-screen bg-[#241d27] px-3 pb-24 pt-5 text-white sm:px-5">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="inline-flex items-center gap-2 text-xs text-white/55 transition hover:text-white"><ArrowLeft size={15} /> Kembali ke Home</Link>
        <header className="liquid-glass mt-4 rounded-2xl border border-rose-100/15 p-5 sm:p-7">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-rose-100/15 bg-rose-100/[0.08] text-rose-100"><FileCheck2 size={21} /></div>
          <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.2em] text-rose-200/70">Kreator dan pemilik karya</p>
          <h1 className="mt-2 font-[var(--font-dm-serif)] text-2xl sm:text-3xl">Hak Cipta & Kepemilikan Karya</h1>
          <p className="mt-3 text-sm leading-7 text-white/60">Ellaria mendukung kreator independen dan menghargai hak pemilik karya. Jangan mengunggah, menerjemahkan, membagikan, atau menggunakan karya orang lain tanpa izin atau dasar penggunaan yang sah.</p>
        </header>
        <section className="mt-6 rounded-xl border border-white/10 bg-white/[0.035] p-4 sm:p-5">
          <h2 className="text-sm font-semibold">Cara melaporkan dugaan pelanggaran</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-4 text-xs leading-6 text-white/60">
            <li>Buka halaman detail karya yang diduga melanggar hak cipta.</li>
            <li>Pilih tombol “Laporkan Karya”, lalu pilih alasan “Pelanggaran hak cipta”.</li>
            <li>Berikan keterangan yang jelas, termasuk identitas pemilik hak, tautan karya asli, tautan konten yang dilaporkan, serta bukti kepemilikan atau izin jika tersedia.</li>
            <li>Kirim laporan satu kali dan tunggu peninjauan tim moderasi.</li>
          </ol>
          <Link href="/report" className="mt-4 inline-flex rounded-lg border border-rose-200/20 bg-rose-200/10 px-3 py-2 text-xs font-semibold text-rose-100 transition hover:bg-rose-200/15">Buka Pusat Pelaporan</Link>
        </section>
        <section className="mt-3 rounded-xl border border-amber-200/15 bg-amber-100/[0.04] p-4">
          <div className="flex items-center gap-2 text-amber-100"><ShieldAlert size={16} /><h2 className="text-sm font-semibold">Informasi penting</h2></div>
          <p className="mt-2 text-xs leading-6 text-white/55">Pengiriman laporan bukan keputusan otomatis bahwa pelanggaran telah terjadi. Tim moderasi akan meninjau informasi yang tersedia. Jangan mengirim klaim yang tidak benar atau bukti yang dimanipulasi. Jika kamu adalah kreator atau pemegang hak, simpan dokumen sumber, catatan lisensi, dan bukti izin agar dapat diberikan saat diminta dalam proses peninjauan.</p>
        </section>
        <p className="mt-5 text-xs leading-6 text-white/45">Halaman ini menjelaskan jalur pelaporan yang tersedia di aplikasi dan bukan nasihat hukum. Untuk pertanyaan umum, kunjungi <Link href="/contact" className="text-rose-200 underline underline-offset-4">Kontak Ellaria</Link>.</p>
      </div>
    </main>
  )
}
