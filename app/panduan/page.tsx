import Link from 'next/link'
import { ArrowLeft, BookOpen, Bookmark, Coins, Compass, MessageCircle, ShieldCheck, Sparkles, Users } from 'lucide-react'

const sections = [
  {
    id: 'reading',
    icon: BookOpen,
    title: 'Membaca komik dan novel',
    description: 'Temukan seri melalui Beranda, Discover, Trending, Genre, atau Search. Buka halaman seri untuk melihat sinopsis dan daftar chapter, lalu lanjutkan membaca. Riwayat membaca membantu kamu kembali ke chapter terakhir.',
    links: [{ label: 'Jelajahi Discover', href: '/discover' }, { label: 'Riwayat membaca', href: '/history' }, { label: 'Bookmark', href: '/bookmark' }],
  },
  {
    id: 'community',
    icon: Users,
    title: 'Komunitas Ellaria',
    description: 'Bagikan postingan, rekomendasi, dan sharing. Story memiliki pengaturan privasi dan arsip. Gunakan Chat untuk percakapan pribadi maupun grup. Tetap jaga informasi pribadi saat berinteraksi.',
    links: [{ label: 'Discover', href: '/discover' }, { label: 'Chat', href: '/chat' }],
  },
  {
    id: 'creator',
    icon: Sparkles,
    title: 'Creator dan Translator',
    description: 'Pengguna dapat mengajukan role melalui formulir tim. Creator yang disetujui dapat mengelola seri dan chapter. Translator dapat mengerjakan penugasan terjemahan sesuai akses yang diberikan.',
    links: [{ label: 'Ajukan role', href: '/team/apply' }, { label: 'Area Creator', href: '/create' }, { label: 'Area Translator', href: '/translator' }],
  },
  {
    id: 'coins',
    icon: Coins,
    title: 'Ellaria Coin dan reward',
    description: 'Coin digunakan untuk membuka chapter premium dan membeli kosmetik yang tersedia. Periksa paket top up, riwayat transaksi, Daily Reward, Missions, dan Redeem Code sebelum melakukan pembayaran.',
    links: [{ label: 'Coin Center', href: '/coins' }, { label: 'Daily Reward', href: '/daily-reward' }, { label: 'Missions', href: '/missions' }, { label: 'Redeem Code', href: '/redeem' }, { label: 'Shop', href: '/shop' }],
  },
  {
    id: 'account',
    icon: ShieldCheck,
    title: 'Akun, privasi, dan keamanan',
    description: 'Kelola profil, notifikasi, Story privacy, dan daftar akun yang diblokir melalui Settings. Gunakan fitur laporan jika menemukan konten atau perilaku yang melanggar aturan. Jangan membagikan kata sandi atau kode pembayaran.',
    links: [{ label: 'Pengaturan', href: '/settings' }, { label: 'Privasi Story', href: '/settings/story-privacy' }, { label: 'Arsip Story', href: '/settings/story-archive' }],
  },
]

export default function GuidePage() {
  return (
    <main className="min-h-screen bg-[#241d27] px-3 pb-24 pt-4 text-white sm:px-5">
      <div className="mx-auto max-w-5xl">
        <Link href="/" className="inline-flex items-center gap-2 text-sm text-rose-100/60 transition hover:text-white"><ArrowLeft size={16}/> Kembali ke Beranda</Link>
        <header className="mt-4 overflow-hidden rounded-2xl border border-rose-100/10 bg-gradient-to-br from-[#4b3947]/90 via-[#382c39]/90 to-[#241d27] p-4 shadow-md sm:p-5">
          <p className="text-[10px] font-semibold uppercase tracking-[.24em] text-rose-100/60">ELLARIA エラリア</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Panduan & Bantuan</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-white/60">Panduan singkat untuk membaca, berkarya, berkomunitas, dan menggunakan fitur Ellaria dengan aman.</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href="/discover" className="rounded-xl border border-rose-100/20 bg-rose-100/10 px-4 py-2.5 text-xs font-semibold text-rose-50">Mulai menjelajah</Link>
            <Link href="/settings" className="rounded-xl border border-white/10 bg-white/[.04] px-4 py-2.5 text-xs font-semibold text-white/75">Pengaturan akun</Link>
          </div>
        </header>

        <section className="mt-5 grid gap-2.5 md:grid-cols-2">
          {sections.map((section) => {
            const Icon = section.icon
            return <article id={section.id} key={section.id} className="rounded-xl border border-rose-100/10 bg-[#382c39]/70 p-3 shadow-sm shadow-black/10 sm:p-4">
              <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-100/15 bg-rose-100/[.07] text-rose-100"><Icon size={19}/></span><h2 className="text-base font-semibold">{section.title}</h2></div>
              <p className="mt-4 text-sm leading-6 text-white/55">{section.description}</p>
              <div className="mt-5 flex flex-wrap gap-2">{section.links.map((link) => <Link key={link.href} href={link.href} className="rounded-lg border border-white/10 bg-white/[.035] px-3 py-2 text-[11px] font-medium text-rose-100/80 transition hover:bg-rose-100/10 hover:text-rose-50">{link.label}</Link>)}</div>
            </article>
          })}
        </section>

        <section className="mt-7 rounded-2xl border border-rose-100/10 bg-[#382c39]/60 p-5 sm:p-7">
          <div className="flex items-center gap-3"><Compass size={19} className="text-rose-100"/><h2 className="text-lg font-semibold">Tentang Ellaria</h2></div>
          <p className="mt-3 text-sm leading-6 text-white/55">Ellaria adalah ruang untuk menikmati cerita, menemukan karya baru, dan membangun komunitas pembaca serta kreator. Fitur dapat berkembang seiring pembaruan platform. Informasi kebijakan dan privasi tersedia di halaman berikut.</p>
          <div className="mt-4 flex flex-wrap gap-4 text-xs"><Link href="/terms" className="text-rose-100/80 hover:text-white">Ketentuan penggunaan</Link><Link href="/privacy" className="text-rose-100/80 hover:text-white">Kebijakan privasi</Link></div>
        </section>

        <section className="mt-4 rounded-2xl border border-white/10 bg-white/[.025] p-5 sm:p-6">
          <div className="flex items-center gap-3"><MessageCircle size={18} className="text-rose-100"/><h2 className="text-base font-semibold">Butuh bantuan?</h2></div>
          <p className="mt-2 text-sm leading-6 text-white/50">Untuk kendala akun atau laporan konten, gunakan menu pengaturan dan fitur laporan yang tersedia di Ellaria. Jangan kirim kata sandi, kode OTP, atau informasi pembayaran yang bersifat rahasia.</p>
          <Link href="/discover" className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-rose-100 hover:text-white">Kunjungi komunitas <Bookmark size={14}/></Link>
        </section>
      </div>
    </main>
  )
}
