
'use client'

import { FormEvent, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  MessagesSquare,
  Users,
  MessageSquare,
  BookOpen,
  Send,
  ArrowRight,
  Search,
  RefreshCw,
  Loader2,
  Globe,
  ShieldCheck,
  Plus,
  X,
} from 'lucide-react'

type Community = {
  id: string
  name: string
  description?: string | null
  type: string
  _count?: {
    members: number
    messages: number
  }
}

export default function CommunityPage() {
  const router = useRouter()
  const [createOpen, setCreateOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [newDescription, setNewDescription] = useState('')
  const [newType, setNewType] = useState<'group' | 'private'>('group')
  const [invitations, setInvitations] = useState<Array<{ id: string; community: { id: string; name: string }; inviterName: string; createdAt: string }>>([])
  const [invitationBusy, setInvitationBusy] = useState<string | null>(null)
  const [createError, setCreateError] = useState('')
  const [communities, setCommunities] = useState<Community[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function loadCommunities() {
    setLoading(true)
    setError('')

    try {
      const response = await fetch('/api/community', {
        cache: 'no-store',
      })
      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Komunitas gagal dimuat.')
      }

      setCommunities(data.communities || [])
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Tidak dapat memuat komunitas.'
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadCommunities()
    loadInvitations()
  }, [])

  async function loadInvitations() {
    try {
      const response = await fetch('/api/community/invitations', { cache: 'no-store' })
      const data = await response.json()
      if (response.ok && data.success) setInvitations(data.invitations || [])
    } catch (cause) {
      console.error('COMMUNITY INVITATIONS LOAD ERROR:', cause)
    }
  }

  async function respondToInvitation(id: string, accept: boolean) {
    if (invitationBusy) return
    setInvitationBusy(id)
    try {
      const response = await fetch('/api/community/invitations/' + encodeURIComponent(id), { method: accept ? 'POST' : 'DELETE' })
      const data = await response.json()
      if (!response.ok || !data.success) throw new Error(data.message || 'Undangan gagal diproses.')
      setInvitations(current => current.filter(item => item.id !== id))
      if (accept) router.push('/community/chat?communityId=' + encodeURIComponent(invitations.find(item => item.id === id)?.community.id || ''))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Undangan gagal diproses.')
    } finally {
      setInvitationBusy(null)
    }
  }

  async function createCommunity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (creating) return

    setCreating(true)
    setCreateError('')

    try {
      const response = await fetch('/api/community', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          description: newDescription.trim() || undefined,
          type: newType,
        }),
      })
      const data = await response.json()

      if (!response.ok || !data.success || !data.community?.id) {
        throw new Error(data.message || 'Komunitas gagal dibuat.')
      }

      router.push(`/community/chat?communityId=${encodeURIComponent(data.community.id)}`)
    } catch (cause) {
      setCreateError(
        cause instanceof Error ? cause.message : 'Komunitas gagal dibuat.'
      )
    } finally {
      setCreating(false)
    }
  }

  const globalRoom = communities.find(
    item => item.type?.toLowerCase() === 'global'
  )

  const groupRooms = communities.filter(
    item => item.type?.toLowerCase() !== 'global'
  )

  return (
    <main className="min-h-screen bg-[#241d27] px-3 py-4 text-white sm:px-5 sm:py-6">
      <div className="mx-auto max-w-6xl">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-[#e7a9c6]">
              Ellaria Social
            </p>
            <h1 className="mt-2 font-[Cambria,Georgia,serif] text-xl font-bold tracking-tight sm:text-2xl">
              Community
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-[#c9aebb]">
              Ruang untuk berdiskusi, berbagi rekomendasi, dan bertemu
              dengan sesama pembaca Ellaria.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCreateError('')
                setCreateOpen(value => !value)
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-[#e7a9c6] px-3 py-2.5 text-xs font-semibold text-[#241d27] transition hover:bg-[#f3c1d7]"
            >
              <Plus className="h-4 w-4" />
              Buat komunitas
            </button>
            <button
              type="button"
              onClick={loadCommunities}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl border border-[#d9a0bd]/15 bg-[#382c39]/70 px-3 py-2.5 text-xs text-[#f3dce8] transition hover:bg-[#382c39] disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              Perbarui
            </button>
          </div>
        </header>

        {invitations.length > 0 && (
          <section className="mb-4 rounded-xl border border-[#d9a0bd]/20 bg-[#241d27]/75 p-3 sm:p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-white">Undangan komunitas</h2>
                <p className="mt-1 text-xs text-[#c9aebb]">Kamu menerima undangan untuk bergabung.</p>
              </div>
              <span className="rounded-full bg-[#d9a0bd]/15 px-2.5 py-1 text-[10px] text-[#f3dce8]">{invitations.length}</span>
            </div>
            <div className="space-y-2">
              {invitations.map(invitation => (
                <div key={invitation.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#1b141d]/45 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">{invitation.community.name}</p>
                    <p className="mt-1 text-[11px] text-[#c9aebb]">Diundang oleh {invitation.inviterName}</p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button type="button" disabled={invitationBusy === invitation.id} onClick={() => respondToInvitation(invitation.id, false)} className="rounded-lg border border-white/10 px-3 py-2 text-[11px] text-white/60 disabled:opacity-50">Tolak</button>
                    <button type="button" disabled={invitationBusy === invitation.id} onClick={() => respondToInvitation(invitation.id, true)} className="rounded-lg bg-[#e7a9c6] px-3 py-2 text-[11px] font-semibold text-[#241d27] disabled:opacity-50">{invitationBusy === invitation.id ? 'Memproses...' : 'Terima'}</button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {createOpen && (
          <section className="mb-6 rounded-2xl border border-[#d9a0bd]/20 bg-[#302331]/80 p-4 shadow-xl backdrop-blur-xl sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">Buat komunitas baru</h2>
                <p className="mt-1 text-xs text-[#c9aebb]">Pilih publik agar dapat ditemukan, atau privat untuk anggota undangan saja.</p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Tutup formulir"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 text-white/60 transition hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={createCommunity} className="space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-[#f3dce8]">Nama komunitas</span>
                <input
                  value={newName}
                  onChange={event => setNewName(event.target.value)}
                  required
                  minLength={2}
                  maxLength={50}
                  placeholder="Contoh: Pecinta Fantasy"
                  className="w-full rounded-xl border border-white/10 bg-[#1b141d]/70 px-3 py-3 text-sm text-white outline-none transition placeholder:text-white/30 focus:border-[#d9a0bd]/50"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-[#f3dce8]">Jenis komunitas</span>
                <select
                  value={newType}
                  onChange={event => setNewType(event.target.value as 'group' | 'private')}
                  className="w-full rounded-xl border border-white/10 bg-[#1b141d]/70 px-3 py-3 text-sm text-white outline-none focus:border-[#d9a0bd]/50"
                >
                  <option value="group">Publik — dapat ditemukan pengguna</option>
                  <option value="private">Privat — hanya melalui undangan</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-[#f3dce8]">Deskripsi (opsional)</span>
                <textarea
                  value={newDescription}
                  onChange={event => setNewDescription(event.target.value)}
                  maxLength={500}
                  rows={3}
                  placeholder="Jelaskan topik komunitas ini..."
                  className="w-full resize-y rounded-xl border border-white/10 bg-[#1b141d]/70 px-3 py-3 text-sm text-white outline-none transition placeholder:text-white/30 focus:border-[#d9a0bd]/50"
                />
              </label>
              {createError && (
                <p role="alert" className="rounded-xl border border-red-300/15 bg-red-300/[0.06] px-3 py-2 text-xs text-red-200">{createError}</p>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-white/10 px-4 py-2.5 text-xs text-white/65 transition hover:bg-white/[0.06]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={creating || newName.trim().length < 2}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#e7a9c6] px-4 py-2.5 text-xs font-semibold text-[#241d27] transition hover:bg-[#f3c1d7] disabled:opacity-50"
                >
                  {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                  {creating ? 'Membuat...' : 'Buat komunitas'}
                </button>
              </div>
            </form>
          </section>
        )}

        <section className="relative overflow-hidden rounded-3xl border border-[#d9a0bd]/20 bg-gradient-to-br from-[#4b3947]/90 via-[#302331]/90 to-[#241d27]/95 p-5 shadow-[0_18px_60px_rgba(0,0,0,0.22)] backdrop-blur-2xl sm:p-7">
          <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-[#e7a9c6]/10 blur-3xl" />

          <div className="relative">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#f3c1d7]/20 bg-[#d9a0bd]/10 text-[#f3dce8]">
                  <MessagesSquare className="h-6 w-6" />
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#e7a9c6]">
                    Ruang publik
                  </span>
                  <h2 className="mt-0.5 font-[Cambria,Georgia,serif] text-xl font-bold">
                    Global Chat
                  </h2>
                </div>
              </div>

              <span className="inline-flex items-center gap-2 rounded-full border border-[#d9a0bd]/15 bg-[#d9a0bd]/10 px-3 py-1.5 text-[10px] text-[#f3dce8]">
                <Globe className="h-3.5 w-3.5" />
                Terbuka untuk pengguna
              </span>
            </div>

            <p className="mt-5 max-w-2xl text-sm leading-6 text-[#c9aebb]">
              Ngobrol bersama komunitas Ellaria, membahas series favorit,
              berbagi rekomendasi, dan menyapa pembaca lainnya.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-5 border-t border-white/[0.08] pt-5">
              <div className="flex items-center gap-2 text-xs text-[#c9aebb]">
                <Users className="h-4 w-4 text-[#e7a9c6]" />
                <span>
                  {loading ? 'Memuat...' : `${globalRoom?._count?.members ?? 0} anggota`}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-[#c9aebb]">
                <MessageSquare className="h-4 w-4 text-[#e7a9c6]" />
                <span>
                  {loading ? 'Memuat...' : `${globalRoom?._count?.messages ?? 0} pesan`}
                </span>
              </div>

              <Link
                href="/community/chat"
                className="ml-auto inline-flex items-center gap-2 rounded-xl border border-[#f3c1d7]/20 bg-[#e7a9c6] px-5 py-3 text-xs font-bold text-[#241d27] transition hover:bg-[#f3c1d7]"
              >
                Buka Global Chat
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            {!loading && !globalRoom && (
              <p className="mt-4 rounded-xl border border-amber-300/15 bg-amber-200/[0.06] px-3 py-2 text-xs text-amber-100/80">
                Global Chat belum disiapkan. Admin atau Founder perlu
                membuat ruang bertipe global terlebih dahulu.
              </p>
            )}
          </div>
        </section>

        <section className="mt-6 grid gap-4 sm:grid-cols-2">
          <Link
            href="/new-update"
            className="group rounded-2xl border border-[#d9a0bd]/15 bg-[#302331]/75 p-5 transition hover:border-[#d9a0bd]/35 hover:bg-[#302331]"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#d9a0bd]/15 bg-[#d9a0bd]/10 text-[#f3dce8]">
              <Send className="h-5 w-5" />
            </div>
            <h2 className="mt-4 font-semibold">Update Terbaru</h2>
            <p className="mt-2 text-xs leading-5 text-[#c9aebb]">
              Lihat chapter dan karya yang baru diperbarui di Ellaria.
            </p>
            <span className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-[#f3dce8]">
              Lihat update <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </Link>

          <Link
            href="/search?type=series"
            className="group rounded-2xl border border-[#d9a0bd]/15 bg-[#302331]/75 p-5 transition hover:border-[#d9a0bd]/35 hover:bg-[#302331]"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#d9a0bd]/15 bg-[#d9a0bd]/10 text-[#f3dce8]">
              <BookOpen className="h-5 w-5" />
            </div>
            <h2 className="mt-4 font-semibold">Jelajahi Series</h2>
            <p className="mt-2 text-xs leading-5 text-[#c9aebb]">
              Temukan bacaan baru dan cari series yang ingin kamu ikuti.
            </p>
            <span className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-[#f3dce8]">
              Cari series <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </Link>
        </section>

        <section className="mt-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-[Cambria,Georgia,serif] text-lg font-bold">Komunitas lainnya</h2>
              <p className="mt-1 text-xs text-[#a995a5]">
                Ruang komunitas yang tersedia di Ellaria.
              </p>
            </div>
            <ShieldCheck className="h-5 w-5 text-[#e7a9c6]" />
          </div>

          {error ? (
            <div className="rounded-2xl border border-red-300/15 bg-red-300/[0.05] p-4 text-sm text-red-200/80">
              {error}
            </div>
          ) : loading ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-[#d9a0bd]/10 bg-[#302331]/50 py-10 text-xs text-[#c9aebb]">
              <Loader2 className="h-4 w-4 animate-spin" />
              Memuat komunitas...
            </div>
          ) : groupRooms.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#d9a0bd]/20 bg-[#302331]/35 px-5 py-10 text-center">
              <Users className="mx-auto h-8 w-8 text-[#b98da7]" />
              <h3 className="mt-3 text-sm font-semibold text-[#f3dce8]">
                Belum ada komunitas lainnya
              </h3>
              <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-[#a995a5]">
                Komunitas yang sudah dibuat akan muncul di sini.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {groupRooms.map(room => (
                <Link
                  key={room.id}
                  href={`/community/chat?communityId=${encodeURIComponent(room.id)}`}
                  className="block rounded-2xl border border-[#d9a0bd]/15 bg-[#302331]/65 p-4 transition hover:border-[#d9a0bd]/35 hover:bg-[#302331] focus:outline-none focus:ring-2 focus:ring-[#d9a0bd]/40"
                  aria-label={`Buka komunitas ${room.name}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-[#f3dce8]">
                        {room.name}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-xs leading-5 text-[#a995a5]">
                        {room.description || 'Komunitas Ellaria'}
                      </p>
                    </div>
                    <Users className="h-5 w-5 shrink-0 text-[#d9a0bd]" />
                  </div>
                  <div className="mt-4 flex items-center gap-4 text-[10px] text-[#c9aebb]">
                    <span>{room._count?.members ?? 0} anggota</span>
                    <span>{room._count?.messages ?? 0} pesan</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <footer className="mt-8 border-t border-[#d9a0bd]/10 pt-4 text-center text-[10px] text-[#8e7788]">
          Ellaria Community · Ruang aman untuk berbagi dan berdiskusi
        </footer>
      </div>
    </main>
  )
}
    
