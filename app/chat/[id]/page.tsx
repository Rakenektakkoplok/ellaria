'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, ChangeEvent } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { loadAblyBrowserSdk } from '@/lib/realtime/ably-browser'
import StreakPrompt from './streak-prompt'
import MessageMedia from './message-media'
import GroupInfoModal from '@/components/chat/group/GroupInfoModal'
import GroupManagementModal from '@/components/chat/group/GroupManagementModal'
import { fetchGroup } from '@/components/chat/group/group-api'
import type { GroupInfo, GroupMember } from '@/components/chat/group/types'
import {
  ArrowLeft,
  Check,
  Crown,
  Flame,
  Languages,
  Loader2,
  MoreVertical,
  Palette,
  Phone,
  Plus,
  Send,
  Shield,
  ShieldCheck,
  Video,
  Users,
  X,
} from 'lucide-react'

type ChatUser = {
  id: string
  username: string
  displayName?: string | null
  avatar?: string | null
  frames?: Array<{ frame: { image?: string | null; name?: string } }>
  role?: string
  userRoles?: { role: string }[]
  lastActiveAt?: string | null
  chatBubbles?: Array<{ bubble: { style: string } }>
}

type Reaction = {
  id: string
  userId: string
  reaction: string
  messageId?: string
}

type MessageMediaItem = {
  id: string
  type: string
  url: string
  thumbnailUrl?: string | null
  width?: number | null
  height?: number | null
  duration?: number | null
}

type Message = {
  id: string
  content: string
  senderId: string
  createdAt: string
  updatedAt?: string
  isEdited?: boolean
  isDeleted?: boolean
  messageType?: string
  sender: ChatUser
  media?: MessageMediaItem[]
  reactions?: Reaction[]
  replyTo?: {
    id: string
    content: string
    senderId: string
    isDeleted?: boolean
  } | null
}

type Conversation = {
  id: string
  isGroup?: boolean
  groupName?: string | null
  memberCount?: number
  members?: GroupMember[]
  otherUser: ChatUser | null
  requestStatus?: string
  requesterId?: string | null
  streak: {
    currentStreak: number
    longestStreak: number
    isActive: boolean
  } | null
}

type AblyEvent = {
  data?: Record<string, unknown>
}

type AblyPresenceMember = {
  clientId?: string | null
}

type AblyChannel = {
  subscribe: (event: string, listener: (event: AblyEvent) => void) => void
  unsubscribe: () => void
  presence: {
    get: () => Promise<AblyPresenceMember[]>
    subscribe: (event: string, listener: () => void) => void
    enter: () => Promise<unknown>
    leave: () => Promise<unknown>
  }
}

type AblyRealtimeClient = {
  channels: {
    get: (name: string) => AblyChannel
  }
  close: () => void
}

type AblyTokenCallback = (error: Error | null, tokenRequest: unknown | null) => void

const mediaLimits: Record<string, number> = {
  'image/jpeg': 10 * 1024 * 1024,
  'image/png': 10 * 1024 * 1024,
  'image/webp': 10 * 1024 * 1024,
  'image/gif': 10 * 1024 * 1024,
  'video/mp4': 50 * 1024 * 1024,
  'video/webm': 50 * 1024 * 1024,
}

function nameOf(user?: ChatUser | null) {
  return user?.displayName?.trim() || user?.username || 'Pengguna'
}

const ROLE_META: Record<string, { label: string; Icon: typeof Crown }> = {
  FOUNDER: { label: 'Founder', Icon: Crown },
  ADMIN: { label: 'Admin', Icon: ShieldCheck },
  MODERATOR: { label: 'Moderator', Icon: Shield },
  CREATOR: { label: 'Creator', Icon: Palette },
  TRANSLATOR: { label: 'Translator', Icon: Languages },
}

function getRoleBadges(user?: ChatUser | null) {
  if (!user) return []
  const roles = Array.from(new Set([
    user.role,
    ...(user.userRoles ?? []).map((item) => item.role),
  ].filter((role): role is string => Boolean(role) && role !== 'USER')))
  return roles.map((role) => ({
    role,
    ...(ROLE_META[role] ?? { label: role, Icon: Shield }),
  }))
}

function timeOf(value: string) {
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

export default function DirectMessagePage() {
  const params = useParams()
  const router = useRouter()
  const { data: session, status } = useSession()
  const conversationId = String(params.id || '')

  const [conversation, setConversation] = useState<Conversation | null>(null)
  const [groupInfoOpen, setGroupInfoOpen] = useState(false)
  const [groupInfoLoading, setGroupInfoLoading] = useState(false)
  const [groupInfo, setGroupInfo] = useState<GroupInfo | null>(null)
  const [groupManagementOpen, setGroupManagementOpen] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [content, setContent] = useState('')
  const [replyTo, setReplyTo] = useState<Message | null>(null)
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [typing, setTyping] = useState(false)
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({})
  const [online, setOnline] = useState(false)
  const [onlineMemberIds, setOnlineMemberIds] = useState<string[]>([])
  const [error, setError] = useState('')
  const [streakRefreshKey, setStreakRefreshKey] = useState(0)
  const [otherReadAt, setOtherReadAt] = useState<string | null>(null)
  const [groupReadAt, setGroupReadAt] = useState<Record<string, string>>({})
  const [hasMoreMessages, setHasMoreMessages] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [nextMessageCursor, setNextMessageCursor] = useState<string | null>(null)

  const bottomRef = useRef<HTMLDivElement>(null)
  const scrollContainerRef = useRef<HTMLElement | null>(null)
  const skipNextAutoScrollRef = useRef(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const typingStopTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const ownId = session?.user?.id

  const loadMessages = useCallback(async () => {
    if (!conversationId) return

    try {
      const response = await fetch(
        `/api/messages/conversations/${encodeURIComponent(conversationId)}/messages?limit=50`,
        { cache: 'no-store' }
      )
      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Pesan gagal dimuat.')
      }

      setMessages(result.data || [])
      setHasMoreMessages(Boolean(result.pagination?.hasMore))
      setNextMessageCursor(result.pagination?.nextCursor ?? null)
      setError('')
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Pesan gagal dimuat.'
      )
    } finally {
      setLoading(false)
    }
  }, [conversationId])

  const loadOlderMessages = useCallback(async () => {
    if (
      !conversationId ||
      !hasMoreMessages ||
      !nextMessageCursor ||
      loadingOlder
    ) return

    const container = scrollContainerRef.current
    const previousHeight = container?.scrollHeight ?? 0
    const previousTop = container?.scrollTop ?? 0

    setLoadingOlder(true)

    try {
      const response = await fetch(
        `/api/messages/conversations/${encodeURIComponent(conversationId)}/messages?limit=50&cursor=${encodeURIComponent(nextMessageCursor)}`,
        { cache: 'no-store' }
      )
      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Riwayat pesan gagal dimuat.')
      }

      const olderMessages = (result.data || []) as Message[]

      if (olderMessages.length > 0) {
        skipNextAutoScrollRef.current = true

        setMessages((current) => {
          const existingIds = new Set(current.map((item) => item.id))
          const uniqueOlder = olderMessages.filter(
            (item) => !existingIds.has(item.id)
          )

          return [...uniqueOlder, ...current]
        })

        requestAnimationFrame(() => {
          const element = scrollContainerRef.current

          if (element) {
            element.scrollTop =
              element.scrollHeight - previousHeight + previousTop
          }
        })
      }

      setHasMoreMessages(Boolean(result.pagination?.hasMore))
      setNextMessageCursor(result.pagination?.nextCursor ?? null)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Riwayat pesan gagal dimuat.'
      )
    } finally {
      setLoadingOlder(false)
    }
  }, [
    conversationId,
    hasMoreMessages,
    nextMessageCursor,
    loadingOlder,
  ])

  const loadConversation = useCallback(async () => {
    const response = await fetch('/api/messages/conversations?limit=50', {
      cache: 'no-store',
    })
    const result = await response.json()

    if (!response.ok || !result.success) {
      throw new Error(result.message || 'Percakapan tidak ditemukan.')
    }

    let found = (result.data || []).find(
      (item: Conversation) => item.id === conversationId
    )

    if (!found) {
      const requestResponse = await fetch('/api/messages/requests', { cache: 'no-store' })
      const requestResult = await requestResponse.json()
      const request = (requestResult.data || []).find((item: { id?: string; requester?: ChatUser }) => item.id === conversationId)
      if (request?.requester) {
        found = {
          id: request.id,
          otherUser: request.requester,
          requestStatus: 'PENDING',
          requesterId: request.requester.id,
          streak: null,
        }
      }
    }

    if (!found) {
      throw new Error('Percakapan tidak ditemukan atau akses ditolak.')
    }

    setConversation(found)
  }, [conversationId])

  const loadReadStatus = useCallback(async () => {
    if (!conversationId) return

    try {
      const response = await fetch(
        `/api/messages/conversations/${encodeURIComponent(conversationId)}/read`,
        { cache: 'no-store' }
      )
      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Status baca gagal dimuat.')
      }

      setOtherReadAt(result.data?.otherReadAt ?? null)
      setGroupReadAt(
        result.data?.groupReadAt && typeof result.data.groupReadAt === 'object'
          ? result.data.groupReadAt
          : {}
      )
    } catch (cause) {
      console.error('LOAD_MESSAGE_READ_STATUS_ERROR:', cause)
    }
  }, [conversationId])

  const markRead = useCallback(async () => {
    if (!conversationId) return

    try {
      await fetch(
        `/api/messages/conversations/${encodeURIComponent(conversationId)}/read`,
        { method: 'POST' }
      )
    } catch {
      // Status terbaca diperbarui saat koneksi tersedia.
    }
  }, [conversationId])

  useEffect(() => {
    if (status !== 'authenticated' || !conversationId) return

    let cancelled = false

    async function initialize() {
      setLoading(true)

      try {
        await loadConversation()
        if (cancelled) return

        await loadMessages()
        if (cancelled) return

        await loadReadStatus()
        if (cancelled) return

        await markRead()
      } catch (cause) {
        if (!cancelled) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'Gagal membuka percakapan.'
          )
          setLoading(false)
        }
      }
    }

    void initialize()

    return () => {
      cancelled = true
    }
  }, [
    status,
    conversationId,
    loadConversation,
    loadMessages,
    loadReadStatus,
    markRead,
  ])
    useEffect(() => {
    if (!conversationId || !ownId || status !== 'authenticated') return

    let cancelled = false
    let channel: AblyChannel | null = null
    let realtime: AblyRealtimeClient | null = null
    let presenceRefreshVersion = 0

    async function connect() {
      try {
        const sdk = await loadAblyBrowserSdk()
        if (cancelled) return

        realtime = sdk.createClient({
          clientId: ownId,
          authCallback: async (_tokenParams: unknown, callback: AblyTokenCallback) => {
            try {
              const response = await fetch('/api/realtime/token', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ conversationId }),
                cache: 'no-store',
              })

              const tokenRequest = await response.json()

              if (!response.ok) {
                throw new Error(
                  tokenRequest.message || 'Token realtime gagal dibuat.'
                )
              }

              callback(null, tokenRequest)
            } catch (cause) {
              callback(
                cause instanceof Error ? cause : new Error('Realtime gagal'),
                null
              )
            }
          },
        }) as AblyRealtimeClient

        if (cancelled) {
          realtime.close()
          return
        }

        const activeChannel = realtime.channels.get(
          `private-conversation:${conversationId}`
        )
        channel = activeChannel

        activeChannel.subscribe('message:new', (event: AblyEvent) => {
          const incoming = event.data?.message as Message | undefined
          if (!incoming?.id) return

          setMessages((current) => {
            if (current.some((item) => item.id === incoming.id)) {
              return current
            }
            return [...current, incoming]
          })

          if (incoming.senderId !== ownId) {
            void markRead()
          }

          setStreakRefreshKey((key) => key + 1)
        })

        activeChannel.subscribe('message:updated', (event: AblyEvent) => {
          const payload = event.data ?? {}
          const updated = payload.message as Message | undefined
          if (!updated?.id) return

          setMessages((current) =>
            current.map((item) =>
              item.id === updated.id
                ? {
                    ...item,
                    ...updated,
                    content:
                      payload.action === 'deleted' ? '' : updated.content,
                    isDeleted:
                      payload.action === 'deleted'
                        ? true
                        : updated.isDeleted,
                  }
                : item
            )
          )
        })

        activeChannel.subscribe('message:reaction', (event: AblyEvent) => {
          const payload = event.data ?? {}
          const action = payload.action
          const reaction = payload.reaction as Reaction | undefined
          if (!reaction?.messageId) return

          setMessages((current) =>
            current.map((message) => {
              if (message.id !== reaction.messageId) return message

              const reactions = message.reactions || []
              const exists = reactions.some(
                (item) => item.id === reaction.id
              )

              return {
                ...message,
                reactions:
                  action === 'removed'
                    ? reactions.filter(
                        (item) =>
                          !(
                            item.userId === reaction.userId &&
                            item.reaction === reaction.reaction
                          )
                      )
                    : exists
                      ? reactions
                      : [...reactions, reaction],
              }
            })
          )
        })

        activeChannel.subscribe('message:read', (event: AblyEvent) => {
          const payload = event.data ?? {}
          const userId = typeof payload.userId === 'string' ? payload.userId : ''
          const readAt = typeof payload.readAt === 'string' ? payload.readAt : ''

          if (!userId || userId === ownId || !readAt) return

          const nextReadAt = new Date(readAt)

          if (Number.isNaN(nextReadAt.getTime())) return

          setGroupReadAt((current) => {
            const previous = current[userId]
            if (previous && new Date(previous).getTime() >= nextReadAt.getTime()) {
              return current
            }
            return { ...current, [userId]: nextReadAt.toISOString() }
          })

          setOtherReadAt((current) => {
            if (!current) return nextReadAt.toISOString()

            const currentTime = new Date(current).getTime()

            return nextReadAt.getTime() > currentTime
              ? nextReadAt.toISOString()
              : current
          })
        })

        activeChannel.subscribe('typing:update', (event: AblyEvent) => {
          const payload = event.data ?? {}
          const userId = typeof payload.userId === 'string' ? payload.userId : ''
          const isTyping = payload.isTyping === true
          if (!userId || userId === ownId) return

          setTyping(isTyping)
          setTypingUsers((current) => {
            if (!isTyping) {
              if (!(userId in current)) return current
              const next = { ...current }
              delete next[userId]
              return next
            }

            const displayName =
              typeof payload.displayName === 'string' && payload.displayName.trim()
                ? payload.displayName.trim()
                : typeof payload.username === 'string' && payload.username.trim()
                  ? payload.username.trim()
                  : 'Anggota'

            return { ...current, [userId]: displayName }
          })
        })

        activeChannel.subscribe('streak:updated', (event: AblyEvent) => {
          const streak = event.data?.streak
          if (streak && typeof streak === 'object' && !Array.isArray(streak)) {
            setConversation((current) =>
              current
                ? { ...current, streak: streak as Conversation['streak'] }
                : current
            )
          }

          setStreakRefreshKey((key) => key + 1)
        })

        const refreshPresence = async () => {
          const requestVersion = ++presenceRefreshVersion

          try {
            const members = await activeChannel.presence.get()

            if (
              cancelled ||
              requestVersion !== presenceRefreshVersion
            ) {
              return
            }

            const activeIds = members
              .map((member) => member.clientId || '')
              .filter((id): id is string => Boolean(id) && id !== ownId)
            setOnline(activeIds.length > 0)
            setOnlineMemberIds(activeIds)
          } catch (cause) {
            console.error('DM_PRESENCE_REFRESH_ERROR:', cause)
          }
        }

        activeChannel.presence.subscribe('enter', () => {
          void refreshPresence()
        })

        activeChannel.presence.subscribe('leave', () => {
          void refreshPresence()
        })

        await activeChannel.presence.enter()
        await refreshPresence()
      } catch (cause) {
        console.error('DM_REALTIME_CONNECTION_ERROR:', cause)
        if (!cancelled) {
          setError(
            'Koneksi realtime belum tersedia. Pesan tetap dapat dimuat ulang.'
          )
        }
      }
    }

    void connect()

    return () => {
      cancelled = true
      presenceRefreshVersion += 1

      if (channel) {
        void channel.presence.leave()
        channel.unsubscribe()
      }

      if (realtime) realtime.close()
    }
  }, [conversationId, ownId, status, markRead])

  useEffect(() => {
    if (skipNextAutoScrollRef.current) {
      skipNextAutoScrollRef.current = false
      return
    }

    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length])

  useEffect(() => {
    return () => {
      if (typingTimer.current) clearTimeout(typingTimer.current)
      if (typingStopTimer.current) clearTimeout(typingStopTimer.current)
    }
  }, [])

  async function updateTyping(isTyping: boolean) {
    try {
      await fetch(
        `/api/messages/conversations/${encodeURIComponent(conversationId)}/typing`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isTyping }),
        }
      )
    } catch {
      // Status mengetik bersifat sementara.
    }
  }

  function handleContentChange(value: string) {
    setContent(value)

    if (!typingTimer.current) {
      void updateTyping(true)
    }

    if (typingStopTimer.current) clearTimeout(typingStopTimer.current)

    typingTimer.current = setTimeout(() => {
      typingTimer.current = null
    }, 2500)

    typingStopTimer.current = setTimeout(() => {
      void updateTyping(false)
      typingTimer.current = null
    }, 1800)
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const trimmed = content.trim()
    if (!trimmed || sending) return

    setSending(true)
    setError('')

    try {
      const response = await fetch(
        `/api/messages/conversations/${encodeURIComponent(conversationId)}/messages`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content: trimmed,
            ...(replyTo ? { replyToId: replyTo.id } : {}),
          }),
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Pesan gagal dikirim.')
      }

      const sent = result.data as Message

      setMessages((current) =>
        current.some((item) => item.id === sent.id)
          ? current
          : [...current, sent]
      )

      if (result.streak) {
        setConversation((current) =>
          current ? { ...current, streak: result.streak } : current
        )
      }

      setStreakRefreshKey((key) => key + 1)
      setContent('')
      setReplyTo(null)
      void updateTyping(false)
      await markRead()
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Pesan gagal dikirim.'
      )
    } finally {
      setSending(false)
    }
  }

  async function uploadMedia(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''

    if (!file || sending) return

    const maxSize = mediaLimits[file.type]

    if (!maxSize) {
      setError('Format file tidak didukung. Gunakan JPG, PNG, WebP, GIF, MP4, atau WebM.')
      return
    }

    if (file.size <= 0 || file.size > maxSize) {
      setError(
        file.type.startsWith('video/')
          ? 'Ukuran video maksimal 50 MB.'
          : 'Ukuran gambar maksimal 10 MB.'
      )
      return
    }

    setSending(true)
    setError('')

    try {
      const uploadResponse = await fetch(
        `/api/messages/conversations/${encodeURIComponent(conversationId)}/media/upload`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mimeType: file.type }),
        }
      )

      const uploadResult = await uploadResponse.json()

      if (!uploadResponse.ok || !uploadResult.success) {
        throw new Error(
          uploadResult.message || 'Upload media gagal disiapkan.'
        )
      }

      const uploadData = uploadResult.data

      const putResponse = await fetch(uploadData.uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': file.type,
        },
        body: file,
      })

      if (!putResponse.ok) {
        throw new Error('File gagal diunggah ke penyimpanan.')
      }

      const finalizeResponse = await fetch(
        `/api/messages/conversations/${encodeURIComponent(conversationId)}/media`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            storageKey: uploadData.storageKey,
            mimeType: file.type,
            content: content.trim(),
            ...(replyTo ? { replyToId: replyTo.id } : {}),
          }),
        }
      )

      const finalizeResult = await finalizeResponse.json()

      if (!finalizeResponse.ok || !finalizeResult.success) {
        throw new Error(
          finalizeResult.message || 'Media gagal dikirim.'
        )
      }

      const sent = finalizeResult.data as Message

      setMessages((current) =>
        current.some((item) => item.id === sent.id)
          ? current
          : [...current, sent]
      )

      setContent('')
      setReplyTo(null)
      void updateTyping(false)
      await markRead()
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Media gagal dikirim.'
      )
    } finally {
      setSending(false)
    }
      }
    async function reactToMessage(messageId: string, reaction: string) {
    const message = messages.find((item) => item.id === messageId)
    if (!message) return

    const existing = message.reactions?.some(
      (item) => item.userId === ownId && item.reaction === reaction
    )

    try {
      const response = await fetch(
        `/api/messages/${encodeURIComponent(messageId)}/reactions`,
        {
          method: existing ? 'DELETE' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reaction }),
        }
      )

      const result = await response.json()
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Reaksi gagal diperbarui.')
      }

      const saved = result.data

      setMessages((current) =>
        current.map((item) => {
          if (item.id !== messageId) return item

          const reactions = item.reactions || []

          return {
            ...item,
            reactions: existing
              ? reactions.filter(
                  (entry) =>
                    !(entry.userId === ownId && entry.reaction === reaction)
                )
              : [
                  ...reactions,
                  {
                    id: saved.id,
                    userId: saved.userId,
                    reaction: saved.reaction,
                  },
                ],
          }
        })
      )
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Reaksi gagal diperbarui.'
      )
    }
  }

  async function editMessage(message: Message) {
    const nextContent = window.prompt('Edit pesan:', message.content)
    if (nextContent === null || !nextContent.trim()) return

    try {
      const response = await fetch(
        `/api/messages/${encodeURIComponent(message.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: nextContent.trim() }),
        }
      )

      const result = await response.json()
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Pesan gagal diedit.')
      }

      setMessages((current) =>
        current.map((item) =>
          item.id === message.id ? result.data : item
        )
      )
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Pesan gagal diedit.'
      )
    }
  }

  async function deleteMessage(messageId: string) {
    if (!window.confirm('Hapus pesan ini?')) return

    try {
      const response = await fetch(
        `/api/messages/${encodeURIComponent(messageId)}`,
        { method: 'DELETE' }
      )

      const result = await response.json()
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Pesan gagal dihapus.')
      }

      setMessages((current) =>
        current.map((item) =>
          item.id === messageId
            ? { ...item, content: '', media: [], isDeleted: true }
            : item
        )
      )
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Pesan gagal dihapus.'
      )
    }
  }

  async function manageGroup() {
    if (!conversation?.isGroup) {
      if (user?.username) router.push(`/profile/${encodeURIComponent(user.username)}`)
      return
    }
    if (!groupInfo) {
      try {
        setGroupInfoLoading(true)
        const info = await fetchGroup(conversationId)
        setGroupInfo(info)
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Info grup gagal dimuat.')
        return
      } finally {
        setGroupInfoLoading(false)
      }
    }
    setGroupInfoOpen(false)
    setGroupManagementOpen(true)
  }

  async function openGroupInfo() {
    if (!conversation?.isGroup) {
      if (user?.username) router.push(`/profile/${encodeURIComponent(user.username)}`)
      return
    }
    setGroupInfoOpen(true)
    setGroupInfoLoading(true)
    try {
      const info = await fetchGroup(conversationId)
      setGroupInfo(info)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Info grup gagal dimuat.')
    } finally {
      setGroupInfoLoading(false)
    }
  }

  const user = conversation?.otherUser
  const conversationTitle = conversation?.isGroup ? (conversation.groupName || 'Grup Ellaria') : nameOf(user)
  const isIncomingPending = conversation?.requestStatus === 'PENDING' && conversation.requesterId !== ownId
  const isOutgoingPending = conversation?.requestStatus === 'PENDING' && conversation.requesterId === ownId
  const streak = conversation?.streak
  const activeStreak = streak?.isActive && streak.currentStreak > 0

  const lastReadMessageId = otherReadAt
    ? [...messages]
        .reverse()
        .find(
          (message) =>
            message.senderId === ownId &&
            new Date(message.createdAt).getTime() <=
              new Date(otherReadAt).getTime()
        )?.id
    : null

  if (status === 'loading' || loading) {
    return (
      <main className="flex min-h-[70vh] items-center justify-center bg-[#241d27] text-white">
        <Loader2 className="h-5 w-5 animate-spin text-rose-200" />
        <span className="ml-2 text-sm text-white/50">
          Membuka percakapan...
        </span>
      </main>
    )
  }

  if (status === 'unauthenticated') {
    return (
      <main className="flex min-h-[70vh] items-center justify-center bg-[#241d27] text-white">
        <a href="/login" className="text-sm text-rose-200 underline">
          Login untuk membuka pesan
        </a>
      </main>
    )
  }

  if (!conversation || (!user && !conversation.isGroup)) {
    return (
      <main className="flex min-h-[70vh] flex-col items-center justify-center bg-[#241d27] px-5 text-center text-white">
        <p className="text-sm text-white/60">
          {error || 'Percakapan tidak ditemukan.'}
        </p>
        <button
          type="button"
          onClick={() => router.push('/chat')}
          className="mt-4 rounded-xl bg-rose-200 px-4 py-2 text-sm font-semibold text-[#241d27]"
        >
          Kembali ke Chat
        </button>
      </main>
    )
  }

  return (
    <main className="fixed inset-0 z-[120] flex h-[100dvh] min-h-0 flex-col overflow-hidden bg-[#241d27] text-white">
      <header className="flex shrink-0 items-center gap-3 border-b border-white/[0.08] bg-[#241d27]/95 px-3 py-3">
        <button
          type="button"
          onClick={() => router.push('/chat')}
          aria-label="Kembali"
          className="rounded-lg p-2 text-white/65 hover:bg-white/[0.06]"
        >
          <ArrowLeft size={19} />
        </button>

        <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-rose-100/15 bg-rose-100/10 text-sm font-semibold text-rose-100">
          {conversation.isGroup ? <Users size={18} /> : user?.avatar ? (
            <img
              src={user.avatar}
              alt=""
              className="h-full w-full rounded-full object-cover"
            />
          ) : (
            nameOf(user).slice(0, 1).toUpperCase()
          )}
          {user?.frames?.[0]?.frame?.image && <img src={user.frames[0].frame.image} alt={user.frames[0].frame.name || 'Avatar frame'} className="pointer-events-none absolute inset-0 h-full w-full object-contain" />}
          {online && (
            <span className="absolute bottom-0 left-[58%] h-3 w-3 rounded-full border-2 border-[#241d27] bg-emerald-400" />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h1 className="truncate text-sm font-semibold">
              {conversationTitle}
            </h1>
            {activeStreak && (
              <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-orange-300">
                <Flame size={13} />
                {streak.currentStreak}
              </span>
            )}
          </div>
          <p className="text-[11px] text-white/40">
            {conversation.isGroup
              ? Object.keys(typingUsers).length === 1
                ? `${Object.values(typingUsers)[0]} sedang mengetik...`
                : Object.keys(typingUsers).length > 1
                  ? `${Object.keys(typingUsers).length} anggota sedang mengetik...`
                  : `${conversation.memberCount || conversation.members?.length || 0} anggota`
              : typing ? 'Sedang mengetik...' : online ? 'Sedang aktif' : 'Tidak aktif'}
          </p>
          {!conversation.isGroup && getRoleBadges(user).length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {getRoleBadges(user).map(({ role, label, Icon }) => (
                <span key={role} className="inline-flex items-center gap-1 rounded-md border border-rose-100/15 bg-rose-100/[0.06] px-1.5 py-0.5 text-[9px] font-medium text-rose-100/75">
                  <Icon size={10} />
                  {label}
                </span>
              ))}
            </div>
          )}
        </div>

        {!conversation.isGroup && <button
          type="button"
          aria-label="Panggilan suara"
          disabled
          aria-disabled="true"
          className="cursor-not-allowed rounded-lg p-2 text-white/30 disabled:opacity-50"
          title="Panggilan suara belum tersedia"
        >
          <Phone size={17} />
        </button>}
        {!conversation.isGroup && <button
          type="button"
          aria-label="Panggilan video"
          disabled
          aria-disabled="true"
          className="cursor-not-allowed rounded-lg p-2 text-white/30 disabled:opacity-50"
          title="Panggilan video belum tersedia"
        >
          <Video size={18} />
        </button>}
        <button
          type="button"
          aria-label={conversation.isGroup ? "Info grup" : "Info percakapan"}
          onClick={() => void openGroupInfo()}
          className="rounded-lg p-2 text-white/45 hover:bg-white/[0.06]"
        >
          <MoreVertical size={18} />
        </button>
      </header>

      <section
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto px-3 py-4 sm:px-5"
      >
        {(isIncomingPending || isOutgoingPending) && (
          <div className="mx-auto mb-4 max-w-2xl rounded-xl border border-rose-100/15 bg-rose-100/[0.05] px-4 py-3 text-xs leading-5 text-rose-100/75">
            {isIncomingPending
              ? 'Ini adalah pesan pembuka. Terima permintaan dari halaman Chat untuk mulai membalas.'
              : messages.length > 0
                ? 'Pesan pembuka sudah terkirim. Tunggu sampai penerima menerima permintaanmu.'
                : 'Kirim satu pesan pembuka. Kamu bisa mengirim pesan lain setelah permintaan diterima.'}
          </div>
        )}
        {!conversation.isGroup ? (
          <StreakPrompt conversationId={conversationId} refreshKey={streakRefreshKey} />
        ) : null}

        {error && (
          <div className="mx-auto mb-3 max-w-lg rounded-lg border border-red-300/15 bg-red-300/[0.06] px-3 py-2 text-xs text-red-200/80">
            {error}
          </div>
        )}

        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-100/[0.07] text-rose-100">
              <Send size={20} />
            </div>
            <p className="mt-3 text-sm text-white/65">
              Mulai percakapan di {conversationTitle}
            </p>
            <p className="mt-1 text-xs text-white/35">
              Kirim pesan pertama kalian.
            </p>
          </div>
        ) : (
          <div className="mx-auto max-w-2xl space-y-3">
            {hasMoreMessages && (
              <div className="flex justify-center pb-2">
                <button
                  type="button"
                  onClick={() => void loadOlderMessages()}
                  disabled={loadingOlder}
                  className="inline-flex items-center gap-2 rounded-full border border-rose-200/10 bg-rose-200/[0.06] px-4 py-2 text-[11px] font-medium text-rose-100/75 transition hover:bg-rose-200/[0.12] disabled:opacity-50"
                >
                  {loadingOlder && (
                    <Loader2 size={13} className="animate-spin" />
                  )}
                  {loadingOlder
                    ? 'Memuat pesan...'
                    : 'Muat pesan sebelumnya'}
                </button>
              </div>
            )}

            {messages.map((message) => {
              const own = message.senderId === ownId
              const isLastReadMessage =
                own && message.id === lastReadMessageId

              return (
                <article key={message.id} className={`flex items-end gap-2 ${own ? 'flex-row-reverse' : 'flex-row'}`}>
                  <div className="relative h-9 w-9 shrink-0">
                    <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-rose-100/15 bg-rose-100/[0.08] text-[11px] font-semibold text-rose-100">
                      {message.sender?.avatar ? <img src={message.sender.avatar} alt="" className="h-full w-full object-cover" /> : nameOf(message.sender).slice(0, 1).toUpperCase()}
                    </div>
                    {message.sender?.frames?.[0]?.frame?.image && <img src={message.sender.frames[0].frame.image} alt={message.sender.frames[0].frame.name || 'Avatar frame'} className="pointer-events-none absolute inset-0 h-full w-full object-contain" />}
                  </div>
                  <div className="group relative min-w-0 max-w-[calc(100%-2.75rem)] sm:max-w-[72%]">
                    <p className={`mb-1 px-1 text-[10px] font-medium text-rose-100/65 ${own ? 'text-right' : 'text-left'}`}>{nameOf(message.sender)}</p>
                    {message.replyTo && (
                      <div className="mb-1 rounded-lg border-l-2 border-rose-200/50 bg-white/[0.04] px-2.5 py-1.5 text-[10px] text-white/45">
                        <span className="mb-0.5 block font-semibold text-rose-100/65">{nameOf(messages.find((item) => item.id === message.replyTo?.id)?.sender)}</span>
                        {message.replyTo.isDeleted ? 'Pesan telah dihapus' : message.replyTo.content}
                      </div>
                    )}

                    <div
                      className={`rounded-2xl px-3.5 py-2.5 ${
                        own
                          ? 'rounded-br-md bg-rose-200 text-[#241d27]'
                          : 'rounded-bl-md border border-white/[0.08] bg-white/[0.055] text-white/90'
                      } ${message.sender?.chatBubbles?.[0]?.bubble?.style ? `chat-bubble--${message.sender.chatBubbles[0].bubble.style}` : ''}`}
                    >
                      {message.isDeleted ? (
                        <p className="text-xs italic opacity-55">
                          Pesan telah dihapus
                        </p>
                      ) : (
                        <>
                          {message.content && (
                            <p className="whitespace-pre-wrap break-words text-sm leading-5">
                              {message.content}
                            </p>
                          )}
                          {message.media && message.media.length > 0 && (
                            <MessageMedia
                              conversationId={conversationId}
                              media={message.media}
                              storyReply={message.messageType === 'STORY_REPLY'}
                            />
                          )}
                        </>
                      )}

                      <div
                        className={`mt-1 flex items-center justify-end gap-1.5 text-[9px] ${
                          own ? 'text-[#241d27]/55' : 'text-white/35'
                        }`}
                      >
                        {message.isEdited && <span>Diedit</span>}
                        <span>{timeOf(message.createdAt)}</span>
                        {own && <Check size={11} />}
                      </div>
                    </div>

                    {isLastReadMessage && !conversation.isGroup && (
                      <p className="mt-1 text-right text-[10px] font-medium text-rose-200/65">
                        Dilihat
                      </p>
                    )}
                    {own && conversation.isGroup && (() => {
                      const readCount = Object.values(groupReadAt).filter(
                        (readAt) => new Date(readAt).getTime() >= new Date(message.createdAt).getTime()
                      ).length
                      return readCount > 0 ? (
                        <p className="mt-1 text-right text-[10px] font-medium text-rose-200/65">
                          Dibaca {readCount}/{Math.max(0, (conversation.memberCount || 1) - 1)}
                        </p>
                      ) : null
                    })()}

                    {!message.isDeleted && (
                      <div
                        className={`mt-1 flex flex-wrap gap-1 ${
                          own ? 'justify-end' : ''
                        }`}
                      >
                        {(message.reactions || []).map((reaction) => (
                          <button
                            key={reaction.id}
                            type="button"
                            onClick={() =>
                              void reactToMessage(
                                message.id,
                                reaction.reaction
                              )
                            }
                            className={`rounded-full border px-1.5 py-0.5 text-[11px] ${
                              reaction.userId === ownId
                                ? 'border-rose-200/30 bg-rose-200/10'
                                : 'border-white/10 bg-white/[0.04]'
                            }`}
                          >
                            {reaction.reaction}
                          </button>
                        ))}
                      </div>
                    )}
                                        {!message.isDeleted && (
                      <div
                        className={`mt-1 flex flex-wrap items-center gap-2 text-[10px] text-white/35 ${
                          own ? 'justify-end' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setReplyTo(message)}
                          className="hover:text-rose-200"
                        >
                          Balas
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void reactToMessage(message.id, '❤️')
                          }
                          className="hover:text-rose-200"
                        >
                          ❤️
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void reactToMessage(message.id, '😂')
                          }
                          className="hover:text-rose-200"
                        >
                          😂
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void reactToMessage(message.id, '👍')
                          }
                          className="hover:text-rose-200"
                        >
                          👍
                        </button>
                        {own && (
                          <>
                            <button
                              type="button"
                              onClick={() => void editMessage(message)}
                              className="hover:text-rose-200"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteMessage(message.id)}
                              className="hover:text-red-300"
                            >
                              Hapus
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              )
            })}
            <div ref={bottomRef} />
          </div>
        )}
      </section>

      {!isIncomingPending && !(isOutgoingPending && messages.length > 0) ? (
      <footer className="shrink-0 border-t border-white/[0.08] bg-[#241d27] px-3 py-3 sm:px-5">
        {replyTo && (
          <div className="mx-auto mb-2 flex max-w-2xl items-center justify-between rounded-lg border border-rose-100/10 bg-rose-100/[0.05] px-3 py-2 text-xs text-white/55">
            <span className="truncate">
              Membalas: {replyTo.content || 'Media'}
            </span>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              aria-label="Batalkan balasan"
              className="ml-2 text-rose-200"
            >
              <X size={14} />
            </button>
          </div>
        )}

        <form
          onSubmit={sendMessage}
          className="mx-auto flex max-w-2xl items-end gap-2"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
            className="hidden"
            onChange={uploadMedia}
          />

          <button
            type="button"
            aria-label="Kirim foto, GIF, atau video"
            title="Lampirkan foto, GIF, atau video"
            disabled={sending}
            onClick={() => fileInputRef.current?.click()}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 text-white/60 transition hover:bg-white/[0.06] disabled:opacity-40"
          >
            {sending ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <Plus size={19} />
            )}
          </button>

          <textarea
            value={content}
            onChange={(event) => handleContentChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                event.currentTarget.form?.requestSubmit()
              }
            }}
            rows={1}
            maxLength={5000}
            placeholder="Tulis pesan..."
            className="max-h-28 min-h-10 flex-1 resize-y rounded-xl border border-white/10 bg-white/[0.045] px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-white/30 focus:border-rose-100/30"
          />

          <button
            type="submit"
            disabled={!content.trim() || sending}
            aria-label="Kirim pesan"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-200 text-[#241d27] disabled:opacity-40"
          >
            {sending ? (
              <Loader2 size={17} className="animate-spin" />
            ) : (
              <Send size={17} />
            )}
          </button>
        </form>
      </footer>
      ) : (
        <div className="shrink-0 border-t border-white/[0.08] bg-[#241d27] px-4 py-4 text-center text-xs text-white/40">
          {isIncomingPending ? 'Terima permintaan pesan untuk mulai membalas.' : 'Menunggu penerima menerima permintaan pesan.'}
        </div>
      )}
      {groupInfoOpen && conversation.isGroup && (
        <GroupInfoModal
          group={groupInfo}
          loading={groupInfoLoading}
          onlineUserIds={onlineMemberIds}
          onClose={() => setGroupInfoOpen(false)}
          onManage={() => void manageGroup()}
        />
      )}
      {groupManagementOpen && groupInfo && conversation.isGroup && (
        <GroupManagementModal
          group={groupInfo}
          ownId={ownId}
          onClose={() => setGroupManagementOpen(false)}
          onUpdated={(next) => {
            setGroupInfo(next)
            setConversation((current) => current ? {
              ...current,
              groupName: next.groupName,
              members: next.members,
              memberCount: next.memberCount,
            } : current)
          }}
          onLeave={() => router.push('/chat')}
        />
      )}
    </main>
  )
                              }
