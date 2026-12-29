
'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft,
  Save,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react'

type FormData = {
  chapterNumber: string
  title: string
  coinPrice: string
  isPremium: boolean
  isLocked: boolean
  waitEnabled: boolean
  waitSeconds: string
}

const initial: FormData = {
  chapterNumber: '',
  title: '',
  coinPrice: '1',
  isPremium: false,
  isLocked: false,
  waitEnabled: false,
  waitSeconds: '6',
}

export default function ChapterSettingsPage() {
  const params = useParams()
  const seriesId = String(params.seriesId ?? '')
  const chapterId = String(params.chapterId ?? '')

  const [form, setForm] = useState<FormData>(initial)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true

    async function load() {
      try {
        const response = await fetch(
          `/api/creator/chapters/${encodeURIComponent(chapterId)}/settings`,
          { cache: 'no-store' }
        )
        const result = await response.json()

        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Gagal memuat chapter.')
        }

        if (active) {
          const item = result.data
          setForm({
            chapterNumber: String(item.chapterNumber),
            title: item.title ?? '',
            coinPrice: String(item.coinPrice),
            isPremium: item.isPremium,
            isLocked: item.isLocked,
            waitEnabled: item.waitEnabled,
            waitSeconds: String(item.waitSeconds),
          })
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Gagal memuat chapter.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    if (chapterId) void load()
    return () => { active = false }
  }, [chapterId])

  function change<K extends keyof FormData>(key: K, value: FormData[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSuccess('')

    const chapterNumber = Number(form.chapterNumber)
    const coinPrice = Number(form.coinPrice)
    const waitSeconds = Number(form.waitSeconds)

    if (
      !Number.isFinite(chapterNumber) || chapterNumber < 0 ||
      !Number.isInteger(coinPrice) || coinPrice < 0 ||
      !Number.isInteger(waitSeconds) || waitSeconds < 0 || waitSeconds > 31536000
    ) {
      setError('Periksa kembali nomor chapter, harga, dan durasi tunggu. Durasi maksimal satu tahun.')
      return
    }

    if (form.waitEnabled && ((!form.isPremium && !form.isLocked) || coinPrice <= 0 || waitSeconds <= 0)) {
      setError('Sistem tunggu hanya dapat digunakan pada chapter terkunci dengan harga lebih dari 0 Coin dan durasi lebih dari 0 detik.')
      return
    }

    setSaving(true)

    try {
      const response = await fetch(
        `/api/creator/chapters/${encodeURIComponent(chapterId)}/settings`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chapterNumber,
            title: form.title.trim() || null,
            coinPrice,
            isPremium: form.isPremium,
            isLocked: form.isLocked,
            waitEnabled: form.waitEnabled,
            waitSeconds,
          }),
        }
      )

      const result = await response.json()
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal menyimpan pengaturan.')
      }

      setSuccess(result.message || 'Pengaturan berhasil disimpan.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#382c39] text-white">
        <Loader2 size={28} className="animate-spin text-[#d9a0bd]" />
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#382c39] px-3 pb-24 pt-4 text-white md:pb-10">
      <div className="mx-auto max-w-2xl">
        <Link
          href={`/create/${seriesId}/chapters/${chapterId}`}
          className="mb-6 inline-flex items-center gap-2 text-sm text-white/55 hover:text-[#d9a0bd]"
        >
          <ArrowLeft size={17} />
          Kembali ke Editor Chapter
        </Link>

        <section className="rounded-2xl border border-white/10 bg-[#4b3947]/90 p-4 sm:p-5">
          <p className="text-xs font-semibold tracking-[0.18em] text-[#d9a0bd]/60">
            ELLARIA CREATOR STUDIO
          </p>
          <h1 className="mt-2 text-xl font-bold [font-family:Cambria,serif]">Pengaturan Chapter</h1>
          <p className="mt-2 text-sm text-white/45">
            Ubah informasi dan akses chapter tanpa mengubah halaman gambar yang sudah diunggah.
          </p>

          {error && (
            <div className="mt-5 flex gap-2 rounded-xl border border-red-300/20 bg-red-400/10 p-3 text-sm text-red-100">
              <AlertCircle size={18} className="shrink-0" />
              {error}
            </div>
          )}

          {success && (
            <div className="mt-5 flex gap-2 rounded-xl border border-emerald-300/20 bg-emerald-400/10 p-3 text-sm text-emerald-100">
              <CheckCircle2 size={18} className="shrink-0" />
              {success}
            </div>
          )}

          <form onSubmit={save} className="mt-6 space-y-5">
            <label className="block text-sm text-white/65">
              Nomor Chapter
              <input
                required
                type="number"
                min="0"
                step="0.1"
                value={form.chapterNumber}
                onChange={(e) => change('chapterNumber', e.target.value)}
                className="mt-2 w-full rounded-xl border border-white/10 bg-[#382c39] px-3 py-2.5 text-sm text-white outline-none focus:border-[#d9a0bd]/50"
              />
            </label>

            <label className="block text-sm text-white/65">
              Judul Chapter
              <input
                maxLength={200}
                value={form.title}
                onChange={(e) => change('title', e.target.value)}
                className="mt-2 w-full rounded-xl border border-white/10 bg-[#382c39] px-3 py-2.5 text-sm text-white outline-none focus:border-[#d9a0bd]/50"
              />
            </label>

            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <h2 className="mb-4 font-['Cambria'] font-semibold">Akses dan Premium</h2>

              <label className="flex items-center justify-between gap-4 py-2 text-sm">
                <span>Chapter Premium</span>
                <input
                  type="checkbox"
                  checked={form.isPremium}
                  onChange={(e) => {
                    const isPremium = e.target.checked
                    setForm((current) => ({
                      ...current,
                      isPremium,
                      waitEnabled: isPremium || current.isLocked ? current.waitEnabled : false,
                    }))
                  }}
                  className="h-5 w-5 accent-[#e7a9c6]"
                />
              </label>

              {(form.isPremium || form.isLocked) && (
                <label className="mt-3 block text-sm text-white/65">
                  Harga Ellaria Coins
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={form.coinPrice}
                    onChange={(e) => {
                      const coinPrice = e.target.value
                      setForm((current) => ({
                        ...current,
                        coinPrice,
                        waitEnabled: Number(coinPrice) > 0 ? current.waitEnabled : false,
                      }))
                    }}
                    className="mt-2 w-full rounded-xl border border-white/10 bg-[#382c39] px-3 py-2.5 text-sm text-white outline-none focus:border-[#d9a0bd]/50"
                  />
                </label>
              )}

              <div className="my-3 border-t border-white/10" />

              <label className="flex items-center justify-between gap-4 py-2 text-sm">
                <span>Kunci akses chapter</span>
                <input
                  type="checkbox"
                  checked={form.isLocked}
                  onChange={(e) => {
                    const isLocked = e.target.checked
                    setForm((current) => ({
                      ...current,
                      isLocked,
                      waitEnabled: current.isPremium || isLocked ? current.waitEnabled : false,
                    }))
                  }}
                  className="h-5 w-5 accent-[#e7a9c6]"
                />
              </label>

              <label className="mt-3 flex items-center justify-between gap-4 py-2 text-sm">
                <span>Aktifkan sistem tunggu</span>
                <input
                  type="checkbox"
                  checked={form.waitEnabled}
                  disabled={(!form.isPremium && !form.isLocked) || Number(form.coinPrice) <= 0}
                  onChange={(e) => change('waitEnabled', e.target.checked)}
                  className="h-5 w-5 accent-[#e7a9c6] disabled:cursor-not-allowed disabled:opacity-40"
                />
              </label>
              {(!form.isPremium && !form.isLocked) || Number(form.coinPrice) <= 0 ? (
                <p className="mt-1 text-xs leading-5 text-white/40">
                  Aktifkan Premium atau kunci chapter dan tentukan harga Coin lebih dari 0 untuk menggunakan sistem tunggu.
                </p>
              ) : null}

              {form.waitEnabled && (
                <label className="mt-3 block text-sm text-white/65">
                  Durasi tunggu (detik)
                  <input
                    type="number"
                    min="1"
                    max="31536000"
                    value={form.waitSeconds}
                    onChange={(e) => change('waitSeconds', e.target.value)}
                    className="mt-2 w-full rounded-xl border border-white/10 bg-[#382c39] px-3 py-2.5 text-sm text-white outline-none focus:border-[#d9a0bd]/50"
                  />
                </label>
              )}
            </div>

            <p className="rounded-xl border border-[#d9a0bd]/10 bg-[#d9a0bd]/[0.05] p-3 text-xs leading-5 text-white/45">
              Status publikasi tidak diubah di sini. Gambar, riwayat baca, dan data chapter lainnya tetap dipertahankan.
            </p>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#d9a0bd] px-5 py-3.5 text-sm font-bold text-[#382c39] disabled:opacity-50"
            >
              {saving ? <Loader2 size={17} className="animate-spin" /> : <Save size={17} />}
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </form>
        </section>
      </div>
    </main>
  )
}
