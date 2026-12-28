'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { Users, X } from 'lucide-react'

type ProfileUser = {
  id: string
  username: string
  displayName: string | null
  avatar: string | null
}

export default function FollowStats({
  userId,
  followersCount,
  followingCount,
}: {
  userId: string
  followersCount: number
  followingCount: number
}) {
  const [list, setList] = useState<'followers' | 'following' | null>(null)
  const [users, setUsers] = useState<ProfileUser[]>([])
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const requestId = useRef(0)

  function closeList() {
    requestId.current += 1
    setList(null)
    setLoading(false)
  }

  useEffect(() => {
    if (!list) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') closeList()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [list])

  async function openList(next: 'followers' | 'following') {
    const currentRequest = ++requestId.current
    setList(next)
    setUsers([])
    setMessage('')
    setLoading(true)
    try {
      const response = await fetch(`/api/follow?userId=${encodeURIComponent(userId)}&list=${next}`, { cache: 'no-store' })
      const result = await response.json().catch(() => null)
      if (currentRequest !== requestId.current) return
      if (!response.ok || !result?.success) {
        setMessage(result?.message || 'Daftar belum bisa dimuat.')
      } else {
        const nextUsers = Array.isArray(result.users) ? result.users : []
        setUsers(nextUsers)
        if (!nextUsers.length) setMessage('Belum ada akun untuk ditampilkan.')
      }
    } catch {
      if (currentRequest === requestId.current) setMessage('Koneksi bermasalah. Coba lagi.')
    } finally {
      if (currentRequest === requestId.current) setLoading(false)
    }
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => void openList('following')} className="rounded-2xl border border-[#e7a9c6]/10 bg-[#211923]/65 p-4 text-left transition hover:border-[#e7a9c6]/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e7a9c6]">
          <div className="flex items-center gap-2 text-[#e7a9c6]/80"><Users className="h-3.5 w-3.5" /><span className="text-xs text-white/45">Following</span></div>
          <p className="mt-2 text-xl font-bold text-white">{followingCount.toLocaleString('id-ID')}</p>
        </button>
        <button type="button" onClick={() => void openList('followers')} className="rounded-2xl border border-[#e7a9c6]/10 bg-[#211923]/65 p-4 text-left transition hover:border-[#e7a9c6]/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e7a9c6]">
          <div className="flex items-center gap-2 text-[#e7a9c6]/80"><Users className="h-3.5 w-3.5" /><span className="text-xs text-white/45">Followers</span></div>
          <p className="mt-2 text-xl font-bold text-white">{followersCount.toLocaleString('id-ID')}</p>
        </button>
      </div>

      {list && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-center sm:p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeList() }}>
          <section role="dialog" aria-modal="true" aria-labelledby="follow-list-title" className="max-h-[78vh] w-full max-w-md overflow-hidden rounded-t-2xl border border-[#e7a9c6]/20 bg-[#302331] shadow-2xl sm:rounded-2xl">
            <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <h2 id="follow-list-title" className="font-semibold text-[#f6d9e7]">{list === 'followers' ? 'Followers' : 'Following'}</h2>
              <button type="button" onClick={closeList} aria-label="Tutup daftar" className="rounded-lg p-2 text-white/60 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e7a9c6]"><X className="h-4 w-4" /></button>
            </header>
            <div className="max-h-[65vh] overflow-y-auto p-3" aria-live="polite">
              {loading ? <p className="py-8 text-center text-sm text-white/50">Memuat daftar...</p> : message ? <p className="py-8 text-center text-sm text-white/50">{message}</p> : (
                <ul className="space-y-1">
                  {users.map((item) => (
                    <li key={item.id}>
                      <Link href={`/profile/${encodeURIComponent(item.username)}`} onClick={closeList} className="flex items-center gap-3 rounded-xl p-2 transition hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e7a9c6]">
                        {item.avatar ? <img src={item.avatar} alt="" className="h-10 w-10 rounded-full object-cover" /> : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#e7a9c6]/15 font-semibold text-[#f3dce8]">{item.username.slice(0, 1).toUpperCase()}</span>}
                        <span className="min-w-0"><span className="block truncate text-sm font-semibold text-white/85">{item.displayName || item.username}</span><span className="block truncate text-xs text-white/40">@{item.username}</span></span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  )
}
