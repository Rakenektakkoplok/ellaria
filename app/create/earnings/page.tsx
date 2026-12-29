
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  ArrowDownLeft,
  Clock3,
  Coins,
  Loader2,
  RefreshCw,
  ShoppingBag,
  Wallet,
} from 'lucide-react'

type EarningStatus = 'PENDING' | 'AVAILABLE' | 'REVERSED'
type FilterStatus = 'ALL' | EarningStatus

type Earning = {
  id: string
  grossCoins: number
  creatorCoins: number
  platformCoins: number
  creatorSharePercent: string
  status: EarningStatus
  createdAt: string
  series: {
    title: string
    slug: string
  }
  chapter: {
    chapterNumber: number
    title: string | null
  }
}

type Pagination = {
  page: number
  pageSize: number
  total: number
  hasMore: boolean
}

const filters: { label: string; value: FilterStatus }[] = [
  { label: 'Semua', value: 'ALL' },
  { label: 'Tersedia', value: 'AVAILABLE' },
  { label: 'Tertunda', value: 'PENDING' },
  { label: 'Dibalikkan', value: 'REVERSED' },
]

const statusInfo: Record<
  EarningStatus,
  { label: string; className: string }
> = {
  AVAILABLE: {
    label: 'Tersedia',
    className: 'border-emerald-300/20 bg-emerald-300/10 text-emerald-200',
  },
  PENDING: {
    label: 'Tertunda',
    className: 'border-amber-300/20 bg-amber-300/10 text-amber-200',
  },
  REVERSED: {
    label: 'Dibalikkan',
    className: 'border-red-300/20 bg-red-300/10 text-red-200',
  },
}

function formatCoins(value: number) {
  return Number(value || 0).toLocaleString('id-ID')
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(new Date(value))
}

export default function CreatorEarningsPage() {
  const loadRequestRef = useRef(0)
  const [items, setItems] = useState<Earning[]>([])
  const [filter, setFilter] = useState<FilterStatus>('ALL')
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    pageSize: 20,
    total: 0,
    hasMore: false,
  })
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')

  const loadItems = useCallback(async (
    nextPage: number,
    nextFilter: FilterStatus,
    append = false
  ) => {
    const requestId = ++loadRequestRef.current

    if (append) {
      setLoadingMore(true)
    } else {
      setLoading(true)
      setItems([])
    }

    setError('')

    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        status: nextFilter,
      })

      const response = await fetch(
        `/api/creator/earnings?${params.toString()}`,
        { cache: 'no-store' }
      )

      const result = await response.json()
      if (requestId !== loadRequestRef.current) return

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Gagal memuat riwayat pendapatan.'
        )
      }

      setItems(current =>
        append
          ? [...current, ...(result.data ?? [])]
          : result.data ?? []
      )

      setPagination(result.pagination)
    } catch (err) {
      if (requestId !== loadRequestRef.current) return
      setError(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan.'
      )
    } finally {
      if (requestId === loadRequestRef.current) {
        setLoading(false)
        setLoadingMore(false)
      }
    }
  }, [])

  useEffect(() => {
    loadItems(1, filter)
  }, [filter, loadItems])

  return (
    <main className="min-h-screen bg-[#382c39] px-3 pb-24 pt-4 text-white md:pb-10">
      <div className="mx-auto max-w-4xl">
        <Link
          href="/create"
          className="mb-6 inline-flex items-center gap-2 text-sm text-[#e7a9c6]/80 transition hover:text-white"
        >
          <ArrowLeft size={17} />
          Kembali ke Create Studio
        </Link>

        <header className="mb-5">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#e7a9c6]/65">
            ELLARIA CREATOR
          </p>
          <h1 className="mt-2 font-['Cambria'] text-xl font-bold md:text-2xl">
            Riwayat Pendapatan
          </h1>
          <p className="mt-2 text-sm text-white/50">
            Lihat pembagian Coin dari setiap chapter premium.
          </p>
        </header>

        <section className="mb-5 rounded-xl border border-[#e7a9c6]/15 bg-[#382c39]/75 p-3 backdrop-blur-md sm:p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#e7a9c6]/10 text-[#e7a9c6]">
              <Wallet size={21} />
            </div>
            <div>
              <h2 className="font-['Cambria'] font-semibold">Transparansi Pendapatan</h2>
              <p className="mt-1 text-xs text-white/45">
                Setiap transaksi menampilkan pembagian saat pembelian.
              </p>
            </div>
          </div>
        </section>

        <div className="mb-4 flex gap-2 overflow-x-auto pb-2">
          {filters.map(item => (
            <button
              key={item.value}
              type="button"
              onClick={() => setFilter(item.value)}
              className={`shrink-0 rounded-full border px-4 py-2 text-xs font-medium transition ${
                filter === item.value
                  ? 'border-[#e7a9c6]/40 bg-[#e7a9c6] text-[#382c39]'
                  : 'border-white/10 bg-white/[0.04] text-white/60 hover:bg-white/10'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-5 rounded-xl border border-red-300/20 bg-red-300/10 p-4 text-sm text-red-200">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => loadItems(1, filter)}
              className="mt-3 inline-flex items-center gap-2 text-xs font-semibold"
            >
              <RefreshCw size={14} />
              Coba lagi
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex min-h-52 items-center justify-center rounded-2xl border border-white/10 bg-[#382c39]/60">
            <Loader2 className="animate-spin text-[#e7a9c6]" size={25} />
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/15 bg-[#382c39]/50 px-4 py-9 text-center">
            <Coins size={32} className="mx-auto mb-4 text-[#e7a9c6]/60" />
            <h2 className="font-['Cambria'] font-semibold">Belum ada transaksi</h2>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-white/45">
              Transaksi chapter premium yang menghasilkan bagian Creator
              akan muncul di sini.
            </p>
          </div>
        ) : (
          <section className="space-y-3">
            <div className="flex items-center justify-between text-xs text-white/45">
              <span>{pagination.total.toLocaleString('id-ID')} transaksi</span>
              <span>Terbaru lebih dahulu</span>
            </div>

            {items.map(item => {
              const status = statusInfo[item.status]

              return (
                <article
                  key={item.id}
                  className="rounded-xl border border-white/10 bg-[#382c39]/75 p-3 backdrop-blur-md transition hover:border-[#e7a9c6]/20 sm:p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate font-semibold">
                        {item.series.title}
                      </h3>
                      <p className="mt-1 text-xs text-white/50">
                        Chapter {item.chapter.chapterNumber}
                        {item.chapter.title
                          ? ` · ${item.chapter.title}`
                          : ''}
                      </p>
                    </div>

                    <span className={`shrink-0 rounded-full border px-3 py-1 text-[10px] font-semibold ${status.className}`}>
                      {status.label}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <div className="rounded-xl bg-white/[0.035] p-3">
                      <p className="text-[10px] text-white/40">
                        Bagian Creator
                      </p>
                      <p className="mt-1 flex items-center gap-1.5 text-lg font-bold text-[#e7a9c6]">
                        <Coins size={15} />
                        {formatCoins(item.creatorCoins)}
                      </p>
                    </div>

                    <div className="rounded-xl bg-white/[0.035] p-3">
                      <p className="text-[10px] text-white/40">
                        Total pembelian
                      </p>
                      <p className="mt-1 text-lg font-semibold">
                        {formatCoins(item.grossCoins)}
                      </p>
                    </div>

                    <div className="col-span-2 rounded-xl bg-white/[0.035] p-3 sm:col-span-1">
                      <p className="text-[10px] text-white/40">
                        Bagian platform
                      </p>
                      <p className="mt-1 text-lg font-semibold">
                        {formatCoins(item.platformCoins)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3 text-[11px] text-white/40">
                    <span>
                      Skema Creator: {item.creatorSharePercent}%
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock3 size={12} />
                      {formatDate(item.createdAt)}
                    </span>
                  </div>
                </article>
              )
            })}

            {pagination.hasMore && (
              <button
                type="button"
                onClick={() =>
                  loadItems(pagination.page + 1, filter, true)
                }
                disabled={loadingMore}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm font-medium text-[#e7a9c6] transition hover:bg-white/[0.08] disabled:opacity-50"
              >
                {loadingMore ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Memuat...
                  </>
                ) : (
                  <>
                    <ArrowDownLeft size={16} />
                    Muat transaksi lainnya
                  </>
                )}
              </button>
            )}
          </section>
        )}

        <p className="mt-7 rounded-xl border border-[#e7a9c6]/10 bg-[#e7a9c6]/[0.04] p-4 text-xs leading-5 text-white/45">
          Coin di halaman ini adalah saldo virtual Ellaria.
          Riwayat ini bukan bukti penarikan uang tunai. Status dan
          pembagian transaksi mengikuti catatan saat pembelian.
        </p>
      </div>
    </main>
  )
}
    
