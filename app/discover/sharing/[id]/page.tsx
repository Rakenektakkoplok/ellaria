
'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import {
  ArrowLeft,
  Gift,
  Package,
  Users,
  CheckCircle2,
  Clock,
  Settings,
  RefreshCw,
  AlertCircle,
  Send,
} from 'lucide-react'

type Giveaway = {
  id: string
  postId: string
  creatorId: string
  inventoryItemId: string
  claimLimit: number
  status: string
  createdAt: string
  creator: {
    id: string
    username: string
    displayName: string | null
    avatar: string | null
    role?: string
    level?: number
  }
  inventoryItem: {
    id: string
    name: string
    description: string | null
    type: string
    itemId: string | null
    value: string | null
    isTransferable: boolean
  }
  post: {
    id: string
    content: string | null
    mediaUrls: string[]
    createdAt: string
    user: {
      id: string
      username: string
      displayName: string | null
      avatar: string | null
    }
    _count: {
      likes: number
      comments: number
    }
  }
  claimCount: number
  selectedCount: number
  isMine: boolean
  isClaimed: boolean
  myClaim: {
    id: string
    status: string
    createdAt: string
  } | null
}

function claimStatusLabel(status: string) {
  switch (status) {
    case 'CLAIMED':
      return 'Klaim diajukan'
    case 'SELECTED':
      return 'Kamu terpilih'
    case 'NOT_SELECTED':
      return 'Tidak terpilih'
    case 'CANCELLED':
      return 'Klaim dibatalkan'
    default:
      return status
  }
}

function formatDate(value: string) {
  return new Date(value).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function SharingGiveawayDetailPage() {
  const params = useParams()
  const router = useRouter()
  const giveawayId = String(params.id || '')

  const [giveaway, setGiveaway] = useState<Giveaway | null>(null)
  const [loading, setLoading] = useState(true)
  const [claiming, setClaiming] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const loadGiveaway = useCallback(async (silent = false) => {
    if (!giveawayId) return

    if (!silent) {
      setLoading(true)
      setError('')
    }

    try {
      const response = await fetch(
        `/api/sharing/giveaways/${giveawayId}/detail`,
        { cache: 'no-store' }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Gagal memuat detail giveaway.'
        )
      }

      setGiveaway(data.giveaway)
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat memuat giveaway.')
      }
    } finally {
      if (!silent) setLoading(false)
    }
  }, [giveawayId])

  useEffect(() => {
    void loadGiveaway()
  }, [loadGiveaway])

  useEffect(() => {
    let lastRefresh = Date.now()
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastRefresh < 15000) return
      lastRefresh = Date.now()
      void loadGiveaway(true)
    }
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [loadGiveaway])

  async function claimGiveaway() {
    if (!giveaway || claiming) return

    setClaiming(true)
    setError('')
    setMessage('')

    try {
      const response = await fetch(
        `/api/sharing/giveaways/${giveaway.id}/claim`,
        {
          method: 'POST',
        }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Gagal mengajukan klaim.'
        )
      }

      setMessage(
        'Klaim berhasil diajukan. Tunggu pemilik giveaway memilih penerima.'
      )

      await loadGiveaway()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal mengajukan klaim.'
      )
    } finally {
      setClaiming(false)
    }
  }

  const remaining = giveaway
    ? Math.max(0, giveaway.claimLimit - giveaway.claimCount)
    : 0

  const isOpen = giveaway?.status === 'OPEN'
  const isFull = remaining <= 0

  return (
    <main className="min-h-screen bg-[#192838] px-4 pb-24 pt-24 text-white sm:px-6">
      <div className="mx-auto max-w-3xl">
        <header className="mb-6">
          <Link
            href="/discover/sharing"
            className="mb-4 inline-flex items-center gap-2 text-xs text-[#A8C9EE]/80"
          >
            <ArrowLeft size={15} />
            Kembali ke Sharing
          </Link>

          <div className="flex items-center gap-2 text-[#D6E8FA]">
            <Gift size={18} />
            <span className="text-[10px] font-semibold uppercase tracking-[0.2em]">
              Community sharing
            </span>
          </div>

          <h1 className="mt-2 text-2xl font-bold">
            Detail Giveaway
          </h1>

          <p className="mt-2 text-xs text-white/40">
            Informasi item dan status giveaway komunitas.
          </p>
        </header>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-300/15 bg-red-300/[0.07] p-3 text-xs text-red-200">
            <AlertCircle size={15} className="mt-0.5 shrink-0" />
            <span className="flex-1">{error}</span>
            <button
              onClick={() => loadGiveaway()}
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
                className="h-36 animate-pulse rounded-2xl border border-[#A8C9EE]/15 bg-white/[0.04]"
              />
            ))}
          </div>
        ) : giveaway ? (
          <>
            <section className="overflow-hidden rounded-2xl border border-[#A8C9EE]/15 bg-[#22364B]/85">
              <div className="flex items-center gap-3 p-4">
                {giveaway.creator.avatar ? (
                  <img
                    src={giveaway.creator.avatar}
                    alt=""
                    className="h-11 w-11 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#A8C9EE]/10 font-semibold text-[#D6E8FA]">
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
                  <p className="text-xs text-white/40">
                    @{giveaway.creator.username}
                  </p>
                </div>

                <span className={`rounded-full border px-2.5 py-1 text-[10px] font-medium ${
                  isOpen
                    ? 'border-emerald-300/15 bg-emerald-300/[0.07] text-emerald-200'
                    : 'border-[#A8C9EE]/15 bg-white/[0.05] text-white/45'
                }`}>
                  {isOpen
                    ? 'Dibuka'
                    : giveaway.status === 'CLOSED'
                      ? 'Ditutup'
                      : giveaway.status === 'CANCELLED'
                        ? 'Dibatalkan'
                        : giveaway.status === 'COMPLETED'
                          ? 'Selesai'
                          : giveaway.status}
                </span>
              </div>

              {giveaway.post.mediaUrls?.length > 0 && (
                <div className="space-y-1 bg-black/20">
                  {giveaway.post.mediaUrls.map((url, index) => (
                    <img
                      key={`${giveaway.id}-${index}`}
                      src={url}
                      alt={`Gambar giveaway ${index + 1}`}
                      loading="lazy"
                      className="max-h-[480px] w-full object-contain"
                    />
                  ))}
                </div>
              )}

              <div className="p-4 sm:p-5">
                {giveaway.post.content && (
                  <p className="whitespace-pre-wrap break-words text-sm leading-7 text-white/80">
                    {giveaway.post.content}
                  </p>
                )}

                <div className="mt-4 flex items-center gap-1.5 text-[10px] text-white/35">
                  <Clock size={12} />
                  Diposting {formatDate(giveaway.post.createdAt)}
                </div>
              </div>
            </section>

            <section className="mt-5 rounded-2xl border border-[#A8C9EE]/15 bg-[#22364B]/85 p-4 sm:p-5">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#A8C9EE]/[0.09] text-[#D6E8FA]">
                  <Package size={23} />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#D6E8FA]/60">
                    Item yang dibagikan
                  </p>
                  <h2 className="mt-1 break-words text-lg font-bold">
                    {giveaway.inventoryItem.name}
                  </h2>
                  <p className="mt-1 text-xs text-white/40">
                    {giveaway.inventoryItem.type}
                  </p>
                </div>
              </div>

              {giveaway.inventoryItem.description && (
                <div className="mt-4 rounded-xl bg-white/[0.035] p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-white/35">
                    Deskripsi item
                  </p>
                  <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-6 text-white/65">
                    {giveaway.inventoryItem.description}
                  </p>
                </div>
              )}

              <div className="mt-5 grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-white/[0.035] p-3">
                  <Users size={15} className="mb-2 text-[#D6E8FA]/60" />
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
                    Diproses
                  </p>
                </div>

                <div className="rounded-xl bg-white/[0.035] p-3">
                  <Gift size={15} className="mb-2 text-violet-200/60" />
                  <p className="text-lg font-bold tabular-nums">
                    {giveaway.claimLimit}
                  </p>
                  <p className="text-[10px] text-white/40">
                    Batas klaim
                  </p>
                </div>
              </div>

              <div className="mt-4">
                <div className="mb-2 flex items-center justify-between text-[10px] text-white/45">
                  <span>Kapasitas klaim</span>
                  <span>
                    {giveaway.claimCount}/{giveaway.claimLimit}
                  </span>
                </div>

                <div className="h-2 overflow-hidden rounded-full bg-white/[0.07]">
                  <div
                    className="h-full rounded-full bg-[#A8C9EE] transition-all"
                    style={{
                      width: `${Math.min(
                        100,
                        (giveaway.claimCount /
                          Math.max(1, giveaway.claimLimit)) *
                          100
                      )}%`,
                    }}
                  />
                </div>

                <p className="mt-2 text-[10px] text-white/40">
                  {isFull
                    ? 'Kuota klaim sudah penuh.'
                    : `${remaining} slot klaim masih tersedia.`}
                </p>
              </div>
            </section>

            {giveaway.isClaimed && giveaway.myClaim && (
              <section className="mt-5 rounded-2xl border border-sky-200/15 bg-sky-200/[0.05] p-4">
                <div className="flex items-center gap-2 text-[#D6E8FA]">
                  <CheckCircle2 size={17} />
                  <h2 className="text-sm font-semibold">
                    Status klaimmu
                  </h2>
                </div>

                <p className="mt-2 text-sm font-semibold">
                  {claimStatusLabel(giveaway.myClaim.status)}
                </p>

                <p className="mt-1 text-xs leading-5 text-white/45">
                  {giveaway.myClaim.status === 'CLAIMED'
                    ? 'Klaimmu sudah tercatat. Pemilik giveaway akan menentukan penerima.'
                    : giveaway.myClaim.status === 'SELECTED'
                      ? 'Kamu dipilih sebagai penerima. Periksa riwayat Sharing untuk melihat proses pengiriman.'
                      : giveaway.myClaim.status === 'NOT_SELECTED'
                        ? 'Kali ini pemilik giveaway memilih pengguna lain.'
                        : 'Klaim ini sudah dibatalkan.'}
                </p>

                <p className="mt-2 text-[10px] text-white/30">
                  Diajukan {formatDate(giveaway.myClaim.createdAt)}
                </p>

                <Link
                  href="/discover/sharing/history"
                  className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-[#D6E8FA]"
                >
                  <Clock size={14} />
                  Buka riwayat Sharing
                </Link>
              </section>
            )}

            <section className="mt-5 rounded-2xl border border-[#A8C9EE]/15 bg-[#22364B]/85 p-4 sm:p-5">
              <h2 className="text-sm font-semibold">
                {giveaway.isMine
                  ? 'Pengelolaan giveaway'
                  : 'Ikuti giveaway'}
              </h2>

              <p className="mt-2 text-xs leading-6 text-white/45">
                {giveaway.isMine
                  ? 'Ini adalah giveaway milikmu. Kamu dapat melihat daftar pengklaim dan menentukan penerima melalui halaman pengelolaan.'
                  : giveaway.isClaimed
                    ? 'Kamu sudah mengajukan klaim. Tunggu keputusan pemilik giveaway.'
                    : 'Mengajukan klaim berarti kamu ingin menjadi penerima item. Klaim bukan jaminan bahwa kamu akan terpilih.'}
              </p>

              {giveaway.isMine ? (
                <Link
                  href={`/discover/sharing/${giveaway.id}/manage`}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#A8C9EE] px-4 py-3 text-xs font-semibold text-slate-950 transition hover:bg-[#D6E8FA]"
                >
                  <Settings size={15} />
                  Kelola Giveaway
                </Link>
              ) : giveaway.isClaimed ? (
                <div className="mt-4 rounded-xl border border-sky-200/15 bg-sky-200/[0.05] p-3 text-center text-xs text-[#D6E8FA]">
                  Kamu sudah mengklaim giveaway ini.
                </div>
              ) : !isOpen ? (
                <div className="mt-4 rounded-xl border border-[#A8C9EE]/15 bg-white/[0.03] p-3 text-center text-xs text-white/45">
                  Giveaway ini sudah tidak dibuka.
                </div>
              ) : isFull ? (
                <div className="mt-4 rounded-xl border border-[#A8C9EE]/15 bg-white/[0.03] p-3 text-center text-xs text-white/45">
                  Kuota klaim sudah penuh.
                </div>
              ) : (
                <button
                  onClick={claimGiveaway}
                  disabled={claiming}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#A8C9EE] px-4 py-3 text-xs font-semibold text-slate-950 transition hover:bg-[#D6E8FA] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Send size={15} />
                  {claiming ? 'Mengajukan klaim...' : 'Claim Giveaway'}
                </button>
              )}

              <button
                onClick={() => loadGiveaway()}
                disabled={loading || claiming}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-[#A8C9EE]/15 px-4 py-3 text-xs text-white/55 transition hover:bg-white/[0.04] disabled:opacity-40"
              >
                <RefreshCw
                  size={14}
                  className={loading ? 'animate-spin' : ''}
                />
                Muat ulang detail
              </button>
            </section>

            <div className="mt-5 flex items-center justify-between text-[10px] text-white/30">
              <span>ID Giveaway</span>
              <span className="max-w-[65%] truncate">
                {giveaway.id}
              </span>
            </div>
          </>
        ) : (
          <div className="rounded-2xl border border-[#A8C9EE]/15 bg-white/[0.035] px-5 py-14 text-center">
            <Gift
              size={30}
              className="mx-auto mb-3 text-white/30"
            />
            <h2 className="text-sm font-semibold">
              Giveaway tidak ditemukan
            </h2>
            <p className="mt-2 text-xs leading-5 text-white/40">
              Giveaway mungkin sudah tidak tersedia atau tautannya tidak valid.
            </p>
            <button
              onClick={() => router.push('/discover/sharing')}
              className="mt-4 rounded-xl bg-[#A8C9EE] px-4 py-2.5 text-xs font-semibold text-slate-950"
            >
              Kembali ke Sharing
            </button>
          </div>
        )}
      </div>
    </main>
  )
}
    
