
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  Coins,
  RefreshCw,
  ArrowLeft,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Upload,
  Image as ImageIcon,
  Clock,
  X,
  Wallet,
  History,
  ArrowDownLeft,
  ArrowUpRight,
} from 'lucide-react'

type CoinPackage = {
  id: string
  name: string
  description: string | null
  coins: number
  price: number
}

type CoinTransaction = {
  id: string
  type: string
  amount: number
  balance: number
  description: string | null
  createdAt: string
}

type PaymentResult = {
  paymentId: string
  amount: number
  status: string
  provider: string
  checkoutUrl: string | null
  qrUrl: string | null
  expiredAt: string | null
  instructions?: string
  proofImage?: string | null
}

type PaymentHistoryItem = {
  id: string
  amount: number
  status: string
  provider: string | null
  createdAt: string
  expiresAt?: string | null
  proofImage?: string | null
  checkoutUrl?: string | null
  qrUrl?: string | null
  instructions?: string | null
  package: { name: string; coins: number }
}

function formatRupiah(value: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value)
}

function formatCoins(value: number) {
  return value.toLocaleString('id-ID')
}

function formatDate(value: string) {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return '-'

  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function getStatusLabel(status: string) {
  const labels: Record<string, string> = {
    PENDING: 'Menunggu pembayaran',
    PAID: 'Pembayaran berhasil',
    REJECTED: 'Pembayaran ditolak',
    EXPIRED: 'Kedaluwarsa',
    FAILED: 'Pembayaran gagal',
    CANCELLED: 'Dibatalkan',
  }

  return labels[status] || status
}

export default function CoinsPage() {
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [packages, setPackages] = useState<CoinPackage[]>([])
  const [balance, setBalance] = useState<number | null>(null)
  const [isUnlimited, setIsUnlimited] = useState(false)
  const [transactions, setTransactions] = useState<CoinTransaction[]>([])
  const [paymentHistory, setPaymentHistory] = useState<PaymentHistoryItem[]>([])
  const [paymentHistoryPage, setPaymentHistoryPage] = useState(1)
  const [paymentHistoryTotalPages, setPaymentHistoryTotalPages] = useState(1)
  const [paymentHistoryLoading, setPaymentHistoryLoading] = useState(false)
  const [historyPage, setHistoryPage] = useState(1)
  const [historyTotalPages, setHistoryTotalPages] = useState(1)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [selectedId, setSelectedId] = useState('')
  const [payment, setPayment] = useState<PaymentResult | null>(null)
  const [proofFile, setProofFile] = useState<File | null>(null)
  const [proofPreview, setProofPreview] = useState('')
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadPackages = useCallback(async () => {
    try {
      setLoading(true)
      setError('')

      const response = await fetch('/api/coins/packages', {
        cache: 'no-store',
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Gagal mengambil paket koin.'
        )
      }

      const data = Array.isArray(result.data)
        ? result.data
        : []

      setPackages(data)
      setSelectedId((current) =>
        data.some((item: CoinPackage) => item.id === current)
          ? current
          : data[0]?.id || ''
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan.'
      )
    } finally {
      setLoading(false)
    }
  }, [])

  const loadAccountData = useCallback(async (pageNumber = 1, append = false) => {
    try {
      setHistoryLoading(true)
      const [balanceResponse, historyResponse] = await Promise.all([
        fetch('/api/coins/balance', { cache: 'no-store' }),
        fetch(`/api/coins/transactions?page=${pageNumber}&limit=10`, { cache: 'no-store' }),
      ])
      const [balanceResult, historyResult] = await Promise.all([
        balanceResponse.json(),
        historyResponse.json(),
      ])
      if (!balanceResponse.ok || !balanceResult.success) {
        throw new Error(balanceResult.message || 'Gagal mengambil saldo koin.')
      }
      if (!historyResponse.ok || !historyResult.success) {
        throw new Error(historyResult.message || 'Gagal mengambil riwayat transaksi.')
      }
      setBalance(Number(balanceResult.balance) || 0)
      setIsUnlimited(Boolean(balanceResult.isUnlimited))
      setTransactions((current) => append
        ? [...current, ...(Array.isArray(historyResult.data) ? historyResult.data : [])]
        : (Array.isArray(historyResult.data) ? historyResult.data : [])
      )
      setHistoryPage(pageNumber)
      setHistoryTotalPages(Number(historyResult.pagination?.totalPages) || 1)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data koin.')
    } finally {
      setHistoryLoading(false)
    }
  }, [])

  const loadPaymentHistory = useCallback(async (pageNumber = 1, append = false) => {
    try {
      setPaymentHistoryLoading(true)
      const response = await fetch(`/api/payments?page=${pageNumber}&limit=8`, { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal memuat riwayat pembayaran.')
      const rows = Array.isArray(result.data) ? result.data : []
      setPaymentHistory((current) => append ? [...current, ...rows] : rows)
      setPaymentHistoryPage(Number(result.pagination?.page) || pageNumber)
      setPaymentHistoryTotalPages(Number(result.pagination?.totalPages) || 1)
    } catch (err) {
      console.error('COIN PAYMENT HISTORY ERROR:', err)
    } finally {
      setPaymentHistoryLoading(false)
    }
  }, [])

  useEffect(() => {
    loadPackages()
    loadAccountData()
    loadPaymentHistory()
  }, [loadPackages, loadAccountData, loadPaymentHistory])

  useEffect(() => {
    return () => {
      if (proofPreview.startsWith('blob:')) {
        URL.revokeObjectURL(proofPreview)
      }
    }
  }, [proofPreview])

  async function createPayment() {
    if (!selectedId || creating) return

    try {
      setCreating(true)
      setError('')
      setNotice('')
      setPayment(null)
      clearProof()

      const response = await fetch('/api/payments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          packageId: selectedId,
          method: 'BANK_TRANSFER',
        }),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Gagal membuat pembayaran.'
        )
      }

      const nextPayment: PaymentResult = {
        paymentId: result.paymentId,
        amount: result.amount,
        status: result.status || 'PENDING',
        provider: result.provider || '',
        checkoutUrl: result.checkoutUrl || null,
        qrUrl: result.qrUrl || null,
        expiredAt: result.expiredAt || null,
        instructions: result.instructions || '',
        proofImage: null,
      }

      setPayment(nextPayment)

      if (nextPayment.checkoutUrl) {
        window.location.assign(nextPayment.checkoutUrl)
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Pembayaran gagal dibuat.'
      )
    } finally {
      setCreating(false)
    }
  }

  function clearProof() {
    setProofFile(null)
    setProofPreview((current) => {
      if (current.startsWith('blob:')) {
        URL.revokeObjectURL(current)
      }
      return ''
    })

    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  function selectProof(file?: File) {
    setError('')
    setNotice('')

    if (!file) return

    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/webp',
    ]

    if (!allowedTypes.includes(file.type)) {
      setError('Format bukti harus JPG, PNG, atau WEBP.')
      return
    }

    if (file.size > 3 * 1024 * 1024) {
      setError('Ukuran bukti maksimal 3 MB.')
      return
    }

    clearProof()
    setProofFile(file)
    setProofPreview(URL.createObjectURL(file))
  }

  async function uploadProof() {
    if (!payment || !proofFile || uploading) return

    try {
      setUploading(true)
      setError('')
      setNotice('')

      const base64 = await new Promise<string>(
        (resolve, reject) => {
          const reader = new FileReader()

          reader.onload = () => {
            if (typeof reader.result !== 'string') {
              reject(new Error('Gagal membaca gambar.'))
              return
            }

            resolve(reader.result)
          }

          reader.onerror = () => {
            reject(new Error('Gagal membaca file gambar.'))
          }

          reader.readAsDataURL(proofFile)
        }
      )

      const uploadResponse = await fetch('/api/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          file: base64,
          fileName: proofFile.name,
          mimeType: proofFile.type,
          folder: 'proofs',
        }),
      })

      const uploadResult = await uploadResponse.json()

      if (
        !uploadResponse.ok ||
        !uploadResult.success ||
        !uploadResult.data?.storageKey
      ) {
        throw new Error(
          uploadResult.message || 'Gagal mengunggah bukti.'
        )
      }

      const proofResponse = await fetch(
        `/api/payments/${encodeURIComponent(payment.paymentId)}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            storageKey: uploadResult.data.storageKey,
          }),
        }
      )

      const proofResult = await proofResponse.json()

      if (!proofResponse.ok || !proofResult.success) {
        throw new Error(
          proofResult.message || 'Gagal mengirim bukti pembayaran.'
        )
      }

      setPayment((current) =>
        current
          ? { ...current, proofImage: uploadResult.data.storageKey }
          : current
      )

      clearProof()
      setNotice(
        'Bukti berhasil dikirim. Pembayaran menunggu pemeriksaan admin.'
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal mengirim bukti pembayaran.'
      )
    } finally {
      setUploading(false)
    }
  }

  async function checkPaymentStatus() {
    if (!payment || checking) return

    try {
      setChecking(true)
      setError('')
      setNotice('')

      const response = await fetch(
        `/api/payments/${encodeURIComponent(payment.paymentId)}`,
        { cache: 'no-store' }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Gagal memeriksa pembayaran.'
        )
      }

      const data = result.data

      setPayment((current) =>
        current
          ? {
              ...current,
              status: data.status || current.status,
              proofImage: data.proofImage || null,
              expiredAt: data.expiresAt || current.expiredAt,
            }
          : current
      )

      setNotice('Status pembayaran berhasil diperbarui.')
      await Promise.all([loadAccountData(), loadPaymentHistory()])
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal memeriksa status pembayaran.'
      )
    } finally {
      setChecking(false)
    }
  }

  const selectedPackage = packages.find(
    (item) => item.id === selectedId
  )

  const isManual = payment?.provider.toLowerCase() === 'manual'
  const isPending = payment?.status === 'PENDING'
  const isExpired =
    !!payment?.expiredAt &&
    new Date(payment.expiredAt).getTime() <= Date.now()

  const canUploadProof =
    !!payment &&
    isManual &&
    isPending &&
    !payment.proofImage &&
    !isExpired

  return (
    <main className="min-h-screen bg-[#172536] px-3 pb-24 pt-4 text-white sm:px-6">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/shop"
          className="mb-7 inline-flex items-center gap-2 text-sm text-white/50 transition hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Shop
        </Link>

        <header className="mb-5">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-sky-400/15 text-sky-200">
            <Coins className="h-6 w-6" />
          </div>

          <h1 className="text-xl font-bold font-[Cambria]">Ellaria Coin</h1>

          <p className="mt-2 max-w-xl text-sm leading-6 text-white/50">
            Pilih paket koin untuk membuka chapter premium
            dan menikmati fitur Ellaria lainnya.
          </p>
        </header>

        <section className="mb-6 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-sky-200/15 bg-gradient-to-br from-sky-300/10 to-sky-400/5 p-5">
            <div className="flex items-center gap-2 text-sm text-slate-100/70">
              <Wallet className="h-4 w-4" /> Saldo Ellaria Coin
            </div>
            <p className="mt-3 text-xl font-bold font-[Cambria] tracking-tight">
              {isUnlimited ? '∞' : balance === null ? '—' : formatCoins(balance)}
              <span className="ml-2 text-sm font-medium text-sky-200">Coin</span>
            </p>
            <button type="button" onClick={() => loadAccountData()} disabled={historyLoading}
              className="mt-3 text-xs text-sky-200/70 transition hover:text-slate-100 disabled:opacity-50">
              {historyLoading ? 'Memperbarui...' : 'Perbarui saldo'}
            </button>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <p className="text-sm text-white/45">Kegunaan koin</p>
            <p className="mt-2 text-sm leading-6 text-white/75">Gunakan Ellaria Coin untuk membuka chapter premium dan fitur yang tersedia di Ellaria.</p>
            <Link href="/inventory" className="mt-3 inline-flex text-xs font-semibold text-sky-200 transition hover:text-slate-100">Lihat Inventory →</Link>
            <Link href="/redeem" className="mt-2 inline-flex text-xs font-semibold text-sky-200 transition hover:text-slate-100">Tukarkan Redeem Code →</Link>
            <Link href="/missions" className="mt-2 inline-flex text-xs font-semibold text-sky-200 transition hover:text-slate-100">Lihat Misi & Reward →</Link>
          </div>
        </section>

        {error && (
          <div className="mb-6 flex items-start gap-3 rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <p>{error}</p>
          </div>
        )}

        {notice && (
          <div className="mb-6 flex items-start gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm text-emerald-300">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
            <p>{notice}</p>
          </div>
        )}

        {payment ? (
          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <div className="mb-5 flex items-center gap-3">
              {payment.status === 'PAID' ? (
                <CheckCircle2 className="h-6 w-6 text-emerald-400" />
              ) : (
                <Clock className="h-6 w-6 text-amber-300" />
              )}

              <div>
                <h2 className="font-semibold">
                  Detail Pembayaran
                </h2>
                <p className="text-xs text-white/40">
                  {getStatusLabel(payment.status)}
                </p>
              </div>
            </div>

            <div className="space-y-3 rounded-xl bg-black/20 p-4 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-white/50">ID Pembayaran</span>
                <span className="break-all text-right">
                  {payment.paymentId}
                </span>
              </div>

              <div className="flex justify-between">
                <span className="text-white/50">Nominal</span>
                <strong>{formatRupiah(payment.amount)}</strong>
              </div>

              <div className="flex justify-between gap-3">
                <span className="text-white/50">Status</span>
                <span className={
                  payment.status === 'PAID'
                    ? 'text-emerald-300'
                    : payment.status === 'PENDING'
                      ? 'text-amber-300'
                      : 'text-red-300'
                }>
                  {getStatusLabel(payment.status)}
                </span>
              </div>

              {payment.expiredAt && (
                <div className="flex justify-between gap-3">
                  <span className="text-white/50">Batas pembayaran</span>
                  <span className="text-right">
                    {formatDate(payment.expiredAt)}
                  </span>
                </div>
              )}
            </div>

            {payment.qrUrl && isPending && !isExpired && (
              <div className="mt-5 flex flex-col items-center rounded-xl bg-white p-5">
                <img
                  src={payment.qrUrl}
                  alt="QR pembayaran"
                  className="h-64 w-64 max-w-full object-contain"
                />
                <p className="mt-3 text-sm text-gray-600">
                  Pindai QR untuk melakukan pembayaran.
                </p>
              </div>
            )}

            {payment.instructions && isManual && isPending && !isExpired && (
              <p className="mt-4 whitespace-pre-line rounded-xl bg-sky-400/10 p-4 text-sm leading-6 text-sky-200">
                {payment.instructions}
              </p>
            )}

            {payment.checkoutUrl && isPending && !isExpired && (
              <a
                href={payment.checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-3 font-semibold text-white transition hover:bg-sky-300"
              >
                Buka Halaman Pembayaran
                <ExternalLink className="h-4 w-4" />
              </a>
            )}

            {canUploadProof && (
              <div className="mt-6 rounded-xl border border-white/10 p-4">
                <h3 className="font-semibold">
                  Unggah Bukti Pembayaran
                </h3>

                <p className="mt-2 text-xs leading-5 text-white/40">
                  Pilih gambar bukti pembayaran yang jelas.
                  Format JPG, PNG, atau WEBP dengan ukuran maksimal 3 MB.
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(event) =>
                    selectProof(event.target.files?.[0])
                  }
                />

                {proofPreview ? (
                  <div className="relative mt-4 overflow-hidden rounded-xl border border-white/10 bg-black/20 p-2">
                    <img
                      src={proofPreview}
                      alt="Preview bukti pembayaran"
                      className="mx-auto max-h-72 max-w-full rounded-lg object-contain"
                    />

                    <button
                      type="button"
                      onClick={clearProof}
                      disabled={uploading}
                      aria-label="Hapus gambar"
                      className="absolute right-3 top-3 rounded-lg bg-black/80 p-2 text-white hover:bg-black"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-4 flex w-full flex-col items-center gap-2 rounded-xl border border-dashed border-white/20 px-4 py-8 text-white/50 transition hover:border-sky-300/50 hover:bg-sky-400/5"
                  >
                    <ImageIcon className="h-8 w-8" />
                    <span className="text-sm">
                      Pilih gambar bukti pembayaran
                    </span>
                  </button>
                )}

                {proofPreview && (
                  <button
                    type="button"
                    onClick={uploadProof}
                    disabled={uploading || !proofFile}
                    className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-3 font-semibold text-white transition hover:bg-sky-300 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {uploading ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        Mengirim Bukti...
                      </>
                    ) : (
                      <>
                        <Upload className="h-4 w-4" />
                        Kirim Bukti Pembayaran
                      </>
                    )}
                  </button>
                )}
              </div>
            )}

            {payment.proofImage && isPending && (
              <div className="mt-5 flex items-start gap-3 rounded-xl border border-amber-500/20 bg-amber-500/10 p-4 text-sm text-amber-200">
                <Clock className="mt-0.5 h-5 w-5 shrink-0" />
                <p>
                  Bukti pembayaran sudah dikirim dan sedang menunggu pemeriksaan admin.
                </p>
              </div>
            )}

            {isExpired && isPending && (
              <p className="mt-5 rounded-xl bg-red-500/10 p-4 text-sm text-red-300">
                Masa pembayaran telah berakhir. Silakan buat pembayaran baru.
              </p>
            )}

            {payment.status === 'PAID' && (
              <p className="mt-5 rounded-xl bg-emerald-500/10 p-4 text-sm text-emerald-300">
                Pembayaran telah dikonfirmasi. Koin akan tersedia di akun sesuai hasil pemrosesan pembayaran.
              </p>
            )}

            <button
              type="button"
              onClick={checkPaymentStatus}
              disabled={checking}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 px-4 py-3 text-sm text-white/80 transition hover:bg-white/5 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`}
              />
              {checking ? 'Memeriksa Status...' : 'Periksa Status Pembayaran'}
            </button>

            <button
              type="button"
              onClick={() => {
                setPayment(null)
                setError('')
                setNotice('')
                clearProof()
              }}
              className="mt-3 w-full rounded-xl border border-white/10 px-4 py-3 text-sm text-white/50 transition hover:bg-white/5"
            >
              Kembali ke Paket
            </button>
          </section>
        ) : (
          <>
            <div className="mb-5 flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">
                Pilih Paket Koin
              </h2>

              <button
                type="button"
                onClick={loadPackages}
                disabled={loading}
                className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-white/60 hover:bg-white/5 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
                />
                Refresh
              </button>
            </div>

            {loading ? (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 p-12 text-white/50">
                <RefreshCw className="h-7 w-7 animate-spin" />
                <p className="text-sm">Memuat paket koin...</p>
              </div>
            ) : packages.length === 0 ? (
              <div className="rounded-2xl border border-white/10 p-10 text-center">
                <Coins className="mx-auto mb-3 h-9 w-9 text-white/30" />
                <h3 className="font-semibold">
                  Belum Ada Paket Koin
                </h3>
                <p className="mt-2 text-sm text-white/40">
                  Paket koin belum tersedia saat ini.
                </p>
              </div>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {packages.map((item) => {
                    const selected = selectedId === item.id

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedId(item.id)}
                        className={`rounded-2xl border p-5 text-left transition ${
                          selected
                            ? 'border-sky-300 bg-sky-400/10'
                            : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                        }`}
                      >
                        <div className="mb-4 flex items-center justify-between">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-400/15 text-sky-200">
                            <Coins className="h-5 w-5" />
                          </div>

                          {selected && (
                            <CheckCircle2 className="h-5 w-5 text-sky-200" />
                          )}
                        </div>

                        <h3 className="font-semibold">{item.name}</h3>

                        <p className="mt-2 text-xl font-bold font-[Cambria]">
                          {formatCoins(item.coins)}
                          <span className="ml-1 text-sm font-medium text-sky-200">
                            Coin
                          </span>
                        </p>

                        {item.description && (
                          <p className="mt-2 min-h-10 text-xs leading-5 text-white/40">
                            {item.description}
                          </p>
                        )}

                        <div className="mt-4 border-t border-white/10 pt-4">
                          <p className="text-sm font-semibold text-sky-200">
                            {formatRupiah(item.price)}
                          </p>
                        </div>
                      </button>
                    )
                  })}
                </div>

                <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                  <div className="mb-4 flex items-center gap-3">
                    <CreditCard className="h-5 w-5 text-sky-200" />
                    <h3 className="font-semibold">
                      Ringkasan Pembelian
                    </h3>
                  </div>

                  {selectedPackage ? (
                    <div className="mb-5 flex items-center justify-between gap-3 text-sm">
                      <div>
                        <p className="font-medium">
                          {selectedPackage.name}
                        </p>
                        <p className="mt-1 text-white/40">
                          {formatCoins(selectedPackage.coins)} Coin
                        </p>
                      </div>

                      <strong className="text-sky-200">
                        {formatRupiah(selectedPackage.price)}
                      </strong>
                    </div>
                  ) : (
                    <p className="mb-5 text-sm text-white/40">
                      Pilih paket terlebih dahulu.
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={createPayment}
                    disabled={!selectedId || creating}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-3 font-semibold text-white transition hover:bg-sky-300 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {creating ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        Membuat Pembayaran...
                      </>
                    ) : (
                      'Lanjutkan Pembayaran'
                    )}
                  </button>

                  <p className="mt-3 text-center text-xs text-white/30">
                    Pastikan paket dan nominal sudah benar.
                  </p>
                </div>
              </>
            )}
          </>
        )}
        <section className="mt-8 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
            <div className="flex items-center gap-2">
              <History className="h-5 w-5 text-sky-200" />
              <div>
                <h2 className="font-semibold">Riwayat Transaksi</h2>
                <p className="text-xs text-white/40">Catatan perubahan saldo koin akunmu.</p>
              </div>
            </div>
            <button type="button" onClick={() => loadAccountData()} disabled={historyLoading}
              className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/60 transition hover:bg-white/5 disabled:opacity-50">
              {historyLoading ? 'Memuat...' : 'Refresh'}
            </button>
          </div>
          {transactions.length === 0 && !historyLoading ? (
            <div className="px-5 py-10 text-center text-sm text-white/40">Belum ada transaksi koin.</div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {transactions.map((item) => {
                const positive = item.amount >= 0
                const labels: Record<string, string> = {
                  TOPUP: 'Top up', PURCHASE: 'Pembelian', REWARD: 'Reward',
                  ADMIN_GRANT: 'Pemberian admin', REFUND: 'Pengembalian', BONUS: 'Bonus',
                }
                return (
                  <div key={item.id} className="flex items-center gap-3 px-5 py-4">
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${positive ? 'bg-emerald-400/10 text-emerald-300' : 'bg-amber-400/10 text-amber-200'}`}>
                      {positive ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{item.description || labels[item.type] || item.type}</p>
                      <p className="mt-1 text-xs text-white/35">{labels[item.type] || item.type} · {formatDate(item.createdAt)}</p>
                    </div>
                    <div className="text-right">
                      <p className={`text-sm font-semibold tabular-nums ${positive ? 'text-emerald-300' : 'text-amber-200'}`}>
                        {positive ? '+' : ''}{formatCoins(item.amount)}
                      </p>
                      <p className="mt-1 text-[11px] text-white/35">Saldo {isUnlimited ? '∞' : formatCoins(item.balance)}</p>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
          {historyPage < historyTotalPages && (
            <div className="border-t border-white/10 p-4 text-center">
              <button type="button" onClick={() => loadAccountData(historyPage + 1, true)} disabled={historyLoading}
                className="rounded-xl border border-white/10 px-5 py-2.5 text-xs font-semibold text-slate-100 transition hover:bg-white/5 disabled:opacity-50">
                {historyLoading ? 'Memuat...' : 'Muat transaksi sebelumnya'}
              </button>
            </div>
          )}
        </section>
        <section className="mt-6 overflow-hidden rounded-2xl border border-sky-200/10 bg-white/[0.035] backdrop-blur-xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-4">
            <div>
              <h2 className="font-semibold">Riwayat Pembayaran</h2>
              <p className="mt-1 text-xs text-white/40">Status setiap proses top up Coins.</p>
            </div>
            <button type="button" onClick={() => loadPaymentHistory(1)} disabled={paymentHistoryLoading} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-100/75 transition hover:bg-white/5 disabled:opacity-50">
              {paymentHistoryLoading ? 'Memuat...' : 'Refresh'}
            </button>
          </div>
          {paymentHistoryLoading && paymentHistory.length === 0 ? (
            <div className="p-8 text-center text-sm text-white/40">Memuat riwayat pembayaran...</div>
          ) : paymentHistory.length === 0 ? (
            <div className="p-8 text-center text-sm text-white/40">Belum ada pembayaran. Riwayat top up akan muncul di sini.</div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {paymentHistory.map((item) => {
                const paid = item.status === 'PAID'
                const pending = item.status === 'PENDING'
                const itemExpired =
                  !!item.expiresAt &&
                  new Date(item.expiresAt).getTime() <= Date.now()
                const canResume = pending && !itemExpired
                const canCheckLatePayment =
                  item.status === 'EXPIRED' &&
                  item.provider?.toLowerCase() !== 'manual'
                const label: Record<string, string> = { PAID: 'Berhasil', PENDING: 'Menunggu', REJECTED: 'Ditolak', EXPIRED: 'Kedaluwarsa', CANCELLED: 'Dibatalkan' }
                return (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{item.package?.name || 'Top up Ellaria Coin'}</p>
                      <p className="mt-1 text-xs text-white/40">{formatCoins(item.package?.coins || 0)} Coin · {item.provider || 'Provider'} · {formatDate(item.createdAt)}</p>
                      <p className="mt-1 break-all text-[10px] text-white/25">ID {item.id}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="text-right">
                        <p className="text-sm font-semibold">{formatRupiah(item.amount)}</p>
                        <span className={'mt-1 inline-flex rounded-full border px-2.5 py-1 text-[10px] ' + (paid ? 'border-emerald-300/15 bg-emerald-300/10 text-emerald-200' : pending ? 'border-amber-300/15 bg-amber-300/10 text-amber-100' : 'border-white/10 bg-white/[0.04] text-white/50')}>{label[item.status] || item.status}</span>
                      </div>
                      {(canResume || canCheckLatePayment) &&
                        (item.checkoutUrl || item.qrUrl || item.instructions) && (
                          <button
                            type="button"
                            onClick={() => {
                              setPayment({
                                paymentId: item.id,
                                amount: item.amount,
                                status: item.status,
                                provider: item.provider || 'manual',
                                checkoutUrl: item.checkoutUrl || null,
                                qrUrl: item.qrUrl || null,
                                expiredAt: item.expiresAt || null,
                                instructions: item.instructions || '',
                                proofImage: item.proofImage || null,
                              })
                              setError('')
                              setNotice('')
                              window.scrollTo({ top: 0, behavior: 'smooth' })
                            }}
                            className="rounded-lg border border-sky-200/15 bg-sky-200/10 px-3 py-2 text-xs font-semibold text-sky-100 transition hover:bg-sky-200/15"
                          >
                            {canCheckLatePayment ? 'Periksa Status' : 'Lanjutkan'}
                          </button>
                        )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
          {paymentHistoryPage < paymentHistoryTotalPages && (
            <div className="border-t border-white/10 p-4 text-center">
              <button type="button" onClick={() => loadPaymentHistory(paymentHistoryPage + 1, true)} disabled={paymentHistoryLoading}
                className="rounded-xl border border-white/10 px-5 py-2.5 text-xs font-semibold text-slate-100 transition hover:bg-white/5 disabled:opacity-50">
                {paymentHistoryLoading ? 'Memuat...' : 'Muat pembayaran sebelumnya'}
              </button>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
    
