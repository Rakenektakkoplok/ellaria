'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, ShieldAlert } from 'lucide-react'

export default function BlockUserButton({ userId }: { userId: string }) {
  const router = useRouter()
  const [blocked, setBlocked] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    fetch(`/api/users/${encodeURIComponent(userId)}/block`)
      .then(async response => {
        const result = await response.json().catch(() => null)
        if (active && response.ok && result?.success) setBlocked(Boolean(result.blocked))
      })
      .catch(() => {
        if (active) setNotice('Status blokir belum dapat diperiksa.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [userId])

  async function toggleBlock() {
    if (busy || loading) return
    const action = blocked ? 'buka blokir' : 'blokir'
    if (!window.confirm(blocked ? 'Batalkan blokir akun ini?' : 'Blokir akun ini? Akun ini tidak dapat menghubungi atau mengikuti kamu.')) return
    setBusy(true)
    setNotice('')
    try {
      const response = await fetch(`/api/users/${encodeURIComponent(userId)}/block`, {
        method: blocked ? 'DELETE' : 'POST',
      })
      const result = await response.json().catch(() => null)
      if (!response.ok || !result?.success) {
        setNotice(result?.message || `Gagal ${action} akun.`)
        return
      }
      setBlocked(Boolean(result.blocked))
      setNotice(result.message || 'Pengaturan blokir diperbarui.')
      router.refresh()
    } catch {
      setNotice('Koneksi bermasalah. Coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <button type="button" onClick={() => void toggleBlock()} disabled={loading || busy} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#172A3D]/70 px-4 py-2.5 text-sm text-white/60 transition hover:border-rose-200/30 hover:text-rose-100 disabled:opacity-50">
        {loading || busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldAlert className="h-4 w-4" />}
        {loading ? 'Memeriksa...' : busy ? 'Memproses...' : blocked ? 'Buka Blokir' : 'Blokir'}
      </button>
      {notice && <p role="status" className="mt-2 max-w-sm text-xs text-white/55">{notice}</p>}
    </div>
  )
}
