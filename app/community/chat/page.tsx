
'use client'

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import {
  ArrowLeft,
  Loader2,
  MessageCircle,
  Send,
  Users,
  RefreshCw,
  Sticker,
  X,
  ShieldCheck,
  Settings2,
  UserPlus,
  Crown,
  Trash2,
} from 'lucide-react'
import Link from 'next/link'
import StickerPicker from '@/components/community/StickerPicker'
import StickerMessage, { getStickerId } from '@/components/community/StickerMessage'

type ChatUser = {
  id: string
  displayName?: string | null
  username: string
  avatar?: string | null
  frames?: Array<{ frame: { image?: string | null; name?: string } }>
  chatBubbles?: Array<{ bubble: { style: string } }>
  role?: string
  level?: number
}

type ChatMessage = {
  id: string
  content: string
  createdAt: string
  user: ChatUser
  replyTo?: {
    id: string
    content: string
    user: {
      displayName?: string | null
      username: string
    }
  } | null
}

type Community = {
  id: string
  name: string
  type: string
  currentUserRole?: string | null
  _count?: {
    members: number
    messages: number
  }
}

function nameOf(user: ChatUser) {
  return user.displayName?.trim() || user.username
}

function timeOf(value: string) {
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function dateKey(value: string) {
  const date = new Date(value)
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

function dateLabel(value: string) {
  const date = new Date(value)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)

  if (dateKey(value) === dateKey(today.toISOString())) return 'Hari ini'
  if (dateKey(value) === dateKey(yesterday.toISOString())) return 'Kemarin'

  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

function messagePreview(content: string) {
  const stickerId = getStickerId(content)
  if (!stickerId) return content

  const labels: Record<string, string> = {
    hello: 'Sticker: Halo',
    thanks: 'Sticker: Terima kasih',
    sorry: 'Sticker: Maaf',
    love: 'Sticker: Suka',
    laugh: 'Sticker: Lucu',
    wow: 'Sticker: Terkejut',
    sad: 'Sticker: Sedih',
    congrats: 'Sticker: Selamat',
  }

  return labels[stickerId] || 'Sticker'
}

export default function GlobalChatPage() {
  const { data: session, status } = useSession()

  const [community, setCommunity] = useState<Community | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [hasOlderMessages, setHasOlderMessages] = useState(false)
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false)
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null)
  const [showStickers, setShowStickers] = useState(false)
  const [manageOpen, setManageOpen] = useState(false)
  const [members, setMembers] = useState<Array<{ id: string; userId: string; role: string; user: { id: string; username: string; displayName?: string | null; avatar?: string | null } }>>([])
  const [memberUsername, setMemberUsername] = useState('')
  const [memberActionBusy, setMemberActionBusy] = useState(false)
  const [memberMessage, setMemberMessage] = useState('')

  const scrollRef = useRef<HTMLDivElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const shouldStickRef = useRef(true)
  const firstLoadRef = useRef(true)

  const loadMessages = useCallback(async (
    communityId: string,
    showLoading = false
  ) => {
    if (showLoading) setLoading(true)

    try {
      const response = await fetch(
        `/api/community/${encodeURIComponent(communityId)}/messages?limit=100`,
        { cache: 'no-store' }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Pesan gagal dimuat.')
      }

      const incoming = (data.messages || []) as ChatMessage[]

      if (showLoading) {
        setMessages(incoming)
        setHasOlderMessages(Boolean(data.hasMore))
      } else {
        setMessages(current => {
          const merged = new Map<string, ChatMessage>()
          for (const message of current) merged.set(message.id, message)
          for (const message of incoming) merged.set(message.id, message)
          return Array.from(merged.values()).sort((a, b) => {
            const timeDifference = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
            return timeDifference || a.id.localeCompare(b.id)
          })
        })
        if (data.hasMore) setHasOlderMessages(true)
      }
      setError('')
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Tidak dapat memuat pesan.'
      )
    } finally {
      if (showLoading) setLoading(false)
    }
  }, [])

  const loadOlderMessages = useCallback(async () => {
    if (!community?.id || !messages.length || !hasOlderMessages || loadingOlderMessages) return

    setLoadingOlderMessages(true)
    const container = scrollRef.current
    const previousHeight = container?.scrollHeight ?? 0

    try {
      const before = encodeURIComponent(messages[0].id)
      const response = await fetch(
        `/api/community/${encodeURIComponent(community.id)}/messages?limit=100&before=${before}`,
        { cache: 'no-store' }
      )
      const data = await response.json()
      if (!response.ok || !data.success) throw new Error(data.message || 'Pesan lama gagal dimuat.')

      if (Array.isArray(data.messages) && data.messages.length) {
        shouldStickRef.current = false
        setMessages(current => {
          const known = new Set(current.map(message => message.id))
          const older = data.messages.filter((message: ChatMessage) => !known.has(message.id))
          return [...older, ...current]
        })
        requestAnimationFrame(() => {
          if (container) container.scrollTop = container.scrollHeight - previousHeight
        })
      }
      setHasOlderMessages(Boolean(data.hasMore))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Pesan lama gagal dimuat.')
    } finally {
      setLoadingOlderMessages(false)
    }
  }, [community?.id, messages, hasOlderMessages, loadingOlderMessages])

  useEffect(() => {
    if (status === 'loading') return

    if (status === 'unauthenticated') {
      setLoading(false)
      return
    }

    let cancelled = false

    async function initialize() {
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

        const requestedCommunityId = new URLSearchParams(window.location.search).get('communityId')
        const availableCommunities = (data.communities || []) as Community[]
        const selectedCommunity = requestedCommunityId
          ? availableCommunities.find(item => item.id === requestedCommunityId)
          : availableCommunities.find(item => item.type?.toLowerCase() === 'global')

        if (!selectedCommunity) {
          throw new Error(requestedCommunityId
            ? 'Komunitas tidak ditemukan atau kamu belum menjadi anggotanya.'
            : 'Ruang Global Chat belum tersedia.')
        }

        const joinResponse = await fetch('/api/community/join', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ communityId: selectedCommunity.id }),
        })

        const joinData = await joinResponse.json()

        if (!joinResponse.ok || !joinData.success) {
          throw new Error(joinData.message || 'Gagal membuka komunitas.')
        }

        if (cancelled) return

        setCommunity(selectedCommunity)
        await loadMessages(selectedCommunity.id, true)
      } catch (cause) {
        if (!cancelled) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'Komunitas gagal dibuka.'
          )
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    initialize()

    return () => {
      cancelled = true
    }
  }, [status, loadMessages])

  useEffect(() => {
    if (!community?.id) return

    const interval = window.setInterval(() => {
      loadMessages(community.id)
    }, 8000)

    return () => window.clearInterval(interval)
  }, [community?.id, loadMessages])

  useEffect(() => {
    if (!messages.length) return

    if (firstLoadRef.current || shouldStickRef.current) {
      bottomRef.current?.scrollIntoView({
        behavior: firstLoadRef.current ? 'instant' : 'smooth',
      })
      firstLoadRef.current = false
    }
  }, [messages])

  function handleScroll() {
    const element = scrollRef.current
    if (!element) return

    const distance =
      element.scrollHeight - element.scrollTop - element.clientHeight

    shouldStickRef.current = distance < 140
  }

  async function submitContent(payload: {
    content?: string
    stickerId?: string
  }) {
    if (!community || sending) return

    setSending(true)
    setError('')

    try {
      const response = await fetch(
        `/api/community/${encodeURIComponent(community.id)}/messages`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            ...(replyTo ? { replyToId: replyTo.id } : {}),
          }),
        }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Pesan gagal dikirim.')
      }

      shouldStickRef.current = true
      setContent('')
      setReplyTo(null)
      setShowStickers(false)

      await loadMessages(community.id)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Pesan gagal dikirim. Coba lagi.'
      )
    } finally {
      setSending(false)
    }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const trimmed = content.trim()
    if (!trimmed) return

    await submitContent({ content: trimmed })
  }

  async function sendSticker(stickerId: string) {
    await submitContent({ stickerId })
  }

  async function loadMembers() {
    if (!community?.id || community.currentUserRole !== 'OWNER') return
    setMemberActionBusy(true)
    setMemberMessage('')
    try {
      const response = await fetch('/api/community/' + encodeURIComponent(community.id) + '/members', { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok || !data.success) throw new Error(data.message || 'Daftar anggota gagal dimuat.')
      setMembers(data.members || [])
    } catch (cause) {
      setMemberMessage(cause instanceof Error ? cause.message : 'Daftar anggota gagal dimuat.')
    } finally {
      setMemberActionBusy(false)
    }
  }

  async function inviteMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!community?.id || !memberUsername.trim() || memberActionBusy) return
    setMemberActionBusy(true)
    setMemberMessage('')
    try {
      const response = await fetch('/api/community/' + encodeURIComponent(community.id) + '/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: memberUsername.trim() }),
      })
      const data = await response.json()
      if (!response.ok || !data.success) throw new Error(data.message || 'Undangan gagal dikirim.')
      setMemberMessage(data.message || 'Undangan terkirim.')
      setMemberUsername('')
    } catch (cause) {
      setMemberMessage(cause instanceof Error ? cause.message : 'Undangan gagal dikirim.')
    } finally {
      setMemberActionBusy(false)
    }
  }

  async function manageMemberAction(method: 'PATCH' | 'DELETE', userId: string) {
    if (!community?.id || memberActionBusy) return
    const prompt = method === 'PATCH'
      ? 'Pindahkan kepemilikan komunitas kepada anggota ini? Kamu akan menjadi anggota biasa.'
      : 'Keluarkan anggota ini dari komunitas?'
    if (!window.confirm(prompt)) return
    setMemberActionBusy(true)
    setMemberMessage('')
    try {
      const response = await fetch('/api/community/' + encodeURIComponent(community.id) + '/members' + (method === 'DELETE' ? '?userId=' + encodeURIComponent(userId) : ''), {
        method,
        ...(method === 'PATCH' ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId }) } : {}),
      })
      const data = await response.json()
      if (!response.ok || !data.success) throw new Error(data.message || 'Perubahan anggota gagal.')
      if (method === 'PATCH') {
        setCommunity(current => current ? { ...current, currentUserRole: 'MEMBER' } : current)
        setManageOpen(false)
      } else {
        setMembers(current => current.filter(member => member.userId !== userId))
      }
      setMemberMessage(data.message || 'Perubahan berhasil.')
    } catch (cause) {
      setMemberMessage(cause instanceof Error ? cause.message : 'Perubahan anggota gagal.')
    } finally {
      setMemberActionBusy(false)
    }
  }

  if (status === 'loading' || (loading && status === 'authenticated')) {
    return (
      <main className="fixed inset-0 z-[120] flex items-center justify-center bg-[#081522] text-white">
        <div className="flex items-center gap-3 text-sm text-white/55">
          <Loader2 className="h-5 w-5 animate-spin text-[#8eb8d7]" />
          Membuka komunitas...
        </div>
      </main>
    )
  }

  if (status === 'unauthenticated') {
    return (
      <main className="fixed inset-0 z-[120] flex items-center justify-center bg-[#081522] px-4 text-white">
        <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#102338]/90 p-7 text-center backdrop-blur-xl">
          <MessageCircle className="mx-auto h-9 w-9 text-[#8eb8d7]" />
          <h1 className="mt-4 text-xl font-bold">Global Chat</h1>
          <p className="mt-2 text-sm text-white/50">
            Login terlebih dahulu untuk bergabung dalam percakapan Ellaria.
          </p>
          <Link
            href="/login"
            className="mt-5 inline-flex rounded-xl bg-[#8eb8d7] px-5 py-3 text-sm font-semibold text-[#081522]"
          >
            Login
          </Link>
        </div>
      </main>
    )
  }

  return (
    <main className="fixed inset-0 z-[120] flex h-[100dvh] flex-col overflow-hidden bg-[#081522] text-white">
      <header className="relative z-10 flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] bg-[#0c1b2b]/95 px-3 pb-3 pt-[calc(12px+env(safe-area-inset-top))] shadow-lg backdrop-blur-2xl sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/chat"
            aria-label="Kembali ke daftar Chat"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-white/70 transition hover:bg-white/[0.08]"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>

          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#8eb8d7]/30 bg-[#8eb8d7]/10 text-[#a9cce5]">
            <MessageCircle className="h-5 w-5" />
            <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-[#0c1b2b] bg-emerald-400" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="truncate text-sm font-bold text-white sm:text-base">
                {community?.name || 'Global Chat'}
              </h1>
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#8eb8d7]" />
            </div>
            <p className="text-[11px] text-white/40">
              {community?._count?.members ?? '—'} anggota · {community?.type?.toLowerCase() === 'global' ? 'Ruang publik Ellaria' : 'Komunitas Ellaria'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {community?.currentUserRole === 'OWNER' && (
            <button type="button" onClick={() => {
              const next = !manageOpen
              setManageOpen(next)
              if (next) void loadMembers()
            }} aria-label="Kelola anggota komunitas" aria-expanded={manageOpen} className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#8eb8d7]/20 bg-[#8eb8d7]/[0.08] text-[#a9cce5] transition hover:bg-[#8eb8d7]/15">
              <Settings2 className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => community && loadMessages(community.id, true)}
            aria-label="Muat ulang pesan"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-white/55 transition hover:bg-white/[0.08] hover:text-[#a9cce5]"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </header>

      {manageOpen && community?.currentUserRole === 'OWNER' && (
        <section className="z-10 max-h-[42vh] shrink-0 overflow-y-auto border-b border-white/10 bg-[#102338] px-4 py-3 sm:px-6">
          <div className="mx-auto max-w-3xl">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-white">Kelola anggota</h2>
                <p className="mt-1 text-[10px] text-white/40">Undangan dikirim ke notifikasi pengguna. Transfer kepemilikan bersifat permanen.</p>
              </div>
              <button type="button" onClick={() => setManageOpen(false)} aria-label="Tutup pengelolaan anggota" className="rounded-lg p-2 text-white/50 hover:bg-white/5"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={inviteMember} className="mb-3 flex gap-2">
              <input value={memberUsername} onChange={event => setMemberUsername(event.target.value)} maxLength={30} placeholder="Username yang akan diundang" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#081522] px-3 py-2.5 text-xs text-white outline-none placeholder:text-white/30" />
              <button type="submit" disabled={!memberUsername.trim() || memberActionBusy} className="inline-flex items-center gap-1.5 rounded-xl bg-[#a7d3f0] px-3 py-2.5 text-xs font-semibold text-[#102337] disabled:opacity-50"><UserPlus className="h-3.5 w-3.5" /> Undang</button>
            </form>
            {memberMessage && <p role="status" className="mb-3 rounded-lg bg-white/[0.05] px-3 py-2 text-[11px] text-[#b9d8ed]">{memberMessage}</p>}
            <div className="space-y-2">
              {members.map(member => (
                <div key={member.id} className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-white">{member.user.displayName?.trim() || member.user.username}</p>
                    <p className="text-[10px] text-white/40">@{member.user.username} · {member.role === 'OWNER' ? 'Pemilik' : 'Anggota'}</p>
                  </div>
                  {member.role !== 'OWNER' && (
                    <>
                      <button type="button" disabled={memberActionBusy} onClick={() => manageMemberAction('PATCH', member.userId)} title="Pindahkan kepemilikan" className="rounded-lg border border-[#8eb8d7]/20 p-2 text-[#a9cce5] disabled:opacity-40"><Crown className="h-3.5 w-3.5" /></button>
                      <button type="button" disabled={memberActionBusy} onClick={() => manageMemberAction('DELETE', member.userId)} title="Keluarkan anggota" className="rounded-lg border border-red-300/15 p-2 text-red-200/70 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5" /></button>
                    </>
                  )}
                </div>
              ))}
              {members.length === 0 && <p className="py-3 text-center text-xs text-white/40">Belum ada anggota.</p>}
            </div>
          </div>
        </section>
      )}

      <section
        ref={scrollRef}
        onScroll={handleScroll}
        className="relative flex-1 overflow-y-auto overscroll-contain bg-[radial-gradient(ellipse_at_top,rgba(77,125,160,0.12),transparent_55%)] px-3 py-5 sm:px-6"
      >
        <div className="mx-auto max-w-3xl">
          {hasOlderMessages && (
            <div className="mb-5 flex justify-center">
              <button
                type="button"
                onClick={loadOlderMessages}
                disabled={loadingOlderMessages}
                className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-medium text-white/65 transition hover:bg-white/[0.08] disabled:opacity-50"
              >
                {loadingOlderMessages && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {loadingOlderMessages ? 'Memuat pesan lama...' : 'Muat pesan sebelumnya'}
              </button>
            </div>
          )}
          <div className="mb-6 flex justify-center">
            <div className="rounded-full border border-[#8eb8d7]/10 bg-[#8eb8d7]/[0.06] px-3 py-1.5 text-[10px] text-[#a9cce5]/65">
              Selamat datang di Global Chat Ellaria
            </div>
          </div>

          {!community ? (
            <div className="flex min-h-48 flex-col items-center justify-center text-center">
              <MessageCircle className="h-8 w-8 text-[#8eb8d7]/60" />
              <p className="mt-3 max-w-sm text-sm text-white/55">
                {error || 'Global Chat belum tersedia.'}
              </p>
            </div>
          ) : messages.length === 0 ? (
            <div className="flex min-h-64 flex-col items-center justify-center text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#8eb8d7]/15 bg-[#8eb8d7]/[0.07] text-[#8eb8d7]">
                <MessageCircle className="h-6 w-6" />
              </div>
              <p className="mt-4 text-sm font-semibold text-white/75">
                Belum ada percakapan
              </p>
              <p className="mt-1 text-xs text-white/35">
                Jadilah yang pertama menyapa komunitas.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {messages.map((message, index) => {
                const own = message.user.id === session?.user?.id
                const stickerId = getStickerId(message.content)
                const previous = messages[index - 1]
                const showDate =
                  !previous ||
                  dateKey(previous.createdAt) !== dateKey(message.createdAt)

                const sameSender =
                  previous &&
                  previous.user.id === message.user.id &&
                  dateKey(previous.createdAt) === dateKey(message.createdAt)

                return (
                  <div key={message.id}>
                    {showDate && (
                      <div className="my-5 flex justify-center">
                        <span className="rounded-full border border-white/[0.07] bg-[#14283b]/80 px-3 py-1 text-[10px] font-medium text-white/40">
                          {dateLabel(message.createdAt)}
                        </span>
                      </div>
                    )}

                    <article
                      className={`flex items-end gap-2 ${
                        own ? 'flex-row-reverse' : 'flex-row'
                      } ${sameSender ? 'mt-1' : 'mt-3'}`}
                    >
                      <Link href={`/profile/${encodeURIComponent(message.user.username)}`} aria-label={`Profil ${nameOf(message.user)}`} className={`relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#8eb8d7]/20 bg-[#8eb8d7]/10 text-xs font-bold text-[#c3dced] ${sameSender ? 'invisible' : ''}`}>
                        {message.user.avatar ? <img src={message.user.avatar} alt="" className="h-full w-full object-cover" /> : nameOf(message.user).slice(0, 1).toUpperCase()}
                        {message.user.frames?.[0]?.frame?.image && <img src={message.user.frames[0].frame.image} alt={message.user.frames[0].frame.name || 'Avatar frame'} className="pointer-events-none absolute inset-0 h-full w-full object-contain" />}
                      </Link>

                      <div className={`min-w-0 max-w-[84%] sm:max-w-[72%] ${
                        own ? 'items-end' : 'items-start'
                      } flex flex-col`}>
                        {!sameSender && (
                          <div className={`mb-1 flex items-center gap-2 px-1 ${own ? 'justify-end' : 'justify-start'}`}>
                            <Link href={`/profile/${encodeURIComponent(message.user.username)}`} className="text-[11px] font-semibold text-[#a9cce5] hover:underline">{nameOf(message.user)}</Link>
                            <span className="text-[10px] text-white/25">@{message.user.username}</span>
                          </div>
                        )}

                        <div
                          className={`rounded-[18px] border px-3.5 py-2.5 ${message.user.chatBubbles?.[0]?.bubble?.style ? `chat-bubble--${message.user.chatBubbles[0].bubble.style}` : ""} ${
                            own
                              ? 'rounded-br-md border-[#8eb8d7]/20 bg-gradient-to-br from-[#345775]/55 to-[#203b53]/65'
                              : 'rounded-bl-md border-white/[0.08] bg-[#14283b]/90'
                          }`}
                        >
                          {message.replyTo && (
                            <div className="mb-2 rounded-lg border-l-2 border-[#8eb8d7]/60 bg-black/15 px-2.5 py-1.5">
                              <p className="text-[10px] font-semibold text-[#a9cce5]/80">
                                {message.replyTo.user.displayName?.trim() ||
                                  message.replyTo.user.username}
                              </p>
                              <p className="mt-0.5 line-clamp-2 text-[10px] text-white/45">
                                {messagePreview(message.replyTo.content)}
                              </p>
                            </div>
                          )}

                          {stickerId ? (
                            <StickerMessage stickerId={stickerId} />
                          ) : (
                            <p className="whitespace-pre-wrap break-words text-[13px] leading-[1.55] text-white/90">
                              {message.content}
                            </p>
                          )}

                          <div className={`mt-1 flex items-center justify-end gap-1.5 ${
                            own ? 'text-[#c2d9e9]/45' : 'text-white/30'
                          }`}>
                            <span className="text-[9px]">
                              {timeOf(message.createdAt)}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setReplyTo(message)}
                          className={`mt-1 px-1 text-[10px] text-white/30 transition hover:text-[#a9cce5] ${
                            own ? 'self-end' : 'self-start'
                          }`}
                        >
                          Balas
                        </button>
                      </div>
                    </article>
                  </div>
                )
              })}
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </section>

      {error && (
        <div className="shrink-0 border-t border-red-300/10 bg-red-300/[0.05] px-4 py-2 text-center text-xs text-red-200/80">
          {error}
        </div>
      )}

      <footer className="z-10 shrink-0 border-t border-white/[0.08] bg-[#0c1b2b]/95 px-3 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 backdrop-blur-2xl sm:px-5">
        <div className="mx-auto max-w-3xl">
          {replyTo && (
            <div className="mb-2 flex items-center gap-3 rounded-xl border border-[#8eb8d7]/15 bg-[#8eb8d7]/[0.07] px-3 py-2">
              <div className="min-w-0 flex-1 border-l-2 border-[#8eb8d7]/60 pl-2">
                <p className="text-[10px] font-semibold text-[#a9cce5]">
                  Membalas {nameOf(replyTo.user)}
                </p>
                <p className="truncate text-[10px] text-white/40">
                  {messagePreview(replyTo.content)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                aria-label="Batalkan balasan"
                className="rounded-lg p-1.5 text-white/40 hover:bg-white/5 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {showStickers && (
            <div className="mb-3 rounded-2xl border border-white/10 bg-[#102338] p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-white/65">
                  Pilih sticker
                </span>
                <button
                  type="button"
                  onClick={() => setShowStickers(false)}
                  aria-label="Tutup sticker"
                  className="rounded-lg p-1 text-white/40 hover:bg-white/5 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <StickerPicker
                onSelect={sendSticker}
                disabled={!community || sending}
              />
            </div>
          )}

          <form onSubmit={sendMessage} className="flex items-end gap-2">
            <button
              type="button"
              disabled={!community || sending}
              onClick={() => setShowStickers(value => !value)}
              aria-label="Pilih sticker"
              aria-expanded={showStickers}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border transition disabled:opacity-40 ${
                showStickers
                  ? 'border-[#8eb8d7]/40 bg-[#8eb8d7]/20 text-[#a9cce5]'
                  : 'border-white/10 bg-white/[0.04] text-white/55 hover:bg-white/[0.08]'
              }`}
            >
              <Sticker className="h-5 w-5" />
            </button>

            <textarea
              value={content}
              onChange={event => setContent(event.target.value)}
              maxLength={3000}
              rows={1}
              placeholder="Tulis pesan..."
              disabled={!community || sending}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  event.currentTarget.form?.requestSubmit()
                }
              }}
              className="max-h-28 min-h-11 flex-1 resize-none rounded-2xl border border-white/10 bg-white/[0.045] px-4 py-3 text-[13px] text-white outline-none placeholder:text-white/25 focus:border-[#8eb8d7]/40 disabled:opacity-40"
            />

            <button
              type="submit"
              disabled={!community || !content.trim() || sending}
              aria-label="Kirim pesan"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#8eb8d7] text-[#081522] transition hover:bg-[#b3d2e7] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </button>
          </form>
          <p className="mt-2 text-center text-[9px] text-white/25">
            Enter untuk mengirim · Shift + Enter untuk baris baru
          </p>
        </div>
      </footer>
    </main>
  )
}
    
