
'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import {
  ArrowLeft,
  Settings,
  User,
  Bell,
  Archive,
  ChevronRight,
  ShieldCheck,
  Loader2,
} from 'lucide-react'

const SETTINGS_ITEMS = [
  {
    title: 'Keamanan Akun',
    description: 'Lihat langkah perlindungan akun dan kelola privasi.',
    href: '/settings/security',
    icon: ShieldCheck,
  },
  {
    title: 'Pengaturan Profil',
    description: 'Ubah informasi profil, foto, dan bio akunmu.',
    href: '/settings/profile',
    icon: User,
  },
  {
    title: 'Notifikasi',
    description: 'Atur kategori pemberitahuan dan mode Jangan Ganggu.',
    href: '/settings/notifications',
    icon: Bell,
  },
  {
    title: 'Arsip Story',
    description: 'Lihat, terbitkan ulang, atau hapus Story yang tersimpan.',
    href: '/settings/story-archive',
    icon: Archive,
  },
  {
    title: 'Privasi Story',
    description: 'Atur siapa yang dapat melihat Story aktifmu.',
    href: '/settings/story-privacy',
    icon: ShieldCheck,
  },
]

export default function SettingsPage() {
  const router = useRouter()
  const { status } = useSession()

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login')
    }
  }, [status, router])

  if (status === 'loading' || status === 'unauthenticated') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#241d27] text-white">
        <div className="flex items-center gap-3 text-sm text-white/50">
          <Loader2 className="h-5 w-5 animate-spin text-[#D9C8D8]" />
          Memuat pengaturan...
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#241d27] px-3 pb-24 pt-4 text-white">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/profile"
          className="liquid-glass mb-5 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm text-white/75 transition hover:border-[#D9C8D8]/40 hover:text-[#F0E8F0]"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Profil
        </Link>

        <header className="mb-5">
          <div className="liquid-glass mb-4 flex h-10 w-10 items-center justify-center rounded-2xl text-[#E8DDE8]">
            <Settings className="h-6 w-6" />
          </div>

          <h1 className="font-[Cambria,Georgia,serif] text-2xl font-bold tracking-tight">
            Pengaturan
          </h1>

          <p className="mt-2 text-sm leading-6 text-white/55">
            Kelola preferensi dan pengaturan akun Ellaria kamu
            dari satu tempat.
          </p>
        </header>

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#D0B9CC]/65">
              Akun dan Preferensi
            </h2>
            <span className="text-xs text-white/40">
              {SETTINGS_ITEMS.length} menu
            </span>
          </div>

          <div className="liquid-glass overflow-hidden rounded-2xl">
            {SETTINGS_ITEMS.map((item, index) => {
              const Icon = item.icon

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`group flex items-center gap-4 p-3 transition hover:bg-[#D9C8D8]/[0.07] sm:p-4 ${
                    index !== SETTINGS_ITEMS.length - 1
                      ? 'border-b border-white/[0.09]'
                      : ''
                  }`}
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#D9C8D8]/20 bg-[#D9C8D8]/[0.09] text-[#E8DDE8] transition group-hover:border-[#D9C8D8]/40 group-hover:bg-[#D9C8D8]/[0.16]">
                    <Icon className="h-5 w-5" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-semibold text-white/90">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-xs leading-5 text-white/50">
                      {item.description}
                    </p>
                  </div>

                  <ChevronRight className="h-5 w-5 shrink-0 text-[#D0B9CC]/50 transition group-hover:translate-x-0.5 group-hover:text-[#E8DDE8]" />
                </Link>
              )
            })}
          </div>
        </section>

        <div className="liquid-glass mt-6 rounded-2xl p-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#E8DDE8]" />
            <div>
              <h3 className="text-sm font-medium text-white/85">
                Pengaturan akun
              </h3>
              <p className="mt-1 text-xs leading-5 text-white/50">
                Beberapa preferensi disimpan pada akunmu dan
                dapat digunakan kembali saat kamu masuk dari
                perangkat lain.
              </p>
            </div>
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-white/35">
          Ellaria Settings
        </p>
      </div>
    </main>
  )
}
    
