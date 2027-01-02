'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { ArrowLeft, Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react'

export default function ProfileViewPrivacySettingsPage() {
  const router = useRouter()
  const { data: session, status } = useSession()
  const [enabled, setEnabled] = useState(true)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const username = session?.user?.username

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login')
      return
    }
    if (status !== 'authenticated' || !username) return
    let active = true
    fetch(`/api/profile/views/${encodeURIComponent(username)}`, { cache: 'no-store' })
      .then(async response => {
        const data = await response.json()
        if (!response.ok || !data.success) throw new Error(data.message || 'Gagal memuat pengaturan.')
        if (active) setEnabled(data.enabled !== false)
      })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : 'Gagal memuat pengaturan.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [status, username, router])

  async function toggle() {
    if (!username || saving) return
    const next = !enabled
    setSaving(true)
    setError('')
    try {
      const response = await fetch(`/api/profile/views/${encodeURIComponent(username)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: next }),
      })
      const data = await response.json()
      if (!response.ok || !data.success) throw new Error(data.message || 'Gagal menyimpan pengaturan.')
      setEnabled(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.')
    } finally {
      setSaving(false)
    }
  }

  if (status === 'loading' || loading) {
    return <main className="flex min-h-screen items-center justify-center bg-[#172536] text-white"><div className="flex items-center gap-3 text-sm text-white/55"><Loader2 className="h-5 w-5 animate-spin" />Memuat pengaturan...</div></main>
  }

  return (
    <main className="min-h-screen bg-[#172536] px-3 pb-24 pt-4 text-white">
      <div className="mx-auto max-w-2xl">
        <Link href="/settings" className="liquid-glass mb-5 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm text-white/75 transition hover:border-[#B8CDE2]/40 hover:text-[#DCE7F2]"><ArrowLeft className="h-4 w-4" />Kembali ke Pengaturan</Link>
        <section className="liquid-glass overflow-hidden rounded-2xl">
          <header className="flex items-center gap-3 border-b border-white/[0.09] p-4 sm:p-5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#B8CDE2]/20 bg-[#B8CDE2]/[0.09] text-[#DCE7F2]"><Eye className="h-5 w-5" /></span>
            <div><h1 className="text-base font-semibold">Riwayat Kunjungan Profil</h1><p className="mt-1 text-xs text-white/50">Atur riwayat kunjungan yang tampil di profilmu dan kunjunganmu ke profil orang lain.</p></div>
          </header>
          <div className="space-y-4 p-4 sm:p-5">
            {error && <p role="alert" className="rounded-xl border border-red-300/20 bg-red-400/10 p-3 text-xs text-red-200">{error}</p>}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-white/[0.09] bg-white/[0.04] p-4">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#B8CDE2]/[0.09] text-[#DCE7F2]">{enabled ? <Eye className="h-5 w-5" /> : <EyeOff className="h-5 w-5" />}</span>
                <div><h2 className="text-sm font-semibold">{enabled ? 'Riwayat kunjungan aktif' : 'Riwayat kunjungan nonaktif'}</h2><p className="mt-1 text-xs text-white/50">{enabled ? 'Kunjungan profil dapat dicatat sesuai pengaturan masing-masing akun.' : 'Kamu tidak dapat melihat pengunjung profil dan kunjunganmu ke profil orang lain tidak dicatat.'}</p></div>
              </div>
              <button type="button" role="switch" aria-checked={enabled} aria-label="Riwayat kunjungan profil" disabled={saving} onClick={() => void toggle()} className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition disabled:opacity-50 ${enabled ? 'border-[#B8CDE2]/50 bg-[#B8CDE2]/50' : 'border-white/20 bg-white/10'}`}>
                <span className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${enabled ? 'translate-x-[22px]' : 'translate-x-[3px]'}`} />
              </button>
            </div>
            <div className="flex items-start gap-2 rounded-xl border border-[#B8CDE2]/15 bg-[#B8CDE2]/[0.06] p-3 text-xs leading-5 text-white/55"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#DCE7F2]" /><p>Jika dimatikan, riwayat kunjungan yang tersimpan akan dihapus. Pengaturan ini berlaku dua arah: akun lain yang menonaktifkan riwayatnya juga tidak akan muncul sebagai pengunjung.</p></div>
            {saving && <p className="text-xs text-white/45">Menyimpan perubahan...</p>}
          </div>
        </section>
      </div>
    </main>
  )
}
