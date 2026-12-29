'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Check, RefreshCw, X, ChevronLeft, ChevronRight } from 'lucide-react'

type Application = {
  id: string
  requestedRole: 'CREATOR' | 'TRANSLATOR'
  motivation: string
  experience: string | null
  portfolioUrl: string | null
  languages: string[]
  status: string
  createdAt: string
  user: { id: string; username: string; displayName: string | null; email: string; avatar: string | null; isBanned: boolean }
}

export default function FounderRoleApplicationsPage() {
  const [items, setItems] = useState<Application[]>([])
  const [status, setStatus] = useState('PENDING')
  const [role, setRole] = useState('ALL')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ status, page: String(page) })
      if (role !== 'ALL') params.set('role', role)
      const response = await fetch('/api/founder/role-applications?' + params.toString(), { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal memuat pengajuan.')
      setItems(result.data || [])
      setTotal(result.total || 0)
      setTotalPages(result.totalPages || 1)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data.')
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [status, role, page])

  useEffect(() => { void load() }, [load])

  function changeStatus(value: string) { setStatus(value); setPage(1) }
  function changeRole(value: string) { setRole(value); setPage(1) }

  async function review(applicationId: string, decision: 'APPROVE' | 'REJECT') {
    setBusy(applicationId)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/founder/role-applications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ applicationId, decision, reviewNote: notes[applicationId] || '' }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal memproses pengajuan.')
      setNotice(result.message || 'Pengajuan diproses.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses pengajuan.')
    } finally {
      setBusy('')
    }
  }

  return (
    <main className="min-h-screen bg-[#211923] px-3 py-5 text-white">
      <div className="mx-auto max-w-5xl">
        <Link href="/founder" className="inline-flex items-center gap-2 text-sm text-[#f3dce8]/55 hover:text-white"><ArrowLeft size={16} /> Founder Control</Link>
        <header className="mt-4 rounded-2xl border border-[#f3dce8]/10 bg-gradient-to-br from-[#493747]/85 to-[#211923]/90 p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#f3dce8]/50">FOUNDER REVIEW</p>
          <h1 className="mt-1 text-xl font-semibold">Pengajuan Creator & Translator</h1>
          <p className="mt-2 text-sm text-white/50">Tinjau portofolio dan motivasi. Persetujuan akan menambahkan role tanpa menghapus role akun lainnya.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {['PENDING', 'APPROVED', 'REJECTED'].map((value) => <button key={value} onClick={() => changeStatus(value)} className={`rounded-full border px-4 py-2 text-xs ${status === value ? 'border-[#f3dce8]/30 bg-[#f3dce8]/15 text-[#fff7fa]' : 'border-white/10 bg-white/[0.03] text-white/45'}`}>{value === 'PENDING' ? 'Menunggu' : value === 'APPROVED' ? 'Disetujui' : 'Ditolak'}</button>)}
            <select value={role} onChange={(e) => changeRole(e.target.value)} className="rounded-full border border-white/10 bg-[#382c39] px-4 py-2 text-xs text-white outline-none"><option value="ALL">Semua role</option><option value="CREATOR">Creator</option><option value="TRANSLATOR">Translator</option></select>
            <button onClick={() => void load()} disabled={loading} className="ml-auto inline-flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-xs text-white/60"><RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Perbarui</button>
          </div>
          <p className="mt-3 text-xs text-white/35">Total {total.toLocaleString('id-ID')} pengajuan · {totalPages} halaman · 50 per halaman</p>
        </header>
        {error && <p role="alert" className="mt-4 rounded-xl border border-red-300/20 bg-red-300/10 p-3 text-sm text-red-100">{error}</p>}
        {notice && <p role="status" className="mt-4 rounded-xl border border-emerald-300/20 bg-emerald-300/10 p-3 text-sm text-emerald-100">{notice}</p>}
        <section className="mt-5 space-y-4">
          {loading ? <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-10 text-center text-sm text-white/40">Memuat pengajuan...</div> : items.length === 0 ? <div className="rounded-2xl border border-dashed border-white/15 p-12 text-center text-sm text-white/40">Tidak ada pengajuan pada filter ini.</div> : items.map((item) => <article key={item.id} className="rounded-2xl border border-white/10 bg-[#382c39]/70 p-5 shadow-xl">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{item.user.displayName || item.user.username}</h2><span className="rounded-full border border-[#f3dce8]/15 bg-[#f3dce8]/10 px-2.5 py-1 text-[10px] text-[#f3dce8]">{item.requestedRole}</span>{item.user.isBanned && <span className="rounded-full bg-red-300/10 px-2.5 py-1 text-[10px] text-red-100">Akun dibatasi</span>}</div><p className="mt-1 text-xs text-white/35">@{item.user.username} · {item.user.email}</p><p className="mt-1 text-[11px] text-white/30">{new Date(item.createdAt).toLocaleString('id-ID')}</p></div>
              {item.portfolioUrl && <a href={item.portfolioUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-[#f3dce8]/15 px-3 py-2 text-xs text-[#f3dce8] hover:bg-[#f3dce8]/10">Buka portofolio</a>}
            </div>
            <div className="mt-4 rounded-xl border border-white/[0.06] bg-black/10 p-4"><p className="text-[10px] uppercase tracking-wider text-white/35">Motivasi</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-white/75">{item.motivation}</p></div>
            {item.experience && <div className="mt-3"><p className="text-[10px] uppercase tracking-wider text-white/35">Pengalaman</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-white/60">{item.experience}</p></div>}
            {item.languages.length > 0 && <p className="mt-3 text-xs text-white/55">Bahasa: {item.languages.join(', ')}</p>}
            {status === 'PENDING' && <div className="mt-4 border-t border-white/10 pt-4"><label className="block text-xs text-white/45">Catatan Founder (opsional)<textarea value={notes[item.id] || ''} onChange={(e) => setNotes((old) => ({ ...old, [item.id]: e.target.value }))} maxLength={1000} rows={2} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white outline-none focus:border-[#f3dce8]/30" placeholder="Catatan untuk pemohon..." /></label><div className="mt-3 flex flex-wrap justify-end gap-2"><button disabled={busy === item.id || item.user.isBanned} onClick={() => void review(item.id, 'REJECT')} className="inline-flex items-center gap-2 rounded-xl border border-red-200/20 bg-red-200/10 px-4 py-2.5 text-xs font-semibold text-red-100 disabled:opacity-40"><X size={15} /> Tolak</button><button disabled={busy === item.id || item.user.isBanned} onClick={() => void review(item.id, 'APPROVE')} className="inline-flex items-center gap-2 rounded-xl border border-emerald-200/20 bg-emerald-200/10 px-4 py-2.5 text-xs font-semibold text-emerald-100 disabled:opacity-40"><Check size={15} /> {busy === item.id ? 'Memproses...' : 'Setujui & berikan role'}</button></div></div>}
          </article>)}
        </section>
        <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#382c39]/70 p-3">
          <button onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={loading || page <= 1} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-xs text-white/70 disabled:opacity-30"><ChevronLeft size={15} /> Sebelumnya</button>
          <span className="text-xs text-white/45">Halaman {page} dari {totalPages}</span>
          <button onClick={() => setPage((value) => Math.min(totalPages, value + 1))} disabled={loading || page >= totalPages} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-xs text-white/70 disabled:opacity-30">Berikutnya <ChevronRight size={15} /></button>
        </div>
      </div>
    </main>
  )
}
