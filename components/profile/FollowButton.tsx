'use client'

import { useState } from 'react'
import { Loader2, UserCheck, UserPlus } from 'lucide-react'

export default function FollowButton({
  userId,
  initialFollowing,
}: {
  userId: string
  initialFollowing: boolean
}) {
  const [following, setFollowing] = useState(initialFollowing)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function toggleFollow() {
    if (busy) return
    setBusy(true)
    setError('')
    const nextFollowing = !following

    try {
      const response = await fetch('/api/follow', {
        method: nextFollowing ? 'POST' : 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ followingId: userId }),
      })
      const result = await response.json().catch(() => null)

      if (!response.ok || !result?.success) {
        setError(result?.message || 'Gagal memperbarui pengikut.')
        return
      }

      setFollowing(nextFollowing)
    } catch {
      setError('Koneksi bermasalah. Coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => void toggleFollow()}
        disabled={busy}
        aria-pressed={following}
        className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
          following
            ? 'border-[#A8C9EE]/20 bg-[#172A3D]/70 text-[#D6E8FA] hover:bg-[#22364B]'
            : 'border-[#A8C9EE]/25 bg-[#A8C9EE] text-[#192838] hover:bg-[#C3DCF7]'
        }`}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : following ? <UserCheck className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
        {busy ? 'Memproses...' : following ? 'Mengikuti' : 'Ikuti'}
      </button>
      {error && <p role="status" className="mt-2 text-xs text-rose-200">{error}</p>}
    </div>
  )
}
