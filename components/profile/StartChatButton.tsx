'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, MessageCircle } from 'lucide-react'

export default function StartChatButton({ userId }: { userId: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function startChat() {
    if (busy) return
    setBusy(true)
    setError('')

    try {
      const response = await fetch(`/api/messages/users/${encodeURIComponent(userId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      })
      const result = await response.json().catch(() => null)

      if (!response.ok || !result?.success || !result?.data?.id) {
        setError(result?.message || 'Belum bisa membuka percakapan. Coba lagi.')
        return
      }

      router.push(`/chat/${encodeURIComponent(result.data.id)}`)
    } catch {
      setError('Koneksi bermasalah. Coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-5">
      <button
        type="button"
        onClick={() => void startChat()}
        disabled={busy}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#A8C9EE]/25 bg-[#A8C9EE] px-5 py-2.5 text-sm font-semibold text-[#192838] transition hover:bg-[#C3DCF7] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageCircle className="h-4 w-4" />}
        {busy ? 'Membuka Chat...' : 'Kirim Pesan'}
      </button>
      {error && <p role="status" className="mt-2 text-xs text-rose-200">{error}</p>}
    </div>
  )
}
