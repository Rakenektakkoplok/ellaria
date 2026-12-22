import Link from 'next/link'
import {
  ArrowRight,
  BadgeCheck,
  Coins,
  Frame,
  Gift,
  Package,
  Sparkles,
} from 'lucide-react'

const destinations = [
  {
    title: 'Coin Center',
    description: 'Isi saldo Ellaria Coin untuk membuka chapter premium dan fitur berbayar.',
    href: '/coins',
    action: 'Buka Coin Center',
    icon: Coins,
    featured: true,
  },
  {
    title: 'VIP',
    description: 'Lihat paket VIP dan keuntungan yang tersedia di Ellaria.',
    href: '/vip',
    action: 'Lihat VIP',
    icon: BadgeCheck,
    featured: false,
  },
  {
    title: 'Inventory',
    description: 'Kelola avatar frame, title, dan item yang sudah kamu kumpulkan.',
    href: '/inventory',
    action: 'Buka Inventory',
    icon: Package,
    featured: false,
  },
]

export default function ShopPage() {
  return (
    <main className="min-h-screen bg-[#192838] px-4 pb-28 pt-24 text-white sm:px-6">
      <div className="mx-auto max-w-6xl">
        <section className="relative overflow-hidden rounded-3xl border border-[#A8C9EE]/15 bg-gradient-to-br from-[#29445F] via-[#22364B] to-[#1B2B3D] p-6 shadow-xl shadow-black/10 sm:p-9">
          <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-[#A8C9EE]/10 blur-3xl" />
          <div className="relative max-w-2xl">
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#D6E8FA]/70">Ellaria ecosystem</p>
            <h1 className="mt-3 text-3xl font-bold sm:text-4xl">Ellaria Shop</h1>
            <p className="mt-3 text-sm leading-6 text-white/65">
              Satu tempat untuk mengelola Coin, VIP, dan koleksi kosmetik akunmu.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link href="/coins" className="inline-flex items-center gap-2 rounded-xl bg-[#A8C9EE] px-4 py-3 text-xs font-bold text-[#192838] transition hover:bg-[#C7DDF3]">
                <Coins size={15} /> Buka Coin Center
              </Link>
              <Link href="/inventory" className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-3 text-xs font-semibold text-white/85 transition hover:bg-white/[0.1]">
                <Package size={15} /> Inventory
              </Link>
            </div>
          </div>
        </section>

        <section className="mt-6 grid gap-4 md:grid-cols-3">
          {destinations.map(item => {
            const Icon = item.icon
            return (
              <article key={item.href} className={`liquid-glass rounded-2xl border p-5 shadow-lg shadow-black/10 sm:p-6 ${item.featured ? 'border-[#A8C9EE]/25 bg-[#A8C9EE]/[0.07]' : 'border-white/10 bg-[#22364B]/75'}`}>
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#A8C9EE]/20 bg-[#A8C9EE]/[0.09] text-[#D6E8FA]">
                  <Icon size={21} />
                </div>
                <h2 className="mt-4 text-lg font-semibold">{item.title}</h2>
                <p className="mt-2 min-h-12 text-xs leading-5 text-white/50">{item.description}</p>
                <Link href={item.href} className="mt-5 inline-flex items-center gap-2 rounded-xl border border-[#A8C9EE]/20 bg-[#A8C9EE]/[0.08] px-4 py-2.5 text-xs font-semibold text-[#D6E8FA] transition hover:bg-[#A8C9EE]/[0.15]">
                  {item.action} <ArrowRight size={14} />
                </Link>
              </article>
            )
          })}
        </section>

        <section className="mt-6 rounded-2xl border border-[#A8C9EE]/12 bg-[#22364B]/60 p-5">
          <div className="flex items-center gap-2 text-[#D6E8FA]">
            <Sparkles size={17} />
            <h2 className="text-sm font-semibold">Koleksi kosmetik</h2>
          </div>
          <p className="mt-2 text-xs leading-5 text-white/50">
            Avatar frame dan title yang sudah diperoleh dapat dipakai dari Inventory. Katalog pembelian kosmetik akan disambungkan setelah aturan harga dan pembelian item disiapkan.
          </p>
        </section>
      </div>
    </main>
  )
}
