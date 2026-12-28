
'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  BadgePercent,
  CheckCircle2,
  CircleDollarSign,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'

type RevenueScheme = {
  key: string
  name: string
  creatorSharePercent: number
  active: boolean
}

type RevenueSchemeResponse = {
  success: boolean
  message?: string
  data?: {
    currentSchemeKey: string | null
    schemes: RevenueScheme[]
    minCreatorSharePercent: number | null
    maxCreatorSharePercent: number | null
    configured: boolean
  }
}

export default function CreatorRevenueSchemePanel() {
  const [schemes, setSchemes] = useState<RevenueScheme[]>([])
  const [currentKey, setCurrentKey] = useState<string | null>(null)
  const [minimum, setMinimum] = useState<number | null>(null)
  const [maximum, setMaximum] = useState<number | null>(null)
  const [configured, setConfigured] = useState(false)
  const [loading, setLoading] = useState(true)
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const loadSchemes = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const response = await fetch('/api/creator/revenue-scheme', {
        cache: 'no-store',
      })
      const result: RevenueSchemeResponse = await response.json()

      if (!response.ok || !result.success || !result.data) {
        throw new Error(result.message || 'Gagal memuat skema pendapatan.')
      }

      setSchemes(result.data.schemes ?? [])
      setCurrentKey(result.data.currentSchemeKey)
      setMinimum(result.data.minCreatorSharePercent)
      setMaximum(result.data.maxCreatorSharePercent)
      setConfigured(result.data.configured)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat memuat skema.'
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadSchemes()
  }, [loadSchemes])

  async function chooseScheme(scheme: RevenueScheme) {
    if (savingKey || scheme.key === currentKey) return

    setSavingKey(scheme.key)
    setError('')
    setMessage('')

    try {
      const response = await fetch('/api/creator/revenue-scheme', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ schemeKey: scheme.key }),
      })

      const result: RevenueSchemeResponse = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal menyimpan pilihan skema.')
      }

      setCurrentKey(scheme.key)
      setMessage(result.message || 'Pilihan skema berhasil disimpan.')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat menyimpan pilihan.'
      )
    } finally {
      setSavingKey(null)
    }
  }

  return (
    <section className="mb-8 rounded-2xl border border-white/10 bg-[#241d27]/80 p-5">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-200/10 text-rose-200">
            <CircleDollarSign size={22} />
          </div>
          <div>
            <h2 className="font-semibold">Skema Pendapatan Creator</h2>
            <p className="mt-1 text-xs leading-5 text-white/45">
              Pilih pembagian pendapatan yang disediakan oleh Founder.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadSchemes()}
          disabled={loading || Boolean(savingKey)}
          className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-white/60 transition hover:bg-white/5 disabled:opacity-40"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Muat ulang
        </button>
      </div>

      {loading ? (
        <div className="flex min-h-28 items-center justify-center gap-2 text-sm text-white/50">
          <Loader2 size={18} className="animate-spin text-rose-200" />
          Memuat skema pendapatan...
        </div>
      ) : !configured || schemes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-7 text-center">
          <BadgePercent className="mx-auto mb-3 text-white/30" size={27} />
          <p className="text-sm font-medium text-white/75">
            Skema belum tersedia
          </p>
          <p className="mx-auto mt-2 max-w-sm text-xs leading-5 text-white/40">
            Founder belum menyediakan skema pendapatan aktif. Pilihan
            akan muncul di sini setelah kebijakan diatur.
          </p>
        </div>
      ) : (
        <>
          {minimum !== null && maximum !== null && (
            <p className="mb-4 text-xs text-white/40">
              Rentang pembagian Creator yang diizinkan: {minimum}%–{maximum}%.
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            {schemes.map((scheme) => {
              const selected = currentKey === scheme.key
              const saving = savingKey === scheme.key

              return (
                <button
                  key={scheme.key}
                  type="button"
                  onClick={() => void chooseScheme(scheme)}
                  disabled={Boolean(savingKey)}
                  className={`rounded-xl border p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${
                    selected
                      ? 'border-rose-200/50 bg-rose-200/[0.08]'
                      : 'border-white/10 bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-white">
                        {scheme.name}
                      </p>
                      <p className="mt-1 text-xs text-white/40">
                        {scheme.key}
                      </p>
                    </div>

                    {saving ? (
                      <Loader2
                        size={19}
                        className="animate-spin text-rose-200"
                      />
                    ) : selected ? (
                      <CheckCircle2
                        size={19}
                        className="text-rose-200"
                      />
                    ) : (
                      <span className="rounded-full border border-white/10 px-2.5 py-1 text-[10px] text-white/50">
                        Pilih
                      </span>
                    )}
                  </div>

                  <div className="mt-5 flex items-end justify-between gap-2">
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-white/40">
                        Bagian Creator
                      </p>
                      <p className="mt-1 text-2xl font-bold text-rose-200">
                        {scheme.creatorSharePercent}%
                      </p>
                    </div>

                    {selected && (
                      <span className="rounded-full bg-rose-200/10 px-2.5 py-1 text-[10px] font-semibold text-rose-200">
                        Dipilih
                      </span>
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        </>
      )}

      {currentKey && !schemes.some((scheme) => scheme.key === currentKey) && (
        <div className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] p-3 text-xs leading-5 text-amber-100/80">
          Skema yang sebelumnya dipilih sudah tidak aktif. Silakan pilih
          skema lain yang masih tersedia.
        </div>
      )}

      {message && (
        <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-emerald-200">
          <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
          {message}
        </p>
      )}

      {error && (
        <p className="mt-4 text-xs leading-5 text-red-300">
          {error}
        </p>
      )}

      <div className="mt-5 flex items-start gap-2 border-t border-white/10 pt-4 text-[11px] leading-5 text-white/40">
        <ShieldCheck size={15} className="mt-0.5 shrink-0 text-rose-200/60" />
        Perubahan berlaku untuk transaksi baru. Transaksi sebelumnya
        tetap menggunakan pembagian yang tercatat saat pembelian.
      </div>
    </section>
  )
}
    
