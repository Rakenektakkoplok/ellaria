
'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  Gift,
  Package,
  RefreshCw,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Send,
  AlertCircle,
} from 'lucide-react'

type Direction = 'all' | 'incoming' | 'outgoing'

type Delivery = {
  id: string
  giveawayId: string
  claimId: string
  senderId: string
  recipientId: string
  status: string
  sentAt: string | null
  completedAt: string | null
  createdAt: string
  direction: 'incoming' | 'outgoing'
  isIncoming: boolean
  isOutgoing: boolean
  sender: {
    id: string
    username: string
    displayName: string | null
    avatar: string | null
  }
  recipient: {
    id: string
    username: string
    displayName: string | null
    avatar: string | null
  }
  giveaway: {
    id: string
    postId: string | null
    status: string
    inventoryItem: {
      id: string
      name: string
      description: string | null
      type: string
      itemId: string
      value: number
    }
  }
  claim: {
    id: string
    status: string
    createdAt: string
  }
  inventoryTransfer: {
    id: string
    transferredAt: string
  } | null
}

const TABS: { label: string; value: Direction }[] = [
  { label: 'Semua', value: 'all' },
  { label: 'Hadiah masuk', value: 'incoming' },
  { label: 'Hadiah keluar', value: 'outgoing' },
]

function getStatus(status: string) {
  switch (status) {
    case 'WAITING_FOR_ITEM':
      return {
        label: 'Menunggu item',
        color: 'text-amber-200 bg-amber-300/10 border-amber-200/15',
      }
    case 'READY_TO_SEND':
      return {
        label: 'Siap dikirim',
        color: 'text-[#D6E8FA] bg-[#A8C9EE]/10 border-sky-200/15',
      }
    case 'SENT':
      return {
        label: 'Sudah dikirim',
        color: 'text-violet-200 bg-violet-300/10 border-violet-200/15',
      }
    case 'COMPLETED':
      return {
        label: 'Selesai',
        color: 'text-emerald-200 bg-emerald-300/10 border-emerald-200/15',
      }
    case 'CANCELLED':
      return {
        label: 'Dibatalkan',
        color: 'text-red-200 bg-red-300/10 border-red-200/15',
      }
    default:
      return {
        label: status,
        color: 'text-white/60 bg-white/5 border-[#A8C9EE]/15',
      }
  }
}

function formatDate(date: string) {
  return new Date(date).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function SharingHistoryPage() {
  const [direction, setDirection] = useState<Direction>('all')
  const [deliveries, setDeliveries] = useState<Delivery[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [nextCursor, setNextCursor] = useState<string | null>(null)

  const loadHistory = useCallback(
    async (cursor?: string, silent = false) => {
      if (cursor) {
        setLoadingMore(true)
      } else if (!silent) {
        setLoading(true)
        setError('')
      }

      try {
        const params = new URLSearchParams({
          direction,
          limit: '20',
        })

        if (cursor) params.set('cursor', cursor)

        const response = await fetch(
          `/api/sharing/deliveries?${params.toString()}`,
          { cache: 'no-store' }
        )

        const data = await response.json()

        if (!response.ok || !data.success) {
          throw new Error(
            data.message || 'Gagal memuat riwayat hadiah'
          )
        }

        setDeliveries((current) =>
          cursor
            ? [...current, ...(data.deliveries || [])]
            : data.deliveries || []
        )

        setNextCursor(data.pagination?.nextCursor || null)
      } catch (err) {
        if (!silent) setError(err instanceof Error ? err.message : 'Terjadi kesalahan')
      } finally {
        if (!silent && !cursor) setLoading(false)
        if (cursor) setLoadingMore(false)
      }
    },
    [direction]
  )

  useEffect(() => {
    void loadHistory()
  }, [loadHistory])

  useEffect(() => {
    let lastRefresh = Date.now()
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastRefresh < 15000) return
      lastRefresh = Date.now()
      void loadHistory(undefined, true)
    }
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [loadHistory])

  async function performAction(
    deliveryId: string,
    action: 'prepare' | 'send' | 'complete'
  ) {
    if (busyId) return

    setBusyId(deliveryId)
    setError('')

    try {
      const response = await fetch(
        `/api/sharing/deliveries/${deliveryId}/${action}`,
        { method: 'POST' }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Tindakan gagal diproses'
        )
      }

      await loadHistory()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal memproses tindakan'
      )
    } finally {
      setBusyId('')
    }
  }

  function renderAction(delivery: Delivery) {
    const isBusy = busyId === delivery.id

    if (
      delivery.isOutgoing &&
      delivery.status === 'WAITING_FOR_ITEM'
    ) {
      return (
        <button
          onClick={() =>
            performAction(delivery.id, 'prepare')
          }
          disabled={!!busyId}
          className="flex items-center justify-center gap-2 rounded-xl bg-[#A8C9EE] px-4 py-2.5 text-xs font-semibold text-slate-950 disabled:opacity-40"
        >
          <Package size={14} />
          {isBusy ? 'Memproses...' : 'Siapkan item'}
        </button>
      )
    }

    if (
      delivery.isOutgoing &&
      delivery.status === 'READY_TO_SEND'
    ) {
      return (
        <button
          onClick={() =>
            performAction(delivery.id, 'send')
          }
          disabled={!!busyId}
          className="flex items-center justify-center gap-2 rounded-xl bg-[#A8C9EE] px-4 py-2.5 text-xs font-semibold text-slate-950 disabled:opacity-40"
        >
          <Send size={14} />
          {isBusy ? 'Mengirim...' : 'Kirim hadiah'}
        </button>
      )
    }

    if (
      delivery.isIncoming &&
      delivery.status === 'SENT'
    ) {
      return (
        <button
          onClick={() =>
            performAction(delivery.id, 'complete')
          }
          disabled={!!busyId}
          className="flex items-center justify-center gap-2 rounded-xl bg-emerald-300 px-4 py-2.5 text-xs font-semibold text-slate-950 disabled:opacity-40"
        >
          <CheckCircle2 size={14} />
          {isBusy ? 'Memproses...' : 'Konfirmasi diterima'}
        </button>
      )
    }

    return null
  }

  return (
    <main className="min-h-screen bg-[#192838] px-4 pb-24 pt-24 text-white sm:px-6">
      <div className="mx-auto max-w-3xl">
        <header className="mb-6">
          <Link
            href="/discover/sharing"
            className="mb-4 inline-flex items-center gap-2 text-xs text-[#A8C9EE]/80"
          >
            <ArrowLeft size={15} />
            Sharing
          </Link>

          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#A8C9EE]/10 text-[#D6E8FA]">
              <Gift size={21} />
            </div>
            <div>
              <h1 className="text-2xl font-bold">
                Riwayat Sharing
              </h1>
              <p className="mt-1 text-xs text-white/45">
                Pantau hadiah yang kamu terima dan kirim.
              </p>
            </div>
          </div>
        </header>

        <div className="mb-5 flex gap-2 overflow-x-auto rounded-xl border border-[#A8C9EE]/15 bg-white/[0.025] p-1">
          {TABS.map((tab) => (
            <button
              key={tab.value}
              onClick={() => setDirection(tab.value)}
              className={`shrink-0 rounded-lg px-3 py-2.5 text-xs font-medium transition ${
                direction === tab.value
                  ? 'bg-[#A8C9EE] text-slate-950'
                  : 'text-white/50 hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-300/15 bg-red-300/[0.07] p-3 text-xs text-red-200">
            <AlertCircle size={15} className="mt-0.5 shrink-0" />
            <div className="flex-1">{error}</div>
            <button
              onClick={() => loadHistory()}
              className="underline"
            >
              Coba lagi
            </button>
          </div>
        )}

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-36 animate-pulse rounded-2xl border border-[#A8C9EE]/15 bg-white/[0.04]"
              />
            ))}
          </div>
        ) : deliveries.length === 0 ? (
          <div className="rounded-2xl border border-[#A8C9EE]/15 bg-white/[0.035] px-5 py-16 text-center">
            <Gift
              size={32}
              className="mx-auto mb-3 text-[#D6E8FA]/60"
            />
            <h2 className="font-semibold">
              Belum ada riwayat hadiah
            </h2>
            <p className="mx-auto mt-2 max-w-xs text-xs leading-5 text-white/45">
              Riwayat hadiah masuk dan keluar akan muncul di sini.
            </p>
            <Link
              href="/discover/sharing"
              className="mt-5 inline-flex rounded-xl border border-sky-200/20 px-4 py-2.5 text-xs font-medium text-[#D6E8FA]"
            >
              Jelajahi Sharing
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {deliveries.map((delivery) => {
              const status = getStatus(delivery.status)
              const person = delivery.isIncoming
                ? delivery.sender
                : delivery.recipient

              return (
                <article
                  key={delivery.id}
                  className="rounded-2xl border border-[#A8C9EE]/15 bg-[#22364B]/85 p-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#A8C9EE]/[0.09] text-[#D6E8FA]">
                      <Package size={21} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-sm font-semibold">
                        {delivery.giveaway.inventoryItem.name}
                      </h2>

                      <p className="mt-1 text-xs text-white/45">
                        {delivery.isIncoming
                          ? 'Dikirim oleh '
                          : 'Dikirim kepada '}
                        <span className="font-medium text-white/75">
                          {person.displayName || person.username}
                        </span>
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2.5 py-1 text-[10px] font-medium ${status.color}`}
                        >
                          {status.label}
                        </span>

                        <span className="inline-flex items-center gap-1 text-[10px] text-white/35">
                          {delivery.isIncoming ? (
                            <ArrowDownLeft size={12} />
                          ) : (
                            <ArrowUpRight size={12} />
                          )}
                          {delivery.isIncoming
                            ? 'Hadiah masuk'
                            : 'Hadiah keluar'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-3">
                    <div className="text-[10px] text-white/40">
                      <div className="flex items-center gap-1.5">
                        <Clock size={12} />
                        {formatDate(delivery.createdAt)}
                      </div>

                      {delivery.sentAt && (
                        <p className="mt-1">
                          Dikirim: {formatDate(delivery.sentAt)}
                        </p>
                      )}

                      {delivery.completedAt && (
                        <p className="mt-1">
                          Selesai: {formatDate(delivery.completedAt)}
                        </p>
                      )}
                    </div>

                    {renderAction(delivery)}
                  </div>

                  {delivery.giveaway.postId && (
                    <Link
                      href={`/discover/posts/${delivery.giveaway.postId}`}
                      className="mt-3 block border-t border-white/[0.07] pt-3 text-center text-xs text-white/40 transition hover:text-[#D6E8FA]"
                    >
                      Lihat postingan giveaway
                    </Link>
                  )}
                </article>
              )
            })}
          </div>
        )}

        {!loading && nextCursor && (
          <button
            onClick={() => loadHistory(nextCursor)}
            disabled={loadingMore}
            className="mx-auto mt-6 flex items-center gap-2 rounded-xl border border-[#A8C9EE]/15 px-4 py-3 text-xs text-white/60 transition hover:bg-white/[0.04] disabled:opacity-40"
          >
            <RefreshCw
              size={14}
              className={loadingMore ? 'animate-spin' : ''}
            />
            {loadingMore ? 'Memuat...' : 'Muat lebih banyak'}
          </button>
        )}
      </div>
    </main>
  )
}
    
