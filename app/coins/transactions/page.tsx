
'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import {
  ArrowDownLeft,
  ArrowUpRight,
  Coins,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  History,
} from 'lucide-react'

type CoinTransaction = {
  id: string
  type: string
  amount: number
  balance: number
  referenceId?: string | null
  description?: string | null
  createdAt: string
}

type Pagination = {
  page: number
  limit: number
  total: number
  totalPages: number
}

const TYPE_LABELS: Record<string, string> = {
  TOPUP: 'Top Up Koin',
  PURCHASE: 'Pembelian',
  REWARD: 'Hadiah',
  ADMIN_GRANT: 'Bonus Admin',
  REFUND: 'Pengembalian Koin',
  BONUS: 'Bonus',
}

function formatCoins(value: number) {
  return Math.abs(value).toLocaleString('id-ID')
}

function formatDate(value: string) {
  return new Date(value).toLocaleString('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

export default function CoinTransactionsPage() {
  const [transactions, setTransactions] = useState<CoinTransaction[]>([])
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
  })

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadTransactions = useCallback(async (page = 1) => {
    try {
      setLoading(true)
      setError('')

      const response = await fetch(
        `/api/coins/transactions?page=${page}&limit=20`,
        { cache: 'no-store' }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Gagal memuat riwayat transaksi.'
        )
      }

      setTransactions(
        Array.isArray(result.data) ? result.data : []
      )

      setPagination(
        result.pagination || {
          page,
          limit: 20,
          total: 0,
          totalPages: 0,
        }
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat memuat transaksi.'
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadTransactions(1)
  }, [loadTransactions])

  function changePage(nextPage: number) {
    if (
      nextPage < 1 ||
      nextPage > pagination.totalPages ||
      loading
    ) {
      return
    }

    loadTransactions(nextPage)
  }

  return (
    <main className="min-h-screen bg-[#241d27] px-3 py-5 text-slate-100">
      <div className="mx-auto max-w-4xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm text-rose-200">
              <Coins className="h-4 w-4" />
              Ellaria Wallet
            </div>

            <h1 className="text-xl font-bold font-[Cambria] md:text-2xl">
              Riwayat Transaksi Koin
            </h1>

            <p className="mt-2 text-sm text-slate-300/55">
              Lihat semua aktivitas koin di akunmu.
            </p>
          </div>

          <button
            type="button"
            onClick={() => loadTransactions(pagination.page)}
            disabled={loading}
            className="flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2 text-sm transition hover:bg-white/10 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
            />
            Refresh
          </button>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="flex items-center gap-2 text-sm text-gray-400">
              <History className="h-4 w-4" />
              Total Transaksi
            </div>
            <p className="mt-2 text-xl font-bold font-[Cambria]">
              {pagination.total.toLocaleString('id-ID')}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="flex items-center gap-2 text-sm text-gray-400">
              <Coins className="h-4 w-4" />
              Halaman
            </div>
            <p className="mt-2 text-xl font-bold font-[Cambria]">
              {pagination.totalPages > 0
                ? `${pagination.page}/${pagination.totalPages}`
                : '0'}
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-5 rounded-xl border border-red-500/20 bg-red-500/10 p-4">
            <p className="text-sm text-red-300">{error}</p>

            <button
              type="button"
              onClick={() => loadTransactions(pagination.page)}
              className="mt-3 text-sm font-medium text-red-200 underline"
            >
              Coba lagi
            </button>
          </div>
        )}

        <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
          <div className="border-b border-white/10 px-4 py-4">
            <h2 className="font-semibold">Aktivitas Koin</h2>
            <p className="mt-1 text-xs text-slate-400/45">
              Transaksi terbaru ditampilkan lebih dahulu.
            </p>
          </div>

          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 p-12 text-gray-400">
              <RefreshCw className="h-7 w-7 animate-spin" />
              <p className="text-sm">Memuat transaksi...</p>
            </div>
          ) : transactions.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12 text-center">
              <div className="mb-4 rounded-full bg-white/5 p-4">
                <History className="h-8 w-8 text-gray-500" />
              </div>

              <h3 className="font-semibold">
                Belum Ada Transaksi
              </h3>

              <p className="mt-2 max-w-xs text-sm text-gray-500">
                Aktivitas koinmu akan muncul di halaman ini
                setelah ada transaksi.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/10">
              {transactions.map((transaction) => {
                const isIncoming = transaction.amount > 0

                return (
                  <article
                    key={transaction.id}
                    className="flex items-center gap-3 px-4 py-4 transition hover:bg-white/[0.03]"
                  >
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                        isIncoming
                          ? 'bg-emerald-500/10 text-emerald-400'
                          : 'bg-red-500/10 text-red-400'
                      }`}
                    >
                      {isIncoming ? (
                        <ArrowDownLeft className="h-5 w-5" />
                      ) : (
                        <ArrowUpRight className="h-5 w-5" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-sm font-semibold">
                        {TYPE_LABELS[transaction.type] ||
                          transaction.type}
                      </h3>

                      <p className="mt-1 break-words text-xs text-gray-400">
                        {transaction.description ||
                          'Transaksi koin Ellaria'}
                      </p>

                      <p className="mt-1 text-xs text-gray-500">
                        {formatDate(transaction.createdAt)}
                      </p>

                      <p className="mt-1 text-xs text-gray-500">
                        Saldo setelah transaksi:{' '}
                        {formatCoins(transaction.balance)} koin
                      </p>
                    </div>

                    <div className="shrink-0 text-right">
                      <p
                        className={`font-bold ${
                          isIncoming
                            ? 'text-emerald-400'
                            : 'text-red-400'
                        }`}
                      >
                        {isIncoming ? '+' : '-'}
                        {formatCoins(transaction.amount)}
                      </p>

                      <p className="mt-1 text-xs text-gray-500">
                        Koin
                      </p>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>

        {pagination.totalPages > 1 && (
          <div className="mt-5 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => changePage(pagination.page - 1)}
              disabled={loading || pagination.page <= 1}
              className="flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2 text-sm transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
              Sebelumnya
            </button>

            <span className="text-xs text-gray-400">
              Halaman {pagination.page} dari {pagination.totalPages}
            </span>

            <button
              type="button"
              onClick={() => changePage(pagination.page + 1)}
              disabled={
                loading ||
                pagination.page >= pagination.totalPages
              }
              className="flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2 text-sm transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Selanjutnya
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="mt-6">
          <Link
            href="/profile"
            className="text-sm text-[#d9b8cf] transition hover:text-[#C3DCF7]"
          >
            ← Kembali ke Profil
          </Link>
        </div>
      </div>
    </main>
  )
}
