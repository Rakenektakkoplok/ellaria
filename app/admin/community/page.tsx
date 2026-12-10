'use client'

import { useEffect, useState } from 'react'
import { MessageCircle, Plus, RefreshCw, Users } from 'lucide-react'

type Community = {
  id: string
  name: string
  description: string | null
  type: string
  avatar: string | null
  _count: {
    members: number
    messages: number
  }
}

export default function CommunityPage() {
  const [communities, setCommunities] = useState<Community[]>([])
  const [loading, setLoading] = useState(true)
  const [creatingGlobal, setCreatingGlobal] = useState(false)
  const [message, setMessage] = useState('')
  const [messageIsError, setMessageIsError] = useState(false)

  async function loadCommunities() {
    setLoading(true)
    try {
      const response = await fetch('/api/community', { cache: 'no-store' })
      const data = await response.json()

      if (response.ok && data.success) {
        setCommunities(data.communities || [])
      } else {
        setMessage(data.message || 'Gagal mengambil komunitas.')
        setMessageIsError(true)
      }
    } catch {
      setMessage('Gagal terhubung ke server.')
      setMessageIsError(true)
    } finally {
      setLoading(false)
    }
  }

  async function setupGlobalChat() {
    if (creatingGlobal) return
    setCreatingGlobal(true)
    setMessage('')
    setMessageIsError(false)

    try {
      const response = await fetch('/api/community', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Global Chat',
          description: 'Ruang obrolan publik resmi untuk seluruh pengguna Ellaria.',
          type: 'global',
        }),
      })
      const data = await response.json()

      if (!response.ok || !data.success) {
        setMessage(data.message || 'Global Chat gagal disiapkan.')
        setMessageIsError(true)
      } else {
        setMessage(data.message || 'Global Chat siap digunakan.')
        setMessageIsError(false)
        await loadCommunities()
      }
    } catch {
      setMessage('Tidak dapat terhubung ke server. Coba lagi.')
      setMessageIsError(true)
    } finally {
      setCreatingGlobal(false)
    }
  }

  async function joinCommunity(id: string) {
    try {
      const response = await fetch('/api/community/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ communityId: id }),
      })
      const data = await response.json()
      setMessage(data.message || (response.ok ? 'Berhasil bergabung.' : 'Gagal bergabung.'))
      setMessageIsError(!response.ok || !data.success)
      await loadCommunities()
    } catch {
      setMessage('Gagal bergabung. Periksa koneksi internet.')
      setMessageIsError(true)
    }
  }

  useEffect(() => {
    loadCommunities()
  }, [])

  const hasGlobal = communities.some(item => item.type?.toLowerCase() === 'global')

  return (
    <main className="min-h-screen bg-[#070611] px-4 py-7 text-white sm:px-6">
      <div className="mx-auto max-w-5xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#B9A6F8]">Ellaria Control</p>
            <h1 className="mt-1 text-2xl font-bold">Community</h1>
            <p className="mt-1 text-sm text-white/45">Kelola ruang komunitas dan Global Chat.</p>
          </div>
          <button
            type="button"
            onClick={loadCommunities}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-xs text-white/70 hover:bg-white/10 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Muat ulang
          </button>
        </div>

        <section className="mb-6 rounded-3xl border border-[#A78BFA]/20 bg-gradient-to-br from-[#A78BFA]/[0.13] via-white/[0.04] to-transparent p-5 shadow-[0_18px_60px_rgba(0,0,0,0.22)] backdrop-blur-xl sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="rounded-2xl border border-[#A78BFA]/20 bg-[#A78BFA]/10 p-3 text-[#C4B5FD]">
                <MessageCircle className="h-6 w-6" />
              </div>
              <div>
                <h2 className="font-semibold">Global Chat</h2>
                <p className="mt-1 max-w-xl text-sm leading-6 text-white/45">
                  Satu ruang obrolan publik untuk semua pengguna Ellaria. Jika sudah ada, tombol ini tidak akan membuat ruang kedua.
                </p>
                <p className="mt-2 text-xs text-white/35">
                  Status: {hasGlobal ? 'Sudah tersedia' : 'Belum dibuat'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={setupGlobalChat}
              disabled={creatingGlobal || hasGlobal}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#A78BFA] px-4 py-3 text-sm font-semibold text-[#171023] transition hover:bg-[#C4B5FD] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {creatingGlobal ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              {hasGlobal ? 'Global Chat sudah ada' : creatingGlobal ? 'Menyiapkan...' : 'Buat Global Chat'}
            </button>
          </div>
        </section>

        {message && (
          <div className={`mb-5 rounded-xl border px-4 py-3 text-sm ${messageIsError ? 'border-red-400/20 bg-red-400/[0.07] text-red-200' : 'border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-200'}`}>
            {message}
          </div>
        )}

        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Daftar komunitas</h2>
          <span className="text-xs text-white/35">{communities.length} ruang</span>
        </div>

        {loading ? (
          <p className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center text-sm text-white/45">Memuat komunitas...</p>
        ) : communities.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center text-sm text-white/45">Belum ada komunitas.</div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {communities.map(community => (
              <article key={community.id} className="rounded-2xl border border-white/10 bg-white/[0.035] p-5 backdrop-blur-xl">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold">{community.name}</h3>
                    <p className="mt-1 text-[10px] uppercase tracking-wider text-[#C4B5FD]">{community.type}</p>
                  </div>
                  <MessageCircle className="h-5 w-5 text-[#A78BFA]" />
                </div>
                <p className="mt-3 min-h-10 text-sm leading-5 text-white/45">{community.description || 'Belum ada deskripsi.'}</p>
                <div className="mt-4 flex items-center gap-4 text-xs text-white/35">
                  <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" />{community._count.members} anggota</span>
                  <span>{community._count.messages} pesan</span>
                </div>
                <button
                  type="button"
                  onClick={() => joinCommunity(community.id)}
                  className="mt-4 w-full rounded-xl border border-[#A78BFA]/20 bg-[#A78BFA]/10 px-4 py-2.5 text-sm font-medium text-[#DDD6FE] transition hover:bg-[#A78BFA]/20"
                >
                  Gabung
                </button>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
