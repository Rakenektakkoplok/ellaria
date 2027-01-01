
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  Gift,
  RefreshCw,
  Clock,
  CheckCircle2,
  Package,
  History,
  Settings,
  Eye,
} from 'lucide-react'

type Giveaway = {
  id: string
  postId: string | null
  claimLimit: number
  status: string
  createdAt: string
  claimCount: number
  selectedCount: number
  isClaimed: boolean
  myClaimStatus: string | null
  isMine: boolean
  creator: {
    id: string
    username: string
    displayName: string | null
    avatar: string | null
  }
  inventoryItem: {
    id: string
    name: string
    description: string | null
    type: string
    itemId: string | null
    value: string | null
  }
  post: {
    id: string
    content: string | null
    mediaUrls: string[]
  }
}

export default function SharingPage() {
  const [giveaways, setGiveaways] = useState<Giveaway[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const listGenerationRef = useRef(0)
  const [loadingMore, setLoadingMore] = useState(false)

  const loadGiveaways = useCallback(async (cursor?: string, silent = false) => {
    const generation = cursor ? listGenerationRef.current : ++listGenerationRef.current
    if (!cursor) setNextCursor(null)
    if (cursor) {
      setLoadingMore(true)
    } else if (!silent) {
      setLoading(true)
      setError('')
    }

    try {
      const params = new URLSearchParams({ limit: '20' })

      if (cursor) params.set('cursor', cursor)

      const response = await fetch(
        `/api/sharing/giveaways?${params.toString()}`,
        { cache: 'no-store' }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal memuat giveaway')
      }
      if (generation !== listGenerationRef.current) return

      setGiveaways((current) =>
        cursor
          ? [...current, ...(data.giveaways || [])]
          : data.giveaways || []
      )

      setNextCursor(data.nextCursor || null)
    } catch (err) {
      if (generation === listGenerationRef.current && !silent) setError(err instanceof Error ? err.message : 'Terjadi kesalahan')
    } finally {
      if (generation === listGenerationRef.current && !silent && !cursor) setLoading(false)
      if (generation === listGenerationRef.current && cursor) setLoadingMore(false)
    }
  }, [])

  useEffect(() => {
    void loadGiveaways()
  }, [loadGiveaways])

  useEffect(() => {
    let lastRefresh = Date.now()
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastRefresh < 15000) return
      lastRefresh = Date.now()
      void loadGiveaways(undefined, true)
    }
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [loadGiveaways])

  async function claimGiveaway(giveawayId: string) {
    if (busyId) return

    setBusyId(giveawayId)
    setError('')

    try {
      const response = await fetch(
        `/api/sharing/giveaways/${giveawayId}/claim`,
        { method: 'POST' }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal melakukan klaim')
      }

      await loadGiveaways()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal melakukan klaim'
      )
    } finally {
      setBusyId('')
    }
  }

  function getClaimLabel(giveaway: Giveaway) {
    if (!giveaway.isClaimed) return null

    switch (giveaway.myClaimStatus) {
      case 'CLAIMED':
        return 'Sudah diklaim'
      case 'SELECTED':
        return 'Terpilih'
      case 'NOT_SELECTED':
        return 'Tidak terpilih'
      case 'CANCELLED':
        return 'Klaim dibatalkan'
      default:
        return 'Sudah diklaim'
    }
  }

  return (
    <main className="min-h-screen bg-[#DFE6E9] px-3 pb-24 pt-4 text-[#34496f] sm:px-5">
      <div className="mx-auto max-w-3xl">
        <header className="mb-4">
          <Link
            href="/discover"
            className="mb-4 inline-flex items-center gap-2 text-xs text-[#97A7D3]/80"
          >
            <ArrowLeft size={15} />
            Discover
          </Link>

          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="mb-2 flex items-center gap-2 text-[#7185B8]">
                <Gift size={18} />
                <span className="text-[10px] font-semibold uppercase tracking-[0.2em]">
                  Community sharing
                </span>
              </div>

              <h1 className="text-xl font-bold">Sharing</h1>

              <p className="mt-2 max-w-lg text-xs leading-5 text-[#748198]">
                Temukan item yang dibagikan komunitas dan ajukan klaim
                untuk berkesempatan menerimanya.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void loadGiveaways(undefined, true)}
                className="inline-flex items-center gap-2 rounded-xl border border-[#97A7D3]/15 bg-[#97A7D3]/[0.06] px-3 py-2.5 text-xs font-medium text-[#7185B8] transition hover:bg-[#97A7D3]/[0.12]"
              >
                <RefreshCw size={14} />
                Segarkan
              </button>
              <Link
                href="/discover/sharing/history"
                className="inline-flex items-center gap-2 rounded-xl border border-[#97A7D3]/15 bg-[#F7F9FC] px-3 py-2.5 text-xs font-medium text-[#53668e] transition hover:bg-[#E7ECF5]"
              >
                <History size={15} />
                Riwayat
              </Link>

              <Link
                href="/discover/sharing/create"
                className="shrink-0 rounded-xl border border-[#97A7D3]/20 bg-[#97A7D3]/[0.08] px-3 py-2.5 text-xs font-semibold text-[#7185B8]"
              >
                Buat Giveaway
              </Link>
            </div>
          </div>
        </header>

        {error && (
          <div className="mb-4 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-xs text-red-200">
            {error}
            <button
              onClick={() => loadGiveaways()}
              className="ml-2 underline"
            >
              Coba lagi
            </button>
          </div>
        )}

        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-52 animate-pulse rounded-xl border border-[#97A7D3]/30 bg-[#F7F9FC]"
              />
            ))}
          </div>
        ) : giveaways.length === 0 ? (
          <div className="rounded-xl border border-[#97A7D3]/30 bg-white/[0.035] px-5 py-16 text-center">
            <Gift
              size={32}
              className="mx-auto mb-3 text-[#7185B8]/60"
            />
            <h2 className="font-semibold">Belum ada giveaway</h2>
            <p className="mx-auto mt-2 max-w-xs text-xs leading-5 text-[#748198]">
              Belum ada item yang sedang dibagikan. Coba periksa lagi
              nanti.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {giveaways.map((giveaway) => {
              const remaining = Math.max(
                0,
                giveaway.claimLimit - giveaway.claimCount
              )

              const claimLabel = getClaimLabel(giveaway)
              const isFull = remaining <= 0

              return (
                <article
                  key={giveaway.id}
                  className="overflow-hidden rounded-xl border border-[#97A7D3]/30 bg-[#FFFFFF]/85"
                >
                  <div className="flex items-center gap-3 p-4">
                    {giveaway.creator.avatar ? (
                      <img
                        src={giveaway.creator.avatar}
                        alt=""
                        className="h-10 w-10 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#97A7D3]/10 font-semibold text-[#7185B8]">
                        {(giveaway.creator.displayName ||
                          giveaway.creator.username)
                          .charAt(0)
                          .toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">
                        {giveaway.creator.displayName ||
                          giveaway.creator.username}
                      </p>
                      <p className="text-xs text-[#748198]">
                        @{giveaway.creator.username}
                      </p>
                    </div>

                    <span className="rounded-full border border-emerald-300/15 bg-emerald-300/[0.07] px-2.5 py-1 text-[10px] font-medium text-emerald-200">
                      Dibuka
                    </span>
                  </div>

                  {giveaway.post.mediaUrls?.length > 0 && (
                    <div className="grid grid-cols-2 gap-1">
                      {giveaway.post.mediaUrls.slice(0, 2).map(
                        (url, index) => (
                          <img
                            key={`${giveaway.id}-${index}`}
                            src={url}
                            alt="Media giveaway"
                            loading="lazy"
                            className="max-h-64 w-full bg-[#E7ECF5] object-contain"
                          />
                        )
                      )}
                    </div>
                  )}

                  <div className="p-4">
                    {giveaway.post.content && (
                      <p className="mb-4 whitespace-pre-wrap text-sm leading-6 text-[#53668e]">
                        {giveaway.post.content}
                      </p>
                    )}

                    <div className="rounded-xl border border-[#7185B8]/10 bg-[#7185B8]/[0.045] p-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#7185B8]/[0.09] text-[#7185B8]">
                          <Package size={21} />
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="text-[10px] font-medium uppercase tracking-wider text-[#7185B8]/60">
                            Item giveaway
                          </p>
                          <h3 className="mt-1 truncate text-sm font-semibold">
                            {giveaway.inventoryItem.name}
                          </h3>
                          {giveaway.inventoryItem.description && (
                            <p className="mt-1 line-clamp-2 text-xs text-[#748198]">
                              {giveaway.inventoryItem.description}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="mt-4">
                      <div className="mb-2 flex items-center justify-between text-xs">
                        <span className="text-[#64718a]">
                          Jumlah klaim
                        </span>
                        <span className="font-semibold tabular-nums">
                          {giveaway.claimCount}/{giveaway.claimLimit}
                        </span>
                      </div>

                      <div className="h-2 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-[#97A7D3] transition-all"
                          style={{
                            width: `${Math.min(
                              100,
                              (giveaway.claimCount /
                                giveaway.claimLimit) *
                                100
                            )}%`,
                          }}
                        />
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#748198]">
                        <span>
                          {remaining > 0
                            ? `${remaining} slot klaim tersisa`
                            : 'Slot klaim penuh'}
                        </span>
                        <span>
                          {giveaway.selectedCount} orang terpilih
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#97A7D3]/25 pt-4">
                      <div className="flex items-center gap-1.5 text-[10px] text-[#748198]">
                        <Clock size={13} />
                        {new Date(
                          giveaway.createdAt
                        ).toLocaleDateString('id-ID')}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/discover/sharing/${giveaway.id}`}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#97A7D3]/30 bg-[#F7F9FC] px-3 py-2.5 text-xs font-medium text-[#53668e] transition hover:bg-[#E7ECF5]"
                        >
                          <Eye size={14} />
                          Detail
                        </Link>

                        {giveaway.isMine && (
                          <Link
                            href={`/discover/sharing/${giveaway.id}/manage`}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#7185B8]/20 bg-[#7185B8]/[0.08] px-3 py-2.5 text-xs font-semibold text-[#7185B8] transition hover:bg-[#7185B8]/[0.14]"
                          >
                            <Settings size={14} />
                            Kelola
                          </Link>
                        )}

                        {claimLabel ? (
                          <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#7185B8]/15 bg-[#7185B8]/[0.07] px-3 py-2.5 text-xs font-medium text-[#7185B8]">
                            <CheckCircle2 size={14} />
                            {claimLabel}
                          </span>
                        ) : giveaway.isMine ? (
                          <span className="rounded-xl border border-[#97A7D3]/30 px-3 py-2.5 text-xs text-[#748198]">
                            Giveaway milikmu
                          </span>
                        ) : (
                          <button
                            onClick={() => claimGiveaway(giveaway.id)}
                            disabled={
                              busyId === giveaway.id || isFull
                            }
                            className="rounded-xl bg-[#97A7D3] px-4 py-2.5 text-xs font-semibold text-[#DFE6E9] transition hover:bg-[#7185B8] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {busyId === giveaway.id
                              ? 'Memproses...'
                              : isFull
                                ? 'Klaim penuh'
                                : 'Claim'}
                          </button>
                        )}
                      </div>
                    </div>

                    {giveaway.postId && (
                      <Link
                        href={`/discover/posts/${giveaway.postId}`}
                        className="mt-3 block text-center text-xs text-[#748198] transition hover:text-[#7185B8]"
                      >
                        Lihat postingan
                      </Link>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        )}

        {!loading && nextCursor && (
          <button
            onClick={() => loadGiveaways(nextCursor)}
            disabled={loadingMore}
            className="mx-auto mt-6 flex items-center gap-2 rounded-xl border border-[#97A7D3]/30 px-4 py-3 text-xs text-[#64718a] transition hover:bg-[#F7F9FC] disabled:opacity-40"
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
    
