'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, RefreshCw, Search, ShieldCheck } from 'lucide-react'

type AuditLog = {
  id: string
  action: string
  targetId: string | null
  targetType: string | null
  details: unknown
  createdAt: string
  user: { id: string; username: string; avatar: string | null }
}

type Pagination = { page: number; limit: number; total: number; pages: number }

function describeDetails(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return ''
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => ['string', 'number', 'boolean'].includes(typeof item))
    .slice(0, 4)
  return entries.map(([key, item]) => key + ': ' + String(item)).join(' · ')
}

export default function FounderAuditPage() {
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [pagination, setPagination] = useState<Pagination>({ page: 1, limit: 30, total: 0, pages: 0 })
  const [action, setAction] = useState('')
  const [userId, setUserId] = useState('')
  const [draftUserId, setDraftUserId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async (page = 1) => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ page: String(page), limit: '30' })
      if (action.trim()) params.set('action', action.trim())
      if (userId.trim()) params.set('userId', userId.trim())
      const response = await fetch('/api/audit?' + params.toString(), { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal memuat audit log.')
      setLogs(Array.isArray(result.data?.logs) ? result.data.logs : [])
      setPagination(result.data?.pagination || { page, limit: 30, total: 0, pages: 0 })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat audit log.')
      setLogs([])
    } finally {
      setLoading(false)
    }
  }, [action, userId])

  useEffect(() => { void load(1) }, [load])

  function applyFilters() {
    setUserId(draftUserId.trim())
    if (pagination.page !== 1) void load(1)
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-5xl px-3 pb-24 pt-4 text-white sm:px-5">
      <Link href="/founder" className="mb-5 inline-flex items-center gap-2 text-sm text-white/55 transition hover:text-white">
        <ArrowLeft size={16} /> Pusat Kendali Founder
      </Link>

      <header className="mb-5">
        <div className="flex items-center gap-2 text-[#B8CDE2]">
          <ShieldCheck size={18} />
          <span className="text-xs font-semibold uppercase tracking-[0.16em]">Founder Security</span>
        </div>
        <h1 className="mt-2 text-2xl font-semibold">Audit Log</h1>
        <p className="mt-1 text-sm text-white/50">Riwayat tindakan pengelola dan perubahan penting di Ellaria.</p>
      </header>

      <section className="mb-4 grid grid-cols-1 gap-2 rounded-2xl border border-white/10 bg-white/[0.035] p-3 sm:grid-cols-[1fr_1fr_auto]">
        <label className="block">
          <span className="mb-1 block text-xs text-white/45">Filter aksi</span>
          <input value={action} onChange={(event) => setAction(event.target.value)} placeholder="Contoh: USER_BANNED" className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white outline-none focus:border-[#9FB8D4]/50" />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-white/45">Filter User ID pelaku</span>
          <input value={draftUserId} onChange={(event) => setDraftUserId(event.target.value)} placeholder="ID pengguna" className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white outline-none focus:border-[#9FB8D4]/50" />
        </label>
        <button type="button" onClick={() => { setUserId(draftUserId.trim()); void load(1) }} disabled={loading} className="mt-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#9FB8D4] px-4 py-2.5 text-sm font-semibold text-[#101b2b] disabled:opacity-50">
          <Search size={16} /> Terapkan
        </button>
      </section>

      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-xs text-white/45">{pagination.total.toLocaleString('id-ID')} catatan audit</p>
        <button type="button" onClick={() => void load(pagination.page)} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-white/65 hover:bg-white/5 disabled:opacity-40">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {error && <p role="alert" className="mb-3 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}

      {loading ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center text-sm text-white/45">Memuat audit log...</div>
      ) : logs.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center text-sm text-white/45">Tidak ada catatan yang cocok dengan filter.</div>
      ) : (
        <div className="space-y-2">
          {logs.map((log) => (
            <article key={log.id} className="rounded-2xl border border-white/10 bg-white/[0.035] p-3 sm:p-4">
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold text-[#E5EDF4]">{log.action.replace(/_/g, ' ')}</p>
                  <p className="mt-1 text-xs text-white/50">Oleh @{log.user?.username || 'akun tidak tersedia'}{log.targetType ? ' · ' + log.targetType : ''}</p>
                  {log.targetId && <p className="mt-1 break-all text-[11px] text-white/30">Target: {log.targetId}</p>}
                  {describeDetails(log.details) && <p className="mt-2 break-words text-xs leading-5 text-white/45">{describeDetails(log.details)}</p>}
                </div>
                <time className="shrink-0 text-xs text-white/35">{new Date(log.createdAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</time>
              </div>
            </article>
          ))}
        </div>
      )}

      <footer className="mt-5 flex flex-col items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:flex-row">
        <p className="text-xs text-white/45">Halaman {pagination.page} dari {Math.max(1, pagination.pages)}</p>
        <div className="flex gap-2">
          <button type="button" onClick={() => void load(pagination.page - 1)} disabled={loading || pagination.page <= 1} className="rounded-xl border border-white/10 px-4 py-2 text-xs text-white/70 disabled:opacity-35">Sebelumnya</button>
          <button type="button" onClick={() => void load(pagination.page + 1)} disabled={loading || pagination.page >= pagination.pages} className="rounded-xl border border-white/10 px-4 py-2 text-xs text-white/70 disabled:opacity-35">Berikutnya</button>
        </div>
      </footer>
    </main>
  )
}
