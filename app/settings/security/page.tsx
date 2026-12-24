'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import {
  ArrowLeft,
  ShieldCheck,
  Ban,
  Eye,
  Archive,
  Flag,
  LockKeyhole,
  ChevronRight,
} from 'lucide-react'

const securityLinks = [
  {
    title: 'Pengguna yang diblokir',
    description: 'Tinjau atau batalkan pemblokiran akun.',
    href: '/settings/blocked',
    icon: Ban,
  },
  {
    title: 'Privasi Story',
    description: 'Atur siapa yang dapat melihat Story aktifmu.',
    href: '/settings/story-privacy',
    icon: Eye,
  },
  {
    title: 'Arsip Story',
    description: 'Kelola Story yang tersimpan di arsip akun.',
    href: '/settings/story-archive',
    icon: Archive,
  },
]

export default function AccountSecurityPage() {
  const router = useRouter()
  const { status } = useSession()

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/login')
  }, [status, router])

  if (status !== 'authenticated') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#192838] text-sm text-white/55">
        Memuat keamanan akun...
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#192838] px-4 pb-28 pt-6 text-white sm:px-6">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/settings"
          className="mb-6 inline-flex items-center gap-2 text-xs text-[#A8C9EE]/75 transition hover:text-[#C3DCF7]"
        >
          <ArrowLeft size={15} />
          Kembali ke Pengaturan
        </Link>

        <header className="mb-6">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#A8C9EE]/20 bg-[#A8C9EE]/[0.08] text-[#C3DCF7]">
            <ShieldCheck size={23} />
          </div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#A8C9EE]/70">
            Account protection
          </p>
          <h1 className="mt-1 text-2xl font-bold">Keamanan Akun</h1>
          <p className="mt-2 text-sm leading-6 text-white/50">
            Kelola privasi dan perlindungan interaksi akun Ellaria.
          </p>
        </header>

        <section className="liquid-glass overflow-hidden rounded-2xl border border-white/[0.08]">
          {securityLinks.map((item, index) => {
            const Icon = item.icon
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 p-4 transition hover:bg-[#A8C9EE]/[0.06] sm:p-5 ${
                  index !== securityLinks.length - 1
                    ? 'border-b border-white/[0.08]'
                    : ''
                }`}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#A8C9EE]/15 bg-[#A8C9EE]/[0.07] text-[#C3DCF7]">
                  <Icon size={19} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-white/90">
                    {item.title}
                  </span>
                  <span className="mt-1 block text-xs leading-5 text-white/45">
                    {item.description}
                  </span>
                </span>
                <ChevronRight size={18} className="shrink-0 text-white/30" />
              </Link>
            )
          })}
        </section>

        <section className="mt-5 rounded-2xl border border-[#A8C9EE]/15 bg-[#A8C9EE]/[0.045] p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-[#A8C9EE]" />
            <div>
              <h2 className="text-sm font-semibold text-white/90">
                Jaga akses akunmu
              </h2>
              <ul className="mt-2 space-y-2 text-xs leading-5 text-white/55">
                <li>Jangan bagikan kata sandi, kode verifikasi, atau tautan pemulihan kepada siapa pun.</li>
                <li>Gunakan kanal resmi Ellaria saat meminta bantuan terkait akun.</li>
                <li>Periksa identitas Founder, Admin, atau Moderator sebelum mengikuti instruksi yang mengatasnamakan tim.</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="mt-4 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4">
          <div className="flex items-start gap-3">
            <Flag className="mt-0.5 h-5 w-5 shrink-0 text-[#A8C9EE]" />
            <div>
              <h2 className="text-sm font-semibold text-white/90">
                Laporkan penyalahgunaan
              </h2>
              <p className="mt-1 text-xs leading-5 text-white/50">
                Gunakan tombol Laporkan pada postingan, komentar, karya, atau Story yang melanggar aturan. Laporan akan masuk ke antrean moderasi untuk ditinjau.
              </p>
              <Link
                href="/panduan"
                className="mt-3 inline-flex text-xs font-semibold text-[#C3DCF7] hover:text-white"
              >
                Buka Panduan Ellaria
              </Link>
            </div>
          </div>
        </section>
      </div>
    </main>
  )
}
