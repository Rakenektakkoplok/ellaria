
'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import {
  Bell,
  Check,
  CheckCheck,
  Inbox,
  Loader2,
  RefreshCw,
  Trash2,
  ArrowUpRight,
} from 'lucide-react'

type NotificationItem = {
  id: string
  type: string
  title: string | null
  message: string | null
  data?: unknown
  isRead: boolean
  createdAt: string
}

type NotificationsResponse = {
  success?: boolean
  message?: string
  notifications?: unknown
  unreadCount?: number
}

function normalizeNotifications(payload: unknown): NotificationItem[] {
  if (!Array.isArray(payload)) return []

  return payload.filter((item): item is NotificationItem => {
    return (
      item !== null &&
      typeof item === 'object' &&
      typeof (item as NotificationItem).id === 'string' &&
      typeof (item as NotificationItem).type === 'string' &&
      typeof (item as NotificationItem).isRead === 'boolean' &&
      typeof (item as NotificationItem).createdAt === 'string'
    )
  })
}

function getNotificationHref(item: NotificationItem): string | null {
  if (
    item.type !== 'POST_MENTION' &&
    item.type !== 'POST_SHARE'
  ) {
    return null
  }

  if (
    !item.data ||
    typeof item.data !== 'object' ||
    !('postId' in item.data)
  ) {
    return null
  }

  const postId = (item.data as { postId?: unknown }).postId

  if (typeof postId !== 'string' || !postId.trim()) return null

  return `/discover/posts/${encodeURIComponent(postId)}`
}

function formatDate(value: string): string {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return 'Tanggal tidak diketahui'
  }

  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isUnauthorized, setIsUnauthorized] = useState(false)
  const [processingId, setProcessingId] = useState<string | null>(null)
  const [markingAll, setMarkingAll] = useState(false)
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)

  const loadNotifications = useCallback(async (signal?: AbortSignal, silent = false) => {
    if (!silent) setLoading(true)
    setErrorMessage(null)
    setIsUnauthorized(false)

    try {
      const response = await fetch('/api/notifications?limit=50', {
        method: 'GET',
        cache: 'no-store',
        signal,
      })

      if (signal?.aborted) return

      let payload: NotificationsResponse | null = null

      try {
        payload = await response.json()
      } catch {
        payload = null
      }

      if (response.status === 401) {
        setNotifications([])
        setUnreadCount(0)
        setIsUnauthorized(true)
        setErrorMessage(
          payload?.message ||
            'Silakan login terlebih dahulu untuk melihat notifikasi.'
        )
        return
      }

      if (!response.ok || payload?.success === false) {
        setErrorMessage(payload?.message || 'Gagal memuat notifikasi.')
        return
      }

      setNotifications(
        normalizeNotifications(payload?.notifications)
      )

      setUnreadCount(
        typeof payload?.unreadCount === 'number'
          ? Math.max(0, payload.unreadCount)
          : 0
      )
    } catch (error) {
      if ((error as { name?: string })?.name === 'AbortError') return

      setErrorMessage(
        'Terjadi kesalahan jaringan saat memuat notifikasi.'
      )
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    loadNotifications(controller.signal)

    return () => controller.abort()
  }, [loadNotifications])

  useEffect(() => {
    let lastRefresh = 0
    const refreshWhenActive = () => {
      if (document.visibilityState !== 'visible') return
      const now = Date.now()
      if (now - lastRefresh < 15000) return
      lastRefresh = now
      void loadNotifications(undefined, true)
    }
    const interval = window.setInterval(refreshWhenActive, 30000)
    window.addEventListener('focus', refreshWhenActive)
    document.addEventListener('visibilitychange', refreshWhenActive)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', refreshWhenActive)
      document.removeEventListener('visibilitychange', refreshWhenActive)
    }
  }, [loadNotifications])

  const isProcessing = markingAll || processingId !== null

  const markAsRead = async (notificationId: string) => {
    if (!notificationId || isProcessing) return

    const target = notifications.find(
      (item) => item.id === notificationId
    )

    if (!target || target.isRead) return

    setProcessingId(notificationId)
    setFeedback(null)

    try {
      const response = await fetch('/api/notifications/mark-read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notificationId }),
      })

      let payload: { success?: boolean; message?: string } | null = null

      try {
        payload = await response.json()
      } catch {
        payload = null
      }

      if (!response.ok || payload?.success === false) {
        setFeedback({
          type: 'error',
          message:
            payload?.message ||
            'Gagal menandai notifikasi sebagai dibaca.',
        })
        return
      }

      setNotifications((previous) =>
        previous.map((item) =>
          item.id === notificationId
            ? { ...item, isRead: true }
            : item
        )
      )

      setUnreadCount((previous) => Math.max(0, previous - 1))
      setFeedback({
        type: 'success',
        message: 'Notifikasi ditandai sudah dibaca.',
      })
    } catch {
      setFeedback({
        type: 'error',
        message: 'Terjadi kesalahan jaringan saat memperbarui notifikasi.',
      })
    } finally {
      setProcessingId(null)
    }
  }

  const markAllAsRead = async () => {
    if (isProcessing || unreadCount === 0) return

    setMarkingAll(true)
    setFeedback(null)

    try {
      const response = await fetch('/api/notifications/mark-read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })

      let payload: { success?: boolean; message?: string } | null = null

      try {
        payload = await response.json()
      } catch {
        payload = null
      }

      if (!response.ok || payload?.success === false) {
        setFeedback({
          type: 'error',
          message:
            payload?.message || 'Gagal menandai semua notifikasi.',
        })
        return
      }

      setNotifications((previous) =>
        previous.map((item) => ({ ...item, isRead: true }))
      )

      setUnreadCount(0)
      setFeedback({
        type: 'success',
        message: 'Semua notifikasi sudah ditandai dibaca.',
      })
    } catch {
      setFeedback({
        type: 'error',
        message: 'Terjadi kesalahan jaringan saat memperbarui notifikasi.',
      })
    } finally {
      setMarkingAll(false)
    }
  }

  const deleteNotification = async (notificationId: string) => {
    if (!notificationId || isProcessing) return

    const target = notifications.find(
      (item) => item.id === notificationId
    )

    if (!target) return

    setProcessingId(notificationId)
    setFeedback(null)

    try {
      const response = await fetch(
        `/api/notifications?id=${encodeURIComponent(notificationId)}`,
        { method: 'DELETE' }
      )

      let payload: { success?: boolean; message?: string } | null = null

      try {
        payload = await response.json()
      } catch {
        payload = null
      }

      if (!response.ok || payload?.success === false) {
        setFeedback({
          type: 'error',
          message: payload?.message || 'Gagal menghapus notifikasi.',
        })
        return
      }

      setNotifications((previous) =>
        previous.filter((item) => item.id !== notificationId)
      )

      if (!target.isRead) {
        setUnreadCount((previous) => Math.max(0, previous - 1))
      }

      setFeedback({
        type: 'success',
        message: 'Notifikasi berhasil dihapus.',
      })
    } catch {
      setFeedback({
        type: 'error',
        message: 'Terjadi kesalahan jaringan saat menghapus notifikasi.',
      })
    } finally {
      setProcessingId(null)
    }
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#302331] px-3 py-5 text-white sm:px-6 lg:px-8">
      <div className="pointer-events-none absolute -right-24 top-10 h-64 w-64 rounded-full bg-[#D9C8D8]/10 blur-3xl" />

      <div className="relative z-10 mx-auto max-w-4xl">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#D9C8D8]/80">
              Ellaria Updates
            </p>

            <h1 className="font-[Cambria,Georgia,serif] mt-2 flex items-center gap-2.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              <span className="h-7 w-1 rounded-full bg-[#D9C8D8]" />
              Notifikasi
            </h1>

            <p className="mt-2 text-sm text-white/50">
              Semua informasi dan aktivitas terbaru akun Anda.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={() => loadNotifications()} disabled={loading} className="inline-flex h-9 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-white/70 transition hover:bg-white/[0.08] disabled:opacity-40">
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Segarkan
            </button>
            {!loading && !errorMessage && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D9C8D8]/25 bg-[#D9C8D8]/10 px-3 py-1 text-xs font-semibold text-[#F0E8F0]">
                <Bell className="h-3.5 w-3.5" />
                {unreadCount} Belum Dibaca
              </span>
            )}
          </div>
        </div>

        {feedback && (
          <div
            role={feedback.type === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            className={`mb-6 rounded-xl border px-4 py-3 text-sm ${
              feedback.type === 'success'
                ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
                : 'border-red-400/30 bg-red-500/10 text-red-200'
            }`}
          >
            {feedback.message}
          </div>
        )}

        {!loading && !errorMessage && notifications.length > 0 && (
          <div className="mb-4 flex justify-end">
            <button
              type="button"
              onClick={markAllAsRead}
              disabled={isProcessing || unreadCount === 0}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[#D9C8D8]/25 bg-[#D9C8D8]/10 px-4 text-xs font-semibold text-[#F0E8F0] transition hover:bg-[#D9C8D8]/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {markingAll ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCheck className="h-4 w-4" />
              )}
              {markingAll ? 'Memproses...' : 'Tandai Semua Dibaca'}
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-white/[0.08] bg-[#302331]/90 px-6 py-16 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-[#D9C8D8]" />
            <p className="mt-3 text-sm font-medium text-white/70">
              Memuat notifikasi...
            </p>
          </div>
        ) : errorMessage ? (
          <div
            role="alert"
            className="rounded-xl border border-red-400/25 bg-[#302331]/90 px-6 py-12 text-center shadow-xl"
          >
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-red-400/25 bg-red-500/10 text-red-300">
              <Bell className="h-5 w-5" />
            </div>

            <h2 className="text-base font-semibold text-white">
              {isUnauthorized ? 'Akses Terbatas' : 'Gagal Memuat Notifikasi'}
            </h2>

            <p className="mx-auto mt-1.5 max-w-md text-sm text-white/55">
              {errorMessage}
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => loadNotifications()}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#D9C8D8] px-4 text-sm font-semibold text-black"
              >
                <RefreshCw className="h-4 w-4" />
                Coba Lagi
              </button>

              {isUnauthorized && (
                <Link
                  href="/login"
                  className="inline-flex h-10 items-center justify-center rounded-xl border border-white/15 bg-white/[0.05] px-4 text-sm font-medium text-white/85"
                >
                  Masuk Akun
                </Link>
              )}
            </div>
          </div>
        ) : notifications.length === 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-[#302331]/90 px-6 py-14 text-center shadow-xl">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-[#D9C8D8]/25 bg-[#D9C8D8]/10 text-[#D9C8D8]">
              <Inbox className="h-5 w-5" />
            </div>

            <h2 className="text-base font-semibold text-white">
              Belum Ada Notifikasi
            </h2>

            <p className="mx-auto mt-1.5 max-w-md text-sm text-white/50">
              Jika ada informasi atau aktivitas terbaru, notifikasi akan muncul di sini.
            </p>

            <Link
              href="/"
              className="mt-6 inline-flex h-10 items-center justify-center rounded-xl bg-[#D9C8D8] px-5 text-sm font-semibold text-black"
            >
              Kembali ke Beranda
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {notifications.map((item) => {
              const isProcessingThis = processingId === item.id
              const href = getNotificationHref(item)

              return (
                <article
                  key={item.id}
                  className={`rounded-xl border p-4 transition ${
                    item.isRead
                      ? 'border-white/[0.07] bg-[#302331]/90'
                      : 'border-[#D9C8D8]/30 bg-[#D9C8D8]/[0.06]'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                        item.isRead
                          ? 'border-white/10 bg-white/[0.04] text-white/50'
                          : 'border-[#D9C8D8]/25 bg-[#D9C8D8]/10 text-[#D9C8D8]'
                      }`}
                    >
                      <Bell className="h-5 w-5" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-semibold text-white">
                          {item.title || 'Notifikasi Ellaria'}
                        </h2>

                        {!item.isRead && (
                          <span className="rounded-full border border-[#D9C8D8]/30 bg-[#D9C8D8]/10 px-2 py-0.5 text-[10px] font-semibold text-[#F0E8F0]">
                            BARU
                          </span>
                        )}
                      </div>

                      <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-white/65">
                        {item.message || 'Anda memiliki notifikasi baru.'}
                      </p>

                      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                        <span className="text-xs text-white/35">
                          {formatDate(item.createdAt)}
                        </span>

                        <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-white/45">
                          {item.type.replace(/_/g, ' ')}
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        {href && (
                          <Link
                            href={href}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-300/25 bg-rose-300/10 px-3 text-xs font-medium text-rose-200 transition hover:bg-rose-300/20"
                          >
                            Lihat postingan
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </Link>
                        )}

                        {!item.isRead && (
                          <button
                            type="button"
                            onClick={() => markAsRead(item.id)}
                            disabled={isProcessing}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#D9C8D8]/25 bg-[#D9C8D8]/10 px-3 text-xs font-medium text-[#F0E8F0] transition hover:bg-[#D9C8D8]/20 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {isProcessingThis ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Check className="h-3.5 w-3.5" />
                            )}
                            Tandai Dibaca
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => deleteNotification(item.id)}
                          disabled={isProcessing}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-400/20 bg-red-500/[0.06] px-3 text-xs font-medium text-red-300 transition hover:bg-red-500/[0.14] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {isProcessingThis ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                          Hapus
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>
    </main>
  )
}
    
