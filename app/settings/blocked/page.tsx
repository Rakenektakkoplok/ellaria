
'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import {
  ArrowLeft,
  Ban,
  ChevronDown,
  Loader2,
  ShieldCheck,
  UserCircle2,
  UserX,
} from 'lucide-react'

type BlockedUser = {
  id: string
  username: string
  displayName: string | null
  avatar: string | null
  role?: string
  level?: number
}

type BlockedItem = {
  blockId: string
  blockedAt: string
  user: BlockedUser
}

type Pagination = {
  total: number
  limit: number
  hasMore: boolean
  nextCursor: string | null
}

export default function BlockedUsersPage() {
  const router = useRouter()
  const { status } = useSession()

  const [items, setItems] = useState<BlockedItem[]>([])
  const [pagination, setPagination] = useState<Pagination | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [processingId, setProcessingId] = useState<string | null>(null)

  const fetchBlockedUsers = useCallback(async (cursor?: string) => {
    const isNextPage = Boolean(cursor)

    if (isNextPage) {
      setLoadingMore(true)
    } else {
      setLoading(true)
      setError('')
    }

    try {
      const params = new URLSearchParams({ limit: '20' })

      if (cursor) {
        params.set('cursor', cursor)
      }

      const response = await fetch(
        `/api/users/blocked?${params.toString()}`,
        { cache: 'no-store' }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal memuat daftar blokir')
      }

      const newItems: BlockedItem[] = result.data || []

      setItems((previous) =>
        isNextPage
          ? [...previous, ...newItems]
          : newItems
      )

      setPagination(result.pagination || null)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat memuat data'
      )
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [])

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login')
    }

    if (status === 'authenticated') {
      fetchBlockedUsers()
    }
  }, [status, router, fetchBlockedUsers])

  const handleUnblock = async (user: BlockedUser) => {
    const confirmed = window.confirm(
      `Buka blokir ${user.displayName || user.username}?`
    )

    if (!confirmed) return

    setProcessingId(user.id)
    setError('')

    try {
      const response = await fetch(
        `/api/users/${encodeURIComponent(user.id)}/block`,
        { method: 'DELETE' }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal membuka blokir')
      }

      setItems((previous) =>
        previous.filter((item) => item.user.id !== user.id)
      )

      setPagination((previous) =>
        previous
          ? {
              ...previous,
              total: Math.max(0, previous.total - 1),
            }
          : previous
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal membuka blokir pengguna'
      )
    } finally {
      setProcessingId(null)
    }
  }

  if (status === 'loading' || status === 'unauthenticated') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#211923] text-white">
        <Loader2 className="h-5 w-5 animate-spin text-[#F0B7C8]" />
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#211923] px-4 pb-28 pt-6 text-white">
      <div className="mx-auto max-w-2xl">
        <Link
          href="/settings"
          className="liquid-glass mb-4 inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm text-white/70 transition hover:text-[#F7DCE5]"
        >
          <ArrowLeft className="h-4 w-4" />
          Pengaturan
        </Link>

        <header className="mb-4">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-[#F0B7C8]/20 bg-[#F0B7C8]/[0.09] text-[#F7DCE5]">
            <Ban className="h-5 w-5" />
          </div>

          <div className="flex items-center justify-between gap-3">
            <h1 className="font-[Cambria,Georgia,serif] text-xl font-bold tracking-tight">
              Pengguna yang Diblokir
            </h1>

            <span className="shrink-0 rounded-lg bg-[#F0B7C8]/[0.09] px-2.5 py-1 text-xs font-medium text-[#F7DCE5]">
              {pagination?.total ?? 0} akun
            </span>
          </div>

          <p className="mt-2 text-sm leading-6 text-white/50">
            Kelola akun yang tidak ingin berinteraksi denganmu.
          </p>
        </header>

        {error && (
          <div className="mb-4 rounded-xl border border-red-400/20 bg-red-400/[0.07] p-3 text-sm text-red-200">
            {error}
            <button
              onClick={() => fetchBlockedUsers()}
              className="ml-2 font-semibold underline"
            >
              Coba lagi
            </button>
          </div>
        )}

        <section className="liquid-glass overflow-hidden rounded-xl">
          {loading ? (
            <div className="flex items-center justify-center gap-2 p-10 text-sm text-white/45">
              <Loader2 className="h-4 w-4 animate-spin text-[#F0B7C8]" />
              Memuat daftar pengguna...
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center px-5 py-12 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#F0B7C8]/[0.08] text-[#F0B7C8]">
                <UserX className="h-5 w-5" />
              </div>

              <h2 className="text-sm font-semibold text-white/85">
                Belum ada pengguna yang diblokir
              </h2>

              <p className="mt-1 max-w-xs text-xs leading-5 text-white/45">
                Akun yang kamu blokir nantinya akan muncul di halaman ini.
              </p>
            </div>
          ) : (
            <div>
              {items.map((item, index) => {
                const user = item.user
                const isProcessing = processingId === user.id

                return (
                  <div
                    key={item.blockId}
                    className={`flex items-center gap-3 p-3.5 sm:p-4 ${
                      index !== items.length - 1
                        ? 'border-b border-white/[0.08]'
                        : ''
                    }`}
                  >
                    <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full border border-white/10 bg-[#F0B7C8]/[0.09]">
                      {user.avatar ? (
                        <img
                          src={user.avatar}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[#F7DCE5]">
                          <UserCircle2 className="h-5 w-5" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-white/90">
                        {user.displayName || user.username}
                      </p>
                      <p className="truncate text-xs text-white/45">
                        @{user.username}
                      </p>
                    </div>

                    <button
                      onClick={() => handleUnblock(user)}
                      disabled={isProcessing}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#F0B7C8]/20 bg-[#F0B7C8]/[0.08] px-3 py-2 text-xs font-medium text-[#F7DCE5] transition hover:bg-[#F0B7C8]/[0.16] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isProcessing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ShieldCheck className="h-3.5 w-3.5" />
                      )}
                      {isProcessing ? 'Memproses' : 'Buka blokir'}
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        {pagination?.hasMore && (
          <button
            onClick={() =>
              pagination.nextCursor &&
              fetchBlockedUsers(pagination.nextCursor)
            }
            disabled={loadingMore}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-white/65 transition hover:bg-white/[0.06] disabled:opacity-50"
          >
            {loadingMore ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
            {loadingMore ? 'Memuat...' : 'Muat lebih banyak'}
          </button>
        )}

        <p className="mt-5 text-center text-xs leading-5 text-white/35">
          Membuka blokir tidak otomatis mengembalikan hubungan mengikuti.
        </p>
      </div>
    </main>
  )
}
    
