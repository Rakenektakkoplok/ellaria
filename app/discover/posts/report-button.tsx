
'use client'

import { useState } from 'react'
import { Flag, X, Send } from 'lucide-react'

type ReportButtonProps = {
  targetType: 'POST' | 'POST_COMMENT'
  targetId: string
}

const reasons = [
  { value: 'SPAM', label: 'Spam atau promosi mengganggu' },
  { value: 'HARASSMENT', label: 'Perundungan atau pelecehan' },
  { value: 'HATE', label: 'Ujaran kebencian' },
  { value: 'INAPPROPRIATE', label: 'Konten tidak pantas' },
  { value: 'COPYRIGHT', label: 'Pelanggaran hak cipta' },
  { value: 'MISINFORMATION', label: 'Informasi menyesatkan' },
  { value: 'OTHER', label: 'Alasan lainnya' },
]

export default function ReportButton({
  targetType,
  targetId,
}: ReportButtonProps) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('INAPPROPRIATE')
  const [details, setDetails] = useState('')
  const [sending, setSending] = useState(false)
  const [message, setMessage] = useState('')
  const [success, setSuccess] = useState(false)

  async function submitReport() {
    if (sending) return

    setSending(true)
    setMessage('')

    try {
      const response = await fetch('/api/posts/report', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          targetType,
          targetId,
          reason,
          details: details.trim() || undefined,
        }),
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal mengirim laporan')
      }

      setSuccess(true)
      setMessage('Laporan berhasil dikirim. Terima kasih sudah membantu menjaga Ellaria.')
      setDetails('')
    } catch (error) {
      setSuccess(false)
      setMessage(
        error instanceof Error
          ? error.message
          : 'Terjadi kesalahan saat mengirim laporan'
      )
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true)
          setMessage('')
          setSuccess(false)
        }}
        className="inline-flex items-center gap-1 text-xs text-[#748198] transition hover:text-red-300"
      >
        <Flag size={13} />
        Laporkan
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => !sending && setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-title"
            className="w-full max-w-md rounded-2xl border border-[#97A7D3]/30 bg-[#F7F9FC] p-5 text-[#34496f] shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 id="report-title" className="text-base font-semibold">
                  Laporkan {targetType === 'POST' ? 'postingan' : 'komentar'}
                </h2>
                <p className="mt-1 text-xs text-[#748198]">
                  Pilih alasan yang paling sesuai.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={sending}
                aria-label="Tutup"
                className="rounded-lg p-2 text-[#64718a] hover:bg-white/10"
              >
                <X size={18} />
              </button>
            </div>

            {!success && (
              <>
                <label
                  htmlFor="report-reason"
                  className="mt-5 block text-xs font-medium text-[#34496f]/65"
                >
                  Alasan laporan
                </label>

                <select
                  id="report-reason"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  className="mt-2 w-full rounded-xl border border-[#97A7D3]/30 bg-[#FFFFFF] p-3 text-sm text-[#34496f] outline-none focus:border-rose-300/50"
                >
                  {reasons.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>

                <label
                  htmlFor="report-details"
                  className="mt-4 block text-xs font-medium text-[#34496f]/65"
                >
                  Keterangan tambahan (opsional)
                </label>

                <textarea
                  id="report-details"
                  value={details}
                  onChange={(event) => setDetails(event.target.value)}
                  maxLength={1000}
                  rows={4}
                  placeholder="Jelaskan masalahnya jika diperlukan..."
                  className="mt-2 w-full resize-none rounded-xl border border-[#97A7D3]/30 bg-[#FFFFFF] p-3 text-sm text-[#34496f] outline-none placeholder:text-[#8793A7] focus:border-rose-300/50"
                />

                <p className="mt-1 text-right text-[10px] text-[#8793A7]">
                  {details.length}/1000
                </p>
              </>
            )}

            {message && (
              <p
                role="status"
                className={`mt-4 rounded-xl p-3 text-xs ${
                  success
                    ? 'bg-emerald-400/10 text-emerald-200'
                    : 'bg-red-400/10 text-red-200'
                }`}
              >
                {message}
              </p>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={sending}
                className="rounded-xl px-4 py-2.5 text-xs text-[#64718a] hover:bg-white/10 disabled:opacity-40"
              >
                {success ? 'Tutup' : 'Batal'}
              </button>

              {!success && (
                <button
                  type="button"
                  onClick={submitReport}
                  disabled={sending}
                  className="inline-flex items-center gap-2 rounded-xl bg-rose-300 px-4 py-2.5 text-xs font-semibold text-slate-950 disabled:opacity-40"
                >
                  <Send size={13} />
                  {sending ? 'Mengirim...' : 'Kirim laporan'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
    
