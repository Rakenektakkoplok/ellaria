'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { signOut, useSession } from 'next-auth/react'
import { useState } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  ShieldCheck,
  Ban,
  Eye,
  Archive,
  Flag,
  KeyRound,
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
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)
  const [passwordMessage, setPasswordMessage] = useState('')
  const [passwordError, setPasswordError] = useState(false)
  const router = useRouter()
  const { status } = useSession()

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/login')
  }, [status, router])

  if (status !== 'authenticated') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#211923] text-sm text-white/55">
        Memuat keamanan akun...
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#211923] px-3 pb-24 pt-4 text-white sm:px-5">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/settings"
          className="mb-4 inline-flex items-center gap-2 text-xs text-[#e7a9c6]/75 transition hover:text-[#f3dce8]"
        >
          <ArrowLeft size={15} />
          Kembali ke Pengaturan
        </Link>

        <header className="mb-4">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-2xl border border-[#e7a9c6]/20 bg-[#e7a9c6]/[0.08] text-[#f3dce8]">
            <ShieldCheck size={23} />
          </div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#e7a9c6]/70">
            Account protection
          </p>
          <h1 className="mt-1 font-[Cambria,Georgia,serif] text-xl font-bold">Keamanan Akun</h1>
          <p className="mt-2 text-sm leading-6 text-white/50">
            Kelola privasi dan perlindungan interaksi akun Ellaria.
          </p>
        </header>

        <section className="mb-4 rounded-xl border border-white/[0.08] bg-white/[0.035] p-3 sm:p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#e7a9c6]/15 bg-[#e7a9c6]/[0.07] text-[#f3dce8]"><KeyRound size={19}/></span>
            <div><h2 className="text-sm font-semibold">Ganti password</h2><p className="mt-1 text-xs text-white/45">Semua sesi login akan diminta masuk kembali setelah password diganti.</p></div>
          </div>
          <form className="mt-4 space-y-3" onSubmit={async (event) => {
            event.preventDefault()
            setSavingPassword(true); setPasswordMessage(''); setPasswordError(false)
            try {
              const response = await fetch('/api/auth/change-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ currentPassword, newPassword, confirmPassword }) })
              const data = await response.json()
              if (!response.ok || !data.success) throw new Error(data.message || 'Gagal mengganti password.')
              setPasswordMessage(data.message || 'Password berhasil diganti.')
              setCurrentPassword(''); setNewPassword(''); setConfirmPassword('')
              await signOut({ callbackUrl: '/login?passwordChanged=1' })
            } catch (error) {
              setPasswordError(true); setPasswordMessage(error instanceof Error ? error.message : 'Terjadi kesalahan.')
            } finally { setSavingPassword(false) }
          }}>
            <input type="password" autoComplete="current-password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)} placeholder="Password saat ini" required className="w-full rounded-xl border border-white/10 bg-black/15 px-3 py-3 text-sm outline-none focus:border-[#e7a9c6]/40"/>
            <input type="password" autoComplete="new-password" minLength={8} maxLength={72} value={newPassword} onChange={e=>setNewPassword(e.target.value)} placeholder="Password baru (8–72 karakter)" required aria-describedby="password-requirements" className="w-full rounded-xl border border-white/10 bg-black/15 px-3 py-3 text-sm outline-none focus:border-[#e7a9c6]/40"/>
            <p id="password-requirements" className="text-[11px] leading-5 text-white/40">Gunakan minimal 8 karakter, huruf besar, huruf kecil, dan angka.</p>
            <input type="password" autoComplete="new-password" minLength={8} maxLength={72} value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} placeholder="Ulangi password baru" required className="w-full rounded-xl border border-white/10 bg-black/15 px-3 py-3 text-sm outline-none focus:border-[#e7a9c6]/40"/>
            {passwordMessage && <p role="status" className={passwordError ? "text-xs text-rose-300" : "text-xs text-emerald-200"}>{passwordMessage}</p>}
            <button type="submit" disabled={savingPassword || !currentPassword || !newPassword || !confirmPassword} className="w-full rounded-xl border border-[#e7a9c6]/25 bg-[#e7a9c6]/10 px-4 py-3 text-sm font-semibold text-[#f3e4ee] disabled:cursor-not-allowed disabled:opacity-40">{savingPassword ? 'Menyimpan...' : 'Ganti password dan keluar dari semua sesi'}</button>
          </form>
        </section>

        <section className="liquid-glass overflow-hidden rounded-2xl border border-white/[0.08]">
          {securityLinks.map((item, index) => {
            const Icon = item.icon
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 p-4 transition hover:bg-[#e7a9c6]/[0.06] sm:p-5 ${
                  index !== securityLinks.length - 1
                    ? 'border-b border-white/[0.08]'
                    : ''
                }`}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#e7a9c6]/15 bg-[#e7a9c6]/[0.07] text-[#f3dce8]">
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

        <section className="mt-5 rounded-2xl border border-[#e7a9c6]/15 bg-[#e7a9c6]/[0.045] p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#e7a9c6]" />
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
            <Flag className="mt-0.5 h-5 w-5 shrink-0 text-[#e7a9c6]" />
            <div>
              <h2 className="text-sm font-semibold text-white/90">
                Laporkan penyalahgunaan
              </h2>
              <p className="mt-1 text-xs leading-5 text-white/50">
                Gunakan tombol Laporkan pada postingan, komentar, karya, atau Story yang melanggar aturan. Laporan akan masuk ke antrean moderasi untuk ditinjau.
              </p>
              <Link
                href="/panduan"
                className="mt-3 inline-flex text-xs font-semibold text-[#f3dce8] hover:text-white"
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
