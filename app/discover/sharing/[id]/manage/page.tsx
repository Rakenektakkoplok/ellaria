
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import {
  ArrowLeft,
  Gift,
  RefreshCw,
  Users,
  CheckCircle2,
  Clock,
  Package,
  AlertCircle,
  XCircle,
  Send,
} from 'lucide-react'

type Claim = {
  id: string
  status: string
  createdAt: string
  user: {
    id: string
    username: string
    displayName: string | null
    avatar: string | null
    level: number | null
    isBanned: boolean
  }
  delivery: {
    id: string
    status: string
    sentAt: string | null
    completedAt: string | null
  } | null
}

type Giveaway = {
  id: string
  claimLimit: number
  status: string
  createdAt: string
  inventoryItem: {
    id: string
    name: string
    type: string
  }
  claimCount: number
  selectedCount: number
}

function claimStatusLabel(status: string) {
  switch (status) {
    case 'CLAIMED':
      return 'Menunggu pilihan'
    case 'SELECTED':
      return 'Terpilih'
    case 'NOT_SELECTED':
      return 'Tidak terpilih'
    case 'CANCELLED':
      return 'Dibatalkan'
    default:
      return status
  }
}

function deliveryStatusLabel(status: string) {
  switch (status) {
    case 'WAITING_FOR_ITEM':
      return 'Menunggu item'
    case 'READY_TO_SEND':
      return 'Siap dikirim'
    case 'SENT':
      return 'Sudah dikirim'
    case 'COMPLETED':
      return 'Selesai'
    case 'CANCELLED':
      return 'Dibatalkan'
    default:
      return status
  }
}

function formatDate(value: string) {
  return new Date(value).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function ManageSharingGiveawayPage() {
  const params = useParams()
  const giveawayId = String(params.id || '')

  const [giveaway, setGiveaway] = useState<Giveaway | null>(null)
  const [claims, setClaims] = useState<Claim[]>([])
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const pendingClaims = useMemo(
    () => claims.filter(
      (claim) =>
        claim.status === 'CLAIMED' &&
        !claim.user.isBanned
    ),
    [claims]
  )

  const selectedClaims = useMemo(
    () => claims.filter((claim) => claim.status === 'SELECTED'),
    [claims]
  )

  const loadData = useCallback(async (silent = false) => {
    if (!giveawayId) return

    if (!silent) {
      setLoading(true)
      setError('')
      setMessage('')
    }

    try {
      const response = await fetch(
        `/api/sharing/giveaways/${giveawayId}/claims`,
        { cache: 'no-store' }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Gagal memuat pengelolaan giveaway.'
        )
      }

      setGiveaway(data.giveaway)
      setClaims(data.claims || [])
      if (!silent) setSelectedIds([])
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat memuat data.')
      }
    } finally {
      if (!silent) setLoading(false)
    }
  }, [giveawayId])

  useEffect(() => {
    void loadData()
  }, [loadData])

  useEffect(() => {
    let lastRefresh = Date.now()
    const refresh = () => {
      if (document.visibilityState !== 'visible' || busy) return
      if (Date.now() - lastRefresh < 15000) return
      lastRefresh = Date.now()
      void loadData(true)
    }
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [loadData, busy])

  function toggleClaim(claimId: string) {
    setSelectedIds((current) =>
      current.includes(claimId)
        ? current.filter((id) => id !== claimId)
        : [...current, claimId]
    )
  }

  function toggleAll() {
    if (selectedIds.length === pendingClaims.length) {
      setSelectedIds([])
      return
    }

    setSelectedIds(pendingClaims.map((claim) => claim.id))
  }

  async function selectRecipients() {
    if (busy || selectedIds.length === 0) return

    setBusy(true)
    setError('')
    setMessage('')

    try {
      const response = await fetch(
        `/api/sharing/giveaways/${giveawayId}/claims`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            claimIds: selectedIds,
          }),
        }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Gagal memilih penerima.'
        )
      }

      setMessage(
        `${data.selectedCount} pengguna berhasil dipilih sebagai penerima.`
      )

      await loadData()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal memilih penerima.'
      )
    } finally {
      setBusy(false)
    }
  }

  async function changeGiveawayStatus(
    action: 'CLOSE' | 'CANCEL'
  ) {
    if (busy || giveaway?.status !== 'OPEN') return

    const confirmed = window.confirm(
      action === 'CLOSE'
        ? 'Tutup giveaway sekarang? Pengguna yang belum dipilih akan ditandai tidak terpilih.'
        : 'Batalkan giveaway? Semua klaim yang belum dipilih akan dibatalkan.'
    )

    if (!confirmed) return

    setBusy(true)
    setError('')
    setMessage('')

    try {
      const response = await fetch(
        `/api/sharing/giveaways/${giveawayId}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ action }),
        }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Gagal mengubah status giveaway.'
        )
      }

      setMessage(data.message || 'Status giveaway berhasil diubah.')
      await loadData()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal mengubah status giveaway.'
      )
    } finally {
      setBusy(false)
    }
  }

  function getDeliveryLabel(claim: Claim) {
    if (!claim.delivery) return null
    return deliveryStatusLabel(claim.delivery.status)
  }

  return (
    <main className="min-h-screen bg-[#211923] px-3 pb-24 pt-4 text-white sm:px-5">
      <div className="mx-auto max-w-3xl">
        <header className="mb-4">
          <Link
            href="/discover/sharing"
            className="mb-4 inline-flex items-center gap-2 text-xs text-[#e7a9c6]/80"
          >
            <ArrowLeft size={15} />
            Kembali ke Sharing
          </Link>

          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#e7a9c6]/10 text-[#f3dce8]">
              <Gift size={21} />
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f3dce8]/60">
                Community sharing
              </p>
              <h1 className="mt-1 text-xl font-bold">
                Kelola Giveaway
              </h1>
            </div>
          </div>
        </header>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-300/15 bg-red-300/[0.07] p-3 text-xs text-red-200">
            <AlertCircle size={15} className="mt-0.5 shrink-0" />
            <span className="flex-1">{error}</span>
            <button
              onClick={() => loadData()}
              className="underline"
            >
              Coba lagi
            </button>
          </div>
        )}

        {message && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-300/15 bg-emerald-300/[0.07] p-3 text-xs text-emerald-200">
            <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
            {message}
          </div>
        )}

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-28 animate-pulse rounded-xl border border-[#e7a9c6]/15 bg-white/[0.04]"
              />
            ))}
          </div>
        ) : giveaway ? (
          <>
            <section className="rounded-xl border border-[#e7a9c6]/15 bg-[#4b3042]/85 p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#e7a9c6]/[0.09] text-[#f3dce8]">
                  <Package size={21} />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-[#f3dce8]/60">
                    Item giveaway
                  </p>
                  <h2 className="mt-1 truncate text-base font-semibold">
                    {giveaway.inventoryItem.name}
                  </h2>
                  <p className="mt-1 text-xs text-white/40">
                    {giveaway.inventoryItem.type}
                  </p>
                </div>

                <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-medium ${
                  giveaway.status === 'OPEN'
                    ? 'border-emerald-300/15 bg-emerald-300/[0.07] text-emerald-200'
                    : 'border-[#e7a9c6]/15 bg-white/[0.05] text-white/50'
                }`}>
                  {giveaway.status === 'OPEN'
                    ? 'Dibuka'
                    : giveaway.status === 'CLOSED'
                      ? 'Ditutup'
                      : giveaway.status === 'CANCELLED'
                        ? 'Dibatalkan'
                        : giveaway.status}
                </span>
              </div>

              <div className="mt-5 grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-white/[0.035] p-3">
                  <Users size={15} className="mb-2 text-[#f3dce8]/60" />
                  <p className="text-lg font-bold tabular-nums">
                    {giveaway.claimCount}
                  </p>
                  <p className="text-[10px] text-white/40">
                    Klaim
                  </p>
                </div>

                <div className="rounded-xl bg-white/[0.035] p-3">
                  <CheckCircle2 size={15} className="mb-2 text-emerald-200/60" />
                  <p className="text-lg font-bold tabular-nums">
                    {giveaway.selectedCount}
                  </p>
                  <p className="text-[10px] text-white/40">
                    Terpilih
                  </p>
                </div>

                <div className="rounded-xl bg-white/[0.035] p-3">
                  <Gift size={15} className="mb-2 text-[#f3dce8]/60" />
                  <p className="text-lg font-bold tabular-nums">
                    {giveaway.claimLimit}
                  </p>
                  <p className="text-[10px] text-white/40">
                    Batas klaim
                  </p>
                </div>
              </div>

              <p className="mt-3 flex items-center gap-1.5 text-[10px] text-white/35">
                <Clock size={12} />
                Dibuat {formatDate(giveaway.createdAt)}
              </p>
            </section>

            <section className="mt-5 rounded-xl border border-[#e7a9c6]/15 bg-[#4b3042]/85 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold">
                    Daftar pengklaim
                  </h2>
                  <p className="mt-1 text-xs text-white/40">
                    Pilih pengguna yang ingin kamu jadikan penerima.
                  </p>
                </div>

                <button
                  onClick={() => loadData()}
                  disabled={busy || loading}
                  className="inline-flex items-center gap-1.5 text-xs text-[#f3dce8]/70 disabled:opacity-40"
                >
                  <RefreshCw size={13} />
                  Muat ulang
                </button>
              </div>

              {giveaway.status === 'OPEN' && pendingClaims.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e7a9c6]/15 bg-white/[0.025] p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-white/65">
                    <input
                      type="checkbox"
                      checked={
                        selectedIds.length === pendingClaims.length &&
                        pendingClaims.length > 0
                      }
                      onChange={toggleAll}
                      disabled={busy}
                      className="h-4 w-4 accent-[#e7a9c6]"
                    />
                    Pilih semua yang tersedia
                  </label>

                  <span className="text-[10px] text-white/40">
                    {selectedIds.length} dipilih
                  </span>
                </div>
              )}

              {claims.length === 0 ? (
                <div className="py-12 text-center">
                  <Users
                    size={28}
                    className="mx-auto mb-3 text-white/25"
                  />
                  <p className="text-sm font-medium">
                    Belum ada yang mengklaim
                  </p>
                  <p className="mt-1 text-xs text-white/40">
                    Pengguna yang mengklaim giveaway akan muncul di sini.
                  </p>
                </div>
              ) : (
                <div className="mt-3 space-y-2">
                  {claims.map((claim) => {
                    const canSelect =
                      giveaway.status === 'OPEN' &&
                      claim.status === 'CLAIMED' &&
                      !claim.user.isBanned

                    const deliveryLabel = getDeliveryLabel(claim)

                    return (
                      <label
                        key={claim.id}
                        className={`flex items-start gap-3 rounded-xl border p-3 ${
                          selectedIds.includes(claim.id)
                            ? 'border-[#e7a9c6]/40 bg-[#e7a9c6]/[0.06]'
                            : 'border-white/[0.08] bg-white/[0.02]'
                        } ${canSelect ? 'cursor-pointer' : 'cursor-default'}`}
                      >
                        {canSelect ? (
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(claim.id)}
                            onChange={() => toggleClaim(claim.id)}
                            disabled={busy}
                            className="mt-1 h-4 w-4 shrink-0 accent-[#e7a9c6]"
                          />
                        ) : (
                          <div className="mt-1 h-4 w-4 shrink-0" />
                        )}

                        {claim.user.avatar ? (
                          <img
                            src={claim.user.avatar}
                            alt=""
                            className="h-10 w-10 shrink-0 rounded-full object-cover"
                          />
                        ) : (
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#e7a9c6]/10 text-sm font-semibold text-[#f3dce8]">
                            {(claim.user.displayName ||
                              claim.user.username)
                              .charAt(0)
                              .toUpperCase()}
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">
                            {claim.user.displayName ||
                              claim.user.username}
                          </p>

                          <p className="mt-0.5 text-xs text-white/40">
                            @{claim.user.username}
                            {claim.user.level !== null &&
                              ` · Level ${claim.user.level}`}
                          </p>

                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <span className={`rounded-full border px-2 py-1 text-[10px] ${
                              claim.status === 'SELECTED'
                                ? 'border-emerald-300/15 bg-emerald-300/[0.07] text-emerald-200'
                                : claim.status === 'CLAIMED'
                                  ? 'border-amber-300/15 bg-amber-300/[0.07] text-amber-200'
                                  : 'border-[#e7a9c6]/15 bg-white/[0.04] text-white/45'
                            }`}>
                              {claimStatusLabel(claim.status)}
                            </span>

                            {deliveryLabel && (
                              <span className="rounded-full border border-[#f3dce8]/15 bg-[#f3dce8]/[0.06] px-2 py-1 text-[10px] text-[#f3dce8]">
                                {deliveryLabel}
                              </span>
                            )}

                            {claim.user.isBanned && (
                              <span className="rounded-full border border-red-300/15 bg-red-300/[0.07] px-2 py-1 text-[10px] text-red-200">
                                Akun dibatasi
                              </span>
                            )}
                          </div>

                          <p className="mt-2 text-[10px] text-white/30">
                            Klaim {formatDate(claim.createdAt)}
                          </p>
                        </div>
                      </label>
                    )
                  })}
                </div>
              )}

              {giveaway.status === 'OPEN' && (
                <button
                  onClick={selectRecipients}
                  disabled={busy || selectedIds.length === 0}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#e7a9c6] px-4 py-3 text-xs font-semibold text-[#211923] transition hover:bg-[#f3dce8] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <CheckCircle2 size={15} />
                  {busy
                    ? 'Memproses...'
                    : `Pilih ${selectedIds.length} penerima`}
                </button>
              )}

              {giveaway.status === 'OPEN' &&
                pendingClaims.length === 0 &&
                claims.length > 0 && (
                  <p className="mt-4 rounded-xl bg-white/[0.03] p-3 text-center text-xs text-white/40">
                    Tidak ada klaim baru yang dapat dipilih.
                  </p>
                )}
            </section>

            <section className="mt-5 rounded-xl border border-[#e7a9c6]/15 bg-[#4b3042]/85 p-4 sm:p-5">
              <h2 className="text-sm font-semibold">
                Pengaturan giveaway
              </h2>

              <p className="mt-1 text-xs leading-5 text-white/40">
                Kamu bisa memilih penerima kapan saja selama giveaway masih dibuka.
                Menutup giveaway akan mengakhiri klaim baru dan menandai klaim
                yang belum dipilih sebagai tidak terpilih.
              </p>

              {giveaway.status === 'OPEN' ? (
                <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    onClick={() => changeGiveawayStatus('CLOSE')}
                    disabled={busy}
                    className="flex items-center justify-center gap-2 rounded-xl border border-amber-300/20 bg-amber-300/[0.07] px-4 py-3 text-xs font-semibold text-amber-200 disabled:opacity-40"
                  >
                    <XCircle size={15} />
                    Tutup giveaway
                  </button>

                  <button
                    onClick={() => changeGiveawayStatus('CANCEL')}
                    disabled={busy}
                    className="flex items-center justify-center gap-2 rounded-xl border border-red-300/20 bg-red-300/[0.07] px-4 py-3 text-xs font-semibold text-red-200 disabled:opacity-40"
                  >
                    <AlertCircle size={15} />
                    Batalkan giveaway
                  </button>
                </div>
              ) : (
                <div className="mt-4 rounded-xl border border-[#e7a9c6]/15 bg-white/[0.03] p-3 text-xs text-white/50">
                  Giveaway ini sudah tidak terbuka. Pengelolaan klaim baru
                  tidak tersedia.
                </div>
              )}
            </section>

            {selectedClaims.length > 0 && (
              <section className="mt-5 rounded-xl border border-[#f3dce8]/10 bg-[#f3dce8]/[0.035] p-4">
                <div className="flex items-center gap-2 text-[#f3dce8]">
                  <Send size={15} />
                  <h2 className="text-xs font-semibold">
                    Pengiriman hadiah
                  </h2>
                </div>
                <p className="mt-2 text-xs leading-5 text-white/45">
                  Penerima yang sudah dipilih dapat diproses melalui halaman
                  Riwayat Sharing. Siapkan item terlebih dahulu sebelum
                  mengirim hadiah.
                </p>
                <Link
                  href="/discover/sharing/history"
                  className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-[#f3dce8]"
                >
                  Buka riwayat pengiriman
                  <ArrowLeft size={13} className="rotate-180" />
                </Link>
              </section>
            )}
          </>
        ) : null}
      </div>
    </main>
  )
}
    
