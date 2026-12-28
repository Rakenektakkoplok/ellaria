'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, CheckCircle2, ChevronLeft, ChevronRight, Clock3, CreditCard, RefreshCw, Search, Wallet, XCircle } from 'lucide-react'

type Payment = {
  id: string
  status: string
  amount: number
  createdAt: string
  proofImage?: string | null
  provider?: string | null
  providerRef?: string | null
  adminNote?: string | null
  user?: { id: string; username: string; email: string }
  package?: { id: string; name: string; coins: number; price?: number }
}
type Summary = { pending: number; paid: number; rejected: number; expired: number; cancelled: number; paidAmount: number }
type Pagination = { page: number; limit: number; total: number; totalPages: number }

function rupiah(value: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value)
}
function getProofUrl(value?: string | null): string | null {
  if (!value) return null
  const key = value.trim()
  if (!key.startsWith('proofs/') || key.split('/').some(part => !part || part === '.' || part === '..' || part.includes('\\'))) return null
  return '/api/storage/' + key.split('/').map(encodeURIComponent).join('/')
}
function statusLabel(status: string) {
  const labels: Record<string, string> = { PENDING: 'Menunggu', PAID: 'Berhasil', REJECTED: 'Ditolak', EXPIRED: 'Kedaluwarsa', CANCELLED: 'Dibatalkan' }
  return labels[status] || status
}
function statusStyle(status: string) {
  if (status === 'PAID') return 'border-emerald-300/15 bg-emerald-300/10 text-emerald-200'
  if (status === 'PENDING') return 'border-amber-300/15 bg-amber-300/10 text-amber-100'
  if (status === 'REJECTED') return 'border-rose-300/15 bg-rose-300/10 text-rose-200'
  return 'border-white/10 bg-white/[0.04] text-rose-200/60'
}

export default function AdminPaymentsPage() {
  const [payments, setPayments] = useState<Payment[]>([])
  const [summary, setSummary] = useState<Summary>({ pending: 0, paid: 0, rejected: 0, expired: 0, cancelled: 0, paidAmount: 0 })
  const [pagination, setPagination] = useState<Pagination>({ page: 1, limit: 20, total: 0, totalPages: 0 })
  const [status, setStatus] = useState('ALL')
  const [query, setQuery] = useState('')
  const [appliedQuery, setAppliedQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [processingId, setProcessingId] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [notes, setNotes] = useState<Record<string, string>>({})

  const loadPayments = useCallback(async (page = 1, nextStatus = status, search = appliedQuery) => {
    try {
      setLoading(true)
      setError('')
      const params = new URLSearchParams({ page: String(page), limit: '20', status: nextStatus })
      if (search) params.set('q', search)
      const response = await fetch('/api/admin/payments?' + params.toString(), { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal mengambil pembayaran.')
      setPayments(Array.isArray(result.data) ? result.data : [])
      setSummary(result.summary || { pending: 0, paid: 0, rejected: 0, expired: 0, cancelled: 0, paidAmount: 0 })
      setPagination(result.pagination || { page, limit: 20, total: 0, totalPages: 0 })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan.')
    } finally {
      setLoading(false)
    }
  }, [status, appliedQuery])

  useEffect(() => { loadPayments(1) }, [loadPayments])

  async function processPayment(payment: Payment, action: 'APPROVE' | 'REJECT') {
    const proofUrl = getProofUrl(payment.proofImage)
    if (action === 'APPROVE' && (!proofUrl || payment.provider !== 'manual')) {
      setError('Pembayaran manual hanya dapat disetujui setelah bukti valid tersedia.')
      return
    }
    const prompt = action === 'APPROVE'
      ? 'Setujui pembayaran ini dan tambahkan ' + (payment.package?.coins || 0) + ' Coins?'
      : 'Tolak pembayaran ini?'
    if (!window.confirm(prompt)) return
    try {
      setProcessingId(payment.id)
      setError('')
      setMessage('')
      const response = await fetch('/api/admin/payments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentId: payment.id, action, adminNote: notes[payment.id] || '' }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal memproses pembayaran.')
      setMessage(result.message || 'Pembayaran berhasil diproses.')
      await loadPayments(pagination.page)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan.')
    } finally {
      setProcessingId('')
    }
  }

  function applySearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAppliedQuery(query.trim())
    setPagination(current => ({ ...current, page: 1 }))
  }

  const cards = [
    { label: 'Menunggu', value: summary.pending, icon: Clock3, tone: 'text-amber-200' },
    { label: 'Berhasil', value: summary.paid, icon: CheckCircle2, tone: 'text-emerald-200' },
    { label: 'Ditolak', value: summary.rejected, icon: XCircle, tone: 'text-rose-200' },
    { label: 'Total diterima', value: rupiah(summary.paidAmount), icon: Wallet, tone: 'text-rose-200' },
  ]

  return (
    <main className="min-h-screen bg-[#241d27] px-3 py-4 text-slate-100 md:px-6">
      <div className="mx-auto max-w-7xl">
        <Link href="/admin/dashboard" className="mb-6 inline-flex items-center gap-2 text-sm text-rose-200/65 transition hover:text-rose-100">
          <ArrowLeft className="h-4 w-4" /> Dashboard Admin
        </Link>

        <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-rose-200/50">Ellaria Finance</p>
            <h1 className="mt-2 font-[Cambria,Georgia,serif] text-xl font-bold tracking-tight md:text-2xl">Pembayaran & Top Up</h1>
            <p className="mt-2 text-sm text-rose-200/55">Pantau transaksi dan verifikasi pembayaran manual dengan aman.</p>
          </div>
          <button type="button" onClick={() => loadPayments(pagination.page)} disabled={loading || !!processingId} className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm transition hover:bg-white/[0.08] disabled:opacity-50">
            <RefreshCw className={'h-4 w-4 ' + (loading ? 'animate-spin' : '')} /> Refresh
          </button>
        </header>

        {error && <div className="mb-5 rounded-xl border border-rose-300/15 bg-rose-300/10 p-4 text-sm text-rose-100">{error}</div>}
        {message && <div className="mb-5 rounded-xl border border-emerald-300/15 bg-emerald-300/10 p-4 text-sm text-emerald-100">{message}</div>}

        <section className="mb-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          {cards.map(item => {
            const Icon = item.icon
            return <div key={item.label} className="rounded-xl border border-white/10 bg-white/[0.045] p-3 shadow-sm shadow-black/10 backdrop-blur-md">
              <div className="flex items-center justify-between text-xs text-rose-200/50"><span>{item.label}</span><Icon className={'h-4 w-4 ' + item.tone} /></div>
              <p className="mt-3 font-[Cambria,Georgia,serif] text-xl font-bold tabular-nums">{item.value}</p>
            </div>
          })}
        </section>

        <section className="mb-5 rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-xl">
          <div className="flex flex-col gap-3 lg:flex-row">
            <form onSubmit={applySearch} className="flex min-w-0 flex-1 gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-rose-300/50" />
                <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Cari ID pembayaran, username, atau email..." className="w-full rounded-xl border border-white/10 bg-[#1b1720]/80 py-3 pl-10 pr-3 text-sm outline-none transition placeholder:text-rose-300/35 focus:border-rose-200/35" />
              </div>
              <button type="submit" className="rounded-xl bg-rose-500/90 px-4 text-sm font-semibold text-white transition hover:bg-rose-400">Cari</button>
            </form>
            <select value={status} onChange={event => { setStatus(event.target.value); setPagination(current => ({ ...current, page: 1 })) }} className="rounded-xl border border-white/10 bg-[#1b1720] px-4 py-3 text-sm text-rose-100 outline-none focus:border-rose-200/35">
              <option value="ALL">Semua status</option>
              <option value="PENDING">Menunggu</option>
              <option value="PAID">Berhasil</option>
              <option value="REJECTED">Ditolak</option>
              <option value="EXPIRED">Kedaluwarsa</option>
              <option value="CANCELLED">Dibatalkan</option>
            </select>
          </div>
          <p className="mt-3 text-xs text-rose-300/45">{pagination.total.toLocaleString('id-ID')} transaksi ditemukan · {summary.expired} kedaluwarsa · {summary.cancelled} dibatalkan</p>
        </section>

        <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.035] backdrop-blur-xl">
          {loading ? <div className="p-12 text-center text-sm text-rose-200/50"><RefreshCw className="mx-auto mb-3 h-6 w-6 animate-spin" />Memuat transaksi...</div>
          : payments.length === 0 ? <div className="p-12 text-center"><CreditCard className="mx-auto mb-3 h-8 w-8 text-rose-300/35" /><p className="font-semibold">Tidak ada transaksi</p><p className="mt-1 text-sm text-rose-300/50">Coba ubah filter atau kata pencarian.</p></div>
          : <div className="divide-y divide-white/[0.07]">
            {payments.map(payment => {
              const proofUrl = getProofUrl(payment.proofImage)
              const isManual = payment.provider?.toLowerCase() === 'manual'
              const canReview = payment.status === 'PENDING' && isManual
              return <article key={payment.id} className="space-y-4 p-4 md:p-5">
                <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-start">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold">@{payment.user?.username || 'unknown'}</h2>
                      <span className={'rounded-full border px-2.5 py-1 text-[10px] font-semibold ' + statusStyle(payment.status)}>{statusLabel(payment.status)}</span>
                      <span className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[10px] text-rose-200/60">{payment.provider || 'Provider tidak diketahui'}</span>
                    </div>
                    <p className="mt-1 text-xs text-rose-200/40">{payment.user?.email || '-'} · {new Date(payment.createdAt).toLocaleString('id-ID')}</p>
                    <p className="mt-3 text-sm text-rose-100/80">{payment.package?.name || 'Paket tidak diketahui'} · {(payment.package?.coins || 0).toLocaleString('id-ID')} Coins</p>
                    <p className="mt-1 break-all text-[11px] text-rose-300/40">ID: {payment.id}</p>
                    {payment.providerRef && <p className="mt-1 break-all text-[11px] text-rose-300/40">Referensi provider: {payment.providerRef}</p>}
                  </div>
                  <p className="text-lg font-bold tabular-nums text-rose-100">{rupiah(Number(payment.amount || 0))}</p>
                </div>

                {proofUrl ? <div className="rounded-xl border border-white/10 bg-black/10 p-3">
                  <p className="mb-2 text-xs text-rose-200/55">Bukti pembayaran</p>
                  <a href={proofUrl} target="_blank" rel="noreferrer" className="inline-block">
                    <img src={proofUrl} alt="Bukti pembayaran" loading="lazy" className="max-h-64 max-w-full rounded-lg object-contain" />
                  </a>
                </div> : isManual && payment.status === 'PENDING' ? <p className="rounded-xl border border-amber-200/10 bg-amber-200/[0.04] p-3 text-xs text-amber-100/65">Menunggu pengguna mengirim bukti pembayaran.</p> : null}

                {payment.adminNote && <p className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-3 text-xs leading-5 text-rose-200/55">Catatan: {payment.adminNote}</p>}

                {canReview && <div className="border-t border-white/[0.07] pt-4">
                  <textarea value={notes[payment.id] || ''} onChange={event => setNotes(previous => ({ ...previous, [payment.id]: event.target.value }))} maxLength={500} rows={2} placeholder="Catatan verifikasi (opsional)..." className="w-full rounded-xl border border-white/10 bg-[#1b1720]/70 p-3 text-sm outline-none placeholder:text-rose-300/35 focus:border-rose-200/30" />
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={() => processPayment(payment, 'APPROVE')} disabled={!!processingId || !proofUrl} title={!proofUrl ? 'Bukti pembayaran harus tersedia' : 'Setujui pembayaran'} className="rounded-xl bg-emerald-500/90 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-35">{processingId === payment.id ? 'Memproses...' : 'Setujui & Tambahkan Coins'}</button>
                    <button type="button" onClick={() => processPayment(payment, 'REJECT')} disabled={!!processingId} className="rounded-xl border border-rose-300/15 bg-rose-300/10 px-4 py-2.5 text-xs font-semibold text-rose-100 transition hover:bg-rose-300/15 disabled:opacity-40">Tolak Pembayaran</button>
                  </div>
                </div>}
              </article>
            })}
          </div>}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] px-4 py-4">
            <p className="text-xs text-rose-200/45">Halaman {pagination.totalPages ? pagination.page : 0} dari {pagination.totalPages} · {pagination.total.toLocaleString('id-ID')} transaksi</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => loadPayments(pagination.page - 1)} disabled={loading || pagination.page <= 1} className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-3 py-2 text-xs disabled:opacity-30"><ChevronLeft className="h-4 w-4" /> Sebelumnya</button>
              <button type="button" onClick={() => loadPayments(pagination.page + 1)} disabled={loading || pagination.page >= pagination.totalPages} className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-3 py-2 text-xs disabled:opacity-30">Berikutnya <ChevronRight className="h-4 w-4" /></button>
            </div>
          </div>
        </section>
      </div>
    </main>
  )
}
