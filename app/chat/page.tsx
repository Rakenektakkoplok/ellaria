
'use client'

import { useCallback, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import ChatStatusStrip from '@/components/chat/ChatStatusStrip'
import Link from 'next/link'
import GroupCreateModal from '@/components/chat/group/GroupCreateModal'
import {
  Camera,
  Flame,
  Loader2,
  MessageCircle,
  Search,
  Users,
} from 'lucide-react'

type ChatUser = {
  id: string
  username: string
  displayName?: string | null
  avatar?: string | null
  lastActiveAt?: string | null
}

type LastMessage = {
  createdAt?: string
  content?: string | null
  messageType?: string
  sender?: {
    id: string
    username: string
  }
  media?: unknown[]
}

type Streak = {
  currentStreak: number
  isActive: boolean
}

type MessageRequest = {
  id: string
  requester: ChatUser | null
  firstMessage: LastMessage | null
}

type Conversation = {
  id: string
  isGroup?: boolean
  groupName?: string | null
  memberCount?: number
  members?: ChatUser[]
  otherUser: ChatUser | null
  lastMessage: LastMessage | null
  unreadCount: number
  isBlocked: boolean
  streak: Streak | null
}

function displayName(user: ChatUser) {
  return user.displayName?.trim() || user.username
}

function previewMessage(message: LastMessage | null, ownId?: string) {
  if (!message) return 'Mulai percakapan'

  const prefix = message.sender?.id === ownId ? 'Kamu: ' : ''

  if (message.media?.length) {
    return `${prefix}Mengirim media`
  }

  if (message.messageType && message.messageType !== 'TEXT') {
    return `${prefix}Mengirim pesan`
  }

  return `${prefix}${message.content || 'Pesan'}`
}

function formatMessageTime(value?: string) {
  if (!value) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''

  const now = new Date()
  const sameDay = date.toDateString() === now.toDateString()
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)

  if (sameDay) {
    return date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
  }
  if (date.toDateString() === yesterday.toDateString()) return 'Kemarin'
  return date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}

function isOnline(lastActiveAt?: string | null) {
  if (!lastActiveAt) return false

  const activeTime = new Date(lastActiveAt).getTime()
  return Number.isFinite(activeTime) &&
    Date.now() - activeTime < 5 * 60 * 1000
}

export default function ChatPage() {
  const { data: session, status } = useSession()
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [requests, setRequests] = useState<MessageRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [activeTab, setActiveTab] = useState<'all' | 'unread' | 'groups'>('all')
  const [createGroupOpen, setCreateGroupOpen] = useState(false)
  const [requestBusyId, setRequestBusyId] = useState<string | null>(null)

  const loadConversations = useCallback(async () => {
    try {
      const response = await fetch('/api/messages/conversations?limit=50', {
        cache: 'no-store',
      })
      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Daftar pesan gagal dimuat.')
      }

      setConversations(result.data || [])
      const requestResponse = await fetch('/api/messages/requests', { cache: 'no-store' })
      const requestResult = await requestResponse.json()
      if (requestResponse.ok && requestResult.success) setRequests(requestResult.data || [])
      setError('')
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Tidak dapat memuat daftar pesan.'
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (status === 'authenticated') {
      void loadConversations()
    } else if (status === 'unauthenticated') {
      setLoading(false)
    }
  }, [status, loadConversations])

  // Keep unread counts, message previews, and message requests fresh while Chat is open.
  useEffect(() => {
    if (status !== 'authenticated') return

    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') {
        void loadConversations()
      }
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void loadConversations()
      }
    }

    const interval = window.setInterval(refreshWhenVisible, 30_000)
    window.addEventListener('focus', refreshWhenVisible)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', refreshWhenVisible)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [status, loadConversations])

  const updateRequest = async (conversationId: string, action: 'accept' | 'decline') => {
    if (requestBusyId) return
    setRequestBusyId(conversationId)
    setError('')
    try {
      const response = await fetch('/api/messages/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversationId, action }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Permintaan gagal diperbarui.')
      setRequests((current) => current.filter((item) => item.id !== conversationId))
      if (action === 'accept') void loadConversations()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Permintaan gagal diperbarui.')
    } finally {
      setRequestBusyId(null)
    }
  }

  const createGroup = () => setCreateGroupOpen(true)

  const filteredConversations = conversations.filter((conversation) => {
    const user = conversation.otherUser
    if (activeTab === 'groups' && !conversation.isGroup) return false
    if (activeTab !== 'groups' && conversation.isGroup) return false
    if (activeTab === 'unread' && conversation.unreadCount <= 0) return false

    const keyword = search.trim().toLowerCase()
    if (!keyword) return true
    if (conversation.isGroup) {
      return (conversation.groupName || '').toLowerCase().includes(keyword) ||
        (conversation.members || []).some((member) => member.username.toLowerCase().includes(keyword))
    }
    if (!user) return false
    return displayName(user).toLowerCase().includes(keyword) ||
      user.username.toLowerCase().includes(keyword)
  })

  if (status === 'loading' || loading) {
    return (
      <main className="flex min-h-[70vh] items-center justify-center bg-[#0c1421] text-white">
        <Loader2 className="h-5 w-5 animate-spin text-sky-200" />
        <span className="ml-2 text-sm text-white/50">Memuat Chat...</span>
      </main>
    )
  }

  if (status === 'unauthenticated') {
    return (
      <main className="flex min-h-[70vh] items-center justify-center bg-[#0c1421] px-4 text-white">
        <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-white/[0.04] p-6 text-center">
          <MessageCircle className="mx-auto h-8 w-8 text-sky-200" />
          <h1 className="mt-3 text-lg font-semibold">Chat Ellaria</h1>
          <p className="mt-2 text-sm text-white/50">
            Login untuk melihat dan mengirim pesan.
          </p>
          <Link
            href="/login"
            className="mt-5 inline-flex rounded-xl bg-sky-200 px-5 py-2.5 text-sm font-semibold text-[#0c1421]"
          >
            Login
          </Link>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-[calc(100vh-64px)] bg-[#0c1421] px-3 pb-8 pt-20 text-white sm:px-5">
      <section className="mx-auto max-w-2xl">
        <header className="mb-5 flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Chat</h1>
            <p className="mt-1 text-xs text-white/45">
              Pesan pribadi dan komunitas
            </p>
          </div>
          <div className="flex items-center gap-2">
          <button type="button" onClick={() => void createGroup()} aria-label="Buat grup" className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-100/15 bg-sky-100/[0.05] text-sky-100"><Users size={17} /></button>
          <Link
            href="/search"
            aria-label="Cari pengguna"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-100/15 bg-sky-100/[0.05] text-sky-100"
          >
            <Search size={17} />
          </Link>
          </div>
        </header>

        <ChatStatusStrip userId={session?.user?.id ?? ''} />

        <div className="mb-3 grid grid-cols-3 rounded-xl border border-white/[0.08] bg-white/[0.025] p-1">
          {([
            ['all', 'Semua'],
            ['unread', 'Belum Dibaca'],
            ['groups', 'Grup'],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setActiveTab(value)}
              className={`rounded-lg px-2 py-2.5 text-xs font-semibold transition ${
                activeTab === value
                  ? 'bg-sky-100/10 text-sky-100'
                  : 'text-white/45 hover:text-white/75'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <Link
          href="/community/chat"
          className="mb-4 flex items-center gap-3 rounded-xl border border-sky-100/15 bg-gradient-to-r from-sky-100/[0.09] to-white/[0.025] p-3 transition hover:bg-sky-100/[0.12]"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full border border-sky-100/20 bg-sky-100/10 text-sky-100">
            <Users size={19} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">Global Chat</span>
            <span className="mt-0.5 block text-xs text-white/40">
              Ruang komunitas Ellaria
            </span>
          </span>
          <span className="text-xs text-sky-100">Buka</span>
        </Link>

        {requests.length > 0 && activeTab !== 'groups' && (
          <section className="mb-4 overflow-hidden rounded-xl border border-sky-100/15 bg-sky-100/[0.035]">
            <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-3">
              <div>
                <h2 className="text-sm font-semibold text-sky-100">Permintaan Pesan</h2>
                <p className="mt-0.5 text-[11px] text-white/40">Pesan pertama dari pengguna yang belum pernah kamu ajak chat.</p>
              </div>
              <span className="rounded-full bg-sky-100/10 px-2 py-1 text-[10px] font-semibold text-sky-100">{requests.length}</span>
            </div>
            {requests.map((request) => {
              const sender = request.requester
              if (!sender) return null
              return (
                <div key={request.id} className="border-b border-white/[0.06] px-3 py-3 last:border-b-0">
                  <Link href={`/chat/${encodeURIComponent(request.id)}`} className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-sky-100/15 bg-sky-100/10 text-sm font-semibold text-sky-100">
                      {sender.avatar ? <img src={sender.avatar} alt="" className="h-full w-full object-cover" /> : displayName(sender).slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-white/85">{displayName(sender)}</span>
                      <span className="mt-1 block truncate text-xs text-white/45">{request.firstMessage?.content || (request.firstMessage?.media?.length ? 'Mengirim media' : 'Meminta untuk mengobrol')}</span>
                    </span>
                    <span className="text-[11px] text-sky-100/70">Lihat</span>
                  </Link>
                  <div className="mt-3 flex gap-2 pl-[52px]">
                    <button type="button" disabled={requestBusyId !== null} onClick={() => void updateRequest(request.id, 'accept')} className="rounded-lg bg-sky-100 px-3 py-1.5 text-[11px] font-semibold text-[#0c1421] disabled:opacity-50">{requestBusyId === request.id ? 'Memproses...' : 'Terima'}</button>
                    <button type="button" disabled={requestBusyId !== null} onClick={() => void updateRequest(request.id, 'decline')} className="rounded-lg border border-white/10 px-3 py-1.5 text-[11px] text-white/55 hover:bg-white/[0.05] disabled:opacity-50">Tolak</button>
                  </div>
                </div>
              )
            })}
          </section>
        )}

        <>
            <label className="mb-3 flex h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] px-3">
              <Search size={15} className="shrink-0 text-white/35" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cari percakapan..."
                className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-white/30"
              />
            </label>

            {error && (
              <div className="mb-3 rounded-xl border border-red-300/15 bg-red-300/[0.06] px-3 py-2 text-xs text-red-200/80">
                {error}
                <button
                  type="button"
                  onClick={() => {
                    setLoading(true)
                    void loadConversations()
                  }}
                  className="ml-2 underline"
                >
                  Coba lagi
                </button>
              </div>
            )}

            <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.025]">
              {filteredConversations.length === 0 ? (
                <div className="px-5 py-12 text-center">
                  {activeTab === 'groups' ? (
                    <Users className="mx-auto h-7 w-7 text-white/20" />
                  ) : (
                    <MessageCircle className="mx-auto h-7 w-7 text-white/20" />
                  )}
                  <p className="mt-3 text-sm text-white/60">
                    {search
                      ? 'Percakapan tidak ditemukan.'
                      : activeTab === 'groups'
                      ? 'Belum ada percakapan grup.'
                      : activeTab === 'unread'
                      ? 'Tidak ada pesan yang belum dibaca.'
                      : 'Belum ada pesan pribadi.'}
                  </p>
                  <p className="mt-1 text-xs text-white/35">
                    {activeTab === 'groups'
                      ? 'Buat grup dan tambahkan anggota untuk mulai mengobrol.'
                      : 'Kunjungi profil pengguna untuk memulai percakapan.'}
                  </p>
                  {activeTab === 'groups' && (
                    <button type="button" onClick={() => void createGroup()} className="mt-4 rounded-xl bg-sky-200 px-4 py-2 text-xs font-semibold text-[#0c1421]">Buat Grup</button>
                  )}
                </div>
              ) : (
                filteredConversations.map((conversation) => {
                  const user = conversation.otherUser
                  if (!user && !conversation.isGroup) return null

                  const title = conversation.isGroup ? (conversation.groupName || 'Grup Ellaria') : (user ? displayName(user) : 'Pengguna')
                  const online = !conversation.isGroup && isOnline(user?.lastActiveAt)
                  const streak = conversation.streak
                  const activeStreak =
                    streak?.isActive && streak.currentStreak > 0

                  return (
                    <Link
                      key={conversation.id}
                      href={`/chat/${encodeURIComponent(conversation.id)}`}
                      className="flex min-w-0 items-center gap-3 border-b border-white/[0.06] px-3 py-3 transition last:border-b-0 hover:bg-white/[0.04]"
                    >
                      <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-sky-100/15 bg-sky-100/10 text-sm font-semibold text-sky-100">
                        {conversation.isGroup ? <Users size={18} /> : user?.avatar ? (
                          <img src={user.avatar} alt="" className="h-full w-full rounded-full object-cover" />
                        ) : title.slice(0, 1).toUpperCase()}
                        {online && (
                          <span className="absolute bottom-0 left-[58%] h-3 w-3 rounded-full border-2 border-[#111d2d] bg-emerald-400" />
                        )}
                      </span>

                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-white/90">
                            {title}
                          </span>
                          {activeStreak && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold text-orange-300">
                              <Flame size={12} />
                              {streak.currentStreak}
                            </span>
                          )}
                        </span>
                        <span className="mt-1 block truncate text-xs text-white/40">
                          {conversation.isGroup
                            ? `${conversation.memberCount || conversation.members?.length || 0} anggota · ${previewMessage(conversation.lastMessage, session?.user?.id)}`
                            : conversation.isBlocked
                            ? 'Percakapan dibatasi'
                            : previewMessage(
                                conversation.lastMessage,
                                session?.user?.id
                              )}
                        </span>
                      </span>

                      <span className="flex shrink-0 flex-col items-end justify-center gap-1">
                        <span className="text-[10px] text-white/30">
                          {formatMessageTime(conversation.lastMessage?.createdAt)}
                        </span>
                        {conversation.unreadCount > 0 ? (
                          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-sky-200 px-1.5 text-[10px] font-bold text-[#0c1421]">
                            {conversation.unreadCount > 99
                              ? '99+'
                              : conversation.unreadCount}
                          </span>
                        ) : (
                          <Camera size={15} className="text-white/25" />
                        )}
                      </span>
                    </Link>
                  )
                })
              )}
            </div>
        </>
      </section>
      <GroupCreateModal
        open={createGroupOpen}
        onClose={() => setCreateGroupOpen(false)}
        onCreated={(id) => { window.location.href = `/chat/${encodeURIComponent(id)}` }}
      />
    </main>
  )
}
