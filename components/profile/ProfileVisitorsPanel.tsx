'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Eye, EyeOff, Loader2, Users } from 'lucide-react'

type Visitor = {
  lastVisitedAt: string
  viewer: { id: string; username: string; displayName: string | null; avatar: string | null }
}

export default function ProfileVisitorsPanel({ username }: { username: string }) {
  const [visitors, setVisitors] = useState<Visitor[]>([])
  const [enabled, setEnabled] = useState(true)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    fetch(`/api/profile/views/${encodeURIComponent(username)}`, { cache: 'no-store' })
      .then(response => response.json())
      .then(data => {
        if (!active || !data.success) return
        setVisitors(data.visitors || [])
        setEnabled(data.enabled !== false)
      })
      .catch(() => undefined)
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [username])

  async function toggleHistory() {
    if (saving) return
    const next = !enabled
    setSaving(true)
    try {
      const response = await fetch(`/api/profile/views/${encodeURIComponent(username)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: next }),
      })
      const data = await response.json()
      if (response.ok && data.success) setEnabled(next)
    } catch {
      // Keep the last confirmed setting when the request fails.
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="mt-4 rounded-2xl border border-[#97A7D3]/30 bg-white/65 p-3.5 sm:p-4" aria-label="Pengunjung profil">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#97A7D3]/15 text-[#536895]"><Eye className="h-4 w-4" /></span>
          <div className="min-w-0">
            <h2 className="text-xs font-semibold text-[#263653]">Pengunjung profil</h2>
            <p className="text-[10px] text-[#7180a0]">{loading ? 'Memuat pengunjung…' : enabled ? `${visitors.length} akun terakhir berkunjung` : 'Riwayat kunjungan disembunyikan'}</p>
          </div>
        </div>
        <button type="button" onClick={() => void toggleHistory()} disabled={saving || loading} aria-pressed={enabled} className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#97A7D3]/35 bg-white/75 px-2.5 py-2 text-[10px] font-semibold text-[#52638E] transition hover:bg-[#97A7D3]/15 disabled:opacity-50" title="Atur riwayat kunjungan">
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          {enabled ? 'Riwayat aktif' : 'Riwayat nonaktif'}
        </button>
      </div>
      <p className="mt-2 text-[10px] leading-4 text-[#7180a0]">Saat dimatikan, kunjunganmu ke profil orang lain tidak tercatat dan daftar pengunjung profilmu disembunyikan.</p>
      {loading ? (
        <div className="flex items-center gap-2 py-4 text-xs text-[#7180a0]"><Loader2 className="h-4 w-4 animate-spin" /> Memuat…</div>
      ) : visitors.length ? (
        <div className="mt-3 flex items-center gap-3 overflow-x-auto pb-1 [scrollbar-width:none]">
          {visitors.slice(0, 8).map(({ viewer }) => (
            <Link key={viewer.id} href={`/profile/${encodeURIComponent(viewer.username)}`} className="flex w-14 shrink-0 flex-col items-center gap-1.5">
              {viewer.avatar ? <img src={viewer.avatar} alt="" className="h-10 w-10 rounded-full border border-[#97A7D3]/35 object-cover" /> : <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[#97A7D3]/35 bg-[#97A7D3]/15 text-xs font-bold text-[#52638E]">{viewer.username.slice(0,1).toUpperCase()}</span>}
              <span className="w-full truncate text-center text-[9px] text-[#52638E]">{viewer.displayName || viewer.username}</span>
            </Link>
          ))}
          <Link href="/profile/views" className="flex h-10 shrink-0 items-center gap-1 rounded-full border border-[#97A7D3]/35 px-3 text-[10px] font-semibold text-[#52638E] hover:bg-[#97A7D3]/10"><Users className="h-3.5 w-3.5" /> Semua</Link>
        </div>
      ) : (
        <p className="mt-3 rounded-xl bg-[#97A7D3]/10 px-3 py-3 text-[11px] text-[#7180a0]">Belum ada pengunjung yang tercatat.</p>
      )}
    </section>
  )
}
