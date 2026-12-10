'use client'

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { ArrowLeft, Loader2, MessageCircle, Send, Users, RefreshCw } from 'lucide-react'
import Link from 'next/link'

type ChatUser = {
  id: string
  displayName?: string | null
  username: string
  avatar?: string | null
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

export default function GlobalChatPage() {
  const { data: session, status } = useSession()
  const [community, setCommunity] = useState<Community | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  const loadMessages = useCallback(async (communityId: string, showLoading = false) => {
    if (showLoading) setLoading(true)
    try {
      const response = await fetch(`/api/community/${encodeURIComponent(communityId)}/messages?limit=100`, {
        cache: 'no-store',
      })
      const data = await response.json()
      if (response.ok && data.success) {
        setMessages(data.messages || [])
        setError('')
      } else {
        setError(data.message || 'Pesan gagal dimuat.')
      }
    } catch {
      setError('Tidak dapat memuat pesan. Periksa koneksi internet.')
    } finally {
      if (showLoading) setLoading(false)
    }
  }, [])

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
        const response = await fetch('/api/community', { cache: 'no-store' })
        const data = await response.json()
        if (!response.ok || !data.success) throw new Error(data.message || 'Daftar komunitas gagal dimuat.')

        const globalRoom = (data.communities || []).find((item: Community) => item.type?.toLowerCase() === 'global')
        if (!globalRoom) {
          if (!cancelled) {
            setCommunity(null)
            setError('Ruang Global Chat belum dibuat. Admin perlu menyiapkan satu komunitas dengan tipe global terlebih dahulu.')
          }
          return
        }

        const joinResponse = await fetch('/api/community/join', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ communityId: globalRoom.id }),
        })
        const joinData = await joinResponse.json()
        if (!joinResponse.ok || !joinData.success) throw new Error(joinData.message || 'Gagal bergabung ke Global Chat.')

        if (cancelled) return
        setCommunity(globalRoom)
        await loadMessages(globalRoom.id, true)
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : 'Global Chat gagal dibuka.')
          setLoading(false)
        }
      }
    }

    initialize()
    return () => { cancelled = true }
  }, [status, loadMessages])

  useEffect(() => {
    if (!community?.id) return
    const interval = window.setInterval(() => {
      loadMessages(community.id)
    }, 8000)
    return () => window.clearInterval(interval)
  }, [community?.id, loadMessages])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length])

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = content.trim()
    if (!community || !trimmed || sending) return
    setSending(true)
    setError('')
    try {
      const response = await fetch(`/api/community/${encodeURIComponent(community.id)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: trimmed,
          ...(replyTo ? { replyToId: replyTo.id } : {}),
        }),
      })
      const data = await response.json()
      if (!response.ok || !data.success) {
        setError(data.message || 'Pesan gagal dikirim.')
        return
      }
      setContent('')
      setReplyTo(null)
      await loadMessages(community.id)
    } catch {
      setError('Pesan gagal dikirim. Coba lagi.')
    } finally {
      setSending(false)
    }
  }

  if (status === 'loading' || (loading && status === 'authenticated')) {
    return (
      <main className="flex min-h-[70vh] items-center justify-center bg-[#070611] px-4 text-white">
        <div className="flex items-center gap-3 text-sm text-white/50"><Loader2 className="h-5 w-5 animate-spin text-[#A78BFA]" /> Membuka Global Chat...</div>
      </main>
    )
  }

  if (status === 'unauthenticated') {
    return (
      <main className="flex min-h-[70vh] items-center justify-center bg-[#070611] px-4 text-white">
        <div className="w-full max-w-md rounded-3xl border border-white/10 bg-white/[0.04] p-7 text-center backdrop-blur-xl">
          <MessageCircle className="mx-auto h-9 w-9 text-[#C4B5FD]" />
          <h1 className="mt-4 text-xl font-bold">Global Chat</h1>
          <p className="mt-2 text-sm text-white/50">Login terlebih dahulu untuk bergabung dalam percakapan Ellaria.</p>
          <Link href="/login" className="mt-5 inline-flex rounded-xl bg-[#A78BFA] px-5 py-3 text-sm font-semibold text-[#171023]">Login</Link>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-[calc(100vh-5rem)] bg-[#070611] px-3 py-4 text-white sm:px-5 sm:py-6">
      <div className="mx-auto flex h-[calc(100vh-8rem)] min-h-[520px] max-w-4xl flex-col overflow-hidden rounded-3xl border border-white/10 bg-white/[0.035] shadow-[0_20px_80px_rgba(0,0,0,0.3)] backdrop-blur-xl">
        <header className="flex items-center justify-between gap-3 border-b border-white/[0.08] bg-gradient-to-r from-[#A78BFA]/10 to-transparent px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/community" aria-label="Kembali ke Community" className="rounded-xl border border-white/10 bg-white/[0.04] p-2 text-white/60 hover:text-white">
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#A78BFA]/20 bg-[#A78BFA]/10 text-[#C4B5FD]">
              <MessageCircle className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold text-white sm:text-base">Global Chat</h1>
              <p className="text-[11px] text-white/40">Ruang publik Ellaria</p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs text-white/40">
            <Users className="h-4 w-4 text-[#A78BFA]" />
            <span>{community?._count?.members ?? '—'} anggota</span>
            <button type="button" onClick={() => community && loadMessages(community.id, true)} className="ml-1 rounded-lg border border-white/10 p-2 hover:bg-white/5" aria-label="Muat ulang pesan">
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          {!community ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <MessageCircle className="h-8 w-8 text-[#A78BFA]/60" />
              <p className="mt-3 max-w-sm text-sm text-white/55">{error || 'Global Chat belum tersedia.'}</p>
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <MessageCircle className="h-8 w-8 text-white/20" />
              <p className="mt-3 text-sm text-white/50">Belum ada pesan di sini.</p>
              <p className="mt-1 text-xs text-white/30">Mulai percakapan pertama!</p>
            </div>
          ) : (
            <div className="space-y-4">
              {messages.map(message => {
                const own = message.user.id === session?.user?.id
                return (
                  <article key={message.id} className={`flex items-start gap-2.5 ${own ? 'flex-row-reverse' : ''}`}>
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#A78BFA]/20 bg-[#A78BFA]/10 text-xs font-bold text-[#DDD6FE]">
                      {message.user.avatar ? <img src={message.user.avatar} alt="" className="h-full w-full object-cover" /> : nameOf(message.user).slice(0, 1).toUpperCase()}
                    </div>
                    <div className={`min-w-0 max-w-[85%] sm:max-w-[75%] ${own ? 'text-right' : ''}`}>
                      <div className={`mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 ${own ? 'justify-end' : ''}`}>
                        <span className="text-xs font-semibold text-white/85">{nameOf(message.user)}</span>
                        <a href={`/profile/${encodeURIComponent(message.user.username)}`} className="text-[10px] text-[#B9A6F8] hover:underline">@{message.user.username}</a>
                        <span className="text-[10px] text-white/25">{timeOf(message.createdAt)}</span>
                      </div>
                      <div className={`rounded-2xl border px-3.5 py-2.5 text-left ${own ? 'border-[#A78BFA]/20 bg-[#A78BFA]/15' : 'border-white/[0.08] bg-white/[0.045]'}`}>
                        {message.replyTo && (
                          <div className="mb-2 rounded-lg border-l-2 border-[#A78BFA]/50 bg-black/15 px-2 py-1 text-[10px] text-white/45">
                            Membalas {message.replyTo.user.displayName?.trim() || message.replyTo.user.username}: {message.replyTo.content}
                          </div>
                        )}
                        <p className="whitespace-pre-wrap break-words text-sm leading-5 text-white/80">{message.content}</p>
                      </div>
                      <button type="button" onClick={() => setReplyTo(message)} className="mt-1 text-[10px] text-white/30 hover:text-[#C4B5FD]">Balas pesan</button>
                    </div>
                  </article>
                )
              })}
              <div ref={bottomRef} />
            </div>
          )}
        </div>

        {error && community && (
          <p role="status" className="mx-4 mb-2 rounded-xl border border-red-400/15 bg-red-400/[0.06] px-3 py-2 text-xs text-red-200/80 sm:mx-6">{error}</p>
        )}

        <div className="border-t border-white/[0.08] bg-black/15 p-3 sm:p-4">
          {replyTo && (
            <div className="mb-2 flex items-center justify-between rounded-xl border border-[#A78BFA]/15 bg-[#A78BFA]/[0.07] px-3 py-2 text-xs text-white/55">
              <span className="truncate">Membalas {nameOf(replyTo.user)}: {replyTo.content}</span>
              <button type="button" onClick={() => setReplyTo(null)} className="ml-2 text-[#C4B5FD]">Batal</button>
            </div>
          )}
          <form onSubmit={sendMessage} className="flex items-end gap-2">
            <textarea
              value={content}
              onChange={event => setContent(event.target.value)}
              maxLength={3000}
              rows={1}
              placeholder={community ? 'Tulis pesan...' : 'Global Chat belum tersedia'}
              disabled={!community || sending}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  event.currentTarget.form?.requestSubmit()
                }
              }}
              className="max-h-32 min-h-11 flex-1 resize-y rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-[#A78BFA]/40 disabled:opacity-40"
            />
            <button type="submit" disabled={!community || !content.trim() || sending} aria-label="Kirim pesan" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#A78BFA] text-[#171023] transition hover:bg-[#C4B5FD] disabled:cursor-not-allowed disabled:opacity-40">
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </form>
          <p className="mt-2 text-[10px] text-white/25">Enter untuk mengirim · Shift + Enter untuk baris baru</p>
        </div>
      </div>
    </main>
  )
}
