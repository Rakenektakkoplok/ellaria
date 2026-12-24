'use client'

import { useState } from 'react'
import { Flag, Loader2, X } from 'lucide-react'

const reasons = [
  ['IMPERSONATION', 'Menyamar sebagai orang lain / akun resmi'],
  ['HARASSMENT', 'Pelecehan atau perundungan'],
  ['SCAM', 'Penipuan atau permintaan pembayaran mencurigakan'],
  ['SPAM', 'Spam atau aktivitas mengganggu'],
  ['INAPPROPRIATE', 'Konten atau perilaku tidak pantas'],
  ['OTHER', 'Lainnya'],
] as const

export default function ReportUserButton({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<(typeof reasons)[number][0]>('IMPERSONATION')
  const [details, setDetails] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  async function submit() {
    if (busy) return
    setBusy(true)
    setNotice('')
    try {
      const response = await fetch(`/api/users/${encodeURIComponent(userId)}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason, details: details.trim() || undefined }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok || !result?.success) {
        setNotice(result?.message || 'Laporan gagal dikirim.')
        return
      }
      setNotice('Laporan akun berhasil dikirim dan menunggu peninjauan moderator.')
      setOpen(false)
      setDetails('')
    } catch {
      setNotice('Koneksi bermasalah. Coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative">
      <button type="button" onClick={() => { setNotice(''); setOpen(true) }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#172A3D]/70 px-4 py-2.5 text-sm text-white/65 transition hover:border-rose-200/30 hover:text-rose-100">
        <Flag className="h-4 w-4" /> Laporkan Akun
      </button>
      {notice && <p role="status" className="mt-2 max-w-sm text-xs text-white/65">{notice}</p>}
      {open && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false) }}>
          <section role="dialog" aria-modal="true" aria-labelledby="report-user-title" className="w-full max-w-md rounded-2xl border border-[#A8C9EE]/20 bg-[#1D3044] p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <h2 id="report-user-title" className="text-base font-semibold text-white">Laporkan Akun</h2>
              <button type="button" aria-label="Tutup" onClick={() => setOpen(false)} className="rounded-lg p-2 text-white/55 hover:bg-white/5"><X className="h-4 w-4" /></button>
            </div>
            <p className="mt-2 text-xs leading-5 text-white/50">Pilih alasan yang paling sesuai. Laporan akan ditinjau tim moderasi Ellaria.</p>
            <label className="mt-4 block text-xs font-medium text-white/70" htmlFor="user-report-reason">Alasan laporan</label>
            <select id="user-report-reason" value={reason} onChange={(event) => setReason(event.target.value as typeof reason)} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-[#142538] px-3 text-sm text-white outline-none focus:border-[#A8C9EE]/50">
              {reasons.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <label className="mt-4 block text-xs font-medium text-white/70" htmlFor="user-report-details">Keterangan tambahan (opsional)</label>
            <textarea id="user-report-details" value={details} onChange={(event) => setDetails(event.target.value.slice(0, 1000))} rows={4} placeholder="Jelaskan kejadian atau bukti yang relevan..." className="mt-2 w-full resize-y rounded-xl border border-white/10 bg-[#142538] p-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-[#A8C9EE]/50" />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} disabled={busy} className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-white/60">Batal</button>
              <button type="button" onClick={() => void submit()} disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-[#A8C9EE] px-4 py-2.5 text-sm font-semibold text-[#192838] disabled:opacity-60">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}{busy ? 'Mengirim...' : 'Kirim Laporan'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
