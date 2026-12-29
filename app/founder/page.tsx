
'use client'

import { useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { ArrowLeft, BookOpen, Clock, Save, ShieldCheck } from 'lucide-react'

type MaintenanceData = {
  enabled: boolean
  message: string
  estimatedEndAt: string | null
  updatedAt: string | null
}

const DEFAULT_DATA: MaintenanceData = {
  enabled: false,
  message: 'Fitur membaca sedang dalam pemeliharaan.',
  estimatedEndAt: null,
  updatedAt: null,
}

function toLocalDateTime(value: string | null): string {
  if (!value) return ''

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''

  const localDate = new Date(
    date.getTime() - date.getTimezoneOffset() * 60_000
  )

  return localDate.toISOString().slice(0, 16)
}


function FounderQuickLinks() {
  const links = [
    { href: '/founder/rewards', label: 'Misi & Daily Reward' },
    { href: '/founder/bulk-import', label: 'Bulk Import Center' },
    { href: '/founder/cosmetics', label: 'Shop & Kosmetik' },
    { href: '/founder/role-applications', label: 'Pengajuan Creator & Translator' },
    { href: '/admin/moderator-applications', label: 'Pengajuan Moderator' },
    { href: '/admin/series', label: 'Kelola & Hapus Karya' },
    { href: '/admin/chapters', label: 'Kelola Chapter' },
    { href: '/admin/announcements', label: 'Edit Pengumuman' },
    { href: '/admin/reports', label: 'Pusat Laporan' },
    { href: '/moderator', label: 'Moderator Panel' },
  ]

  return (
    <nav aria-label="Founder quick navigation" className="mb-6 grid grid-cols-1 gap-2 sm:grid-cols-2">
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className="flex min-h-12 items-center justify-between rounded-xl border border-pink-300/15 bg-rose-400/[0.06] px-4 py-3 text-sm font-medium text-pink-100 transition hover:border-pink-200/30 hover:bg-pink-300/[0.11]"
        >
          {link.label}
          <span aria-hidden="true" className="text-pink-200/60">→</span>
        </Link>
      ))}
    </nav>
  )
}

export default function FounderPage() {
  const [data, setData] = useState<MaintenanceData>(DEFAULT_DATA)
  const [estimatedEnd, setEstimatedEnd] = useState('')
  const [loading, setLoading] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true

    async function loadSettings() {
      try {
        const response = await fetch('/api/founder/reading-maintenance', {
          cache: 'no-store',
        })
        const result = await response.json()

        if (!response.ok || !result.success) {
          throw new Error(
            result.message || 'Tidak dapat mengambil pengaturan.'
          )
        }

        if (!active) return

        setData(result.data)
        setEstimatedEnd(toLocalDateTime(result.data.estimatedEndAt))
        setLoaded(true)
        setError('')
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Terjadi kesalahan.'
          )
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadSettings()

    return () => {
      active = false
    }
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')

    if (!data.message.trim()) {
      setError('Pesan maintenance tidak boleh kosong.')
      return
    }

    let estimatedEndAt: string | null = null

    if (estimatedEnd) {
      const parsedDate = new Date(estimatedEnd)

      if (
        Number.isNaN(parsedDate.getTime()) ||
        parsedDate.getTime() <= Date.now()
      ) {
        setError('Estimasi selesai harus berada di masa mendatang.')
        return
      }

      estimatedEndAt = parsedDate.toISOString()
    }

    setSaving(true)

    try {
      const response = await fetch('/api/founder/reading-maintenance', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: data.enabled,
          message: data.message.trim(),
          estimatedEndAt,
        }),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Gagal menyimpan pengaturan.'
        )
      }

      setData(result.data)
      setEstimatedEnd(toLocalDateTime(result.data.estimatedEndAt))
      setLoaded(true)
      setNotice(result.message || 'Pengaturan berhasil disimpan.')
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Terjadi kesalahan.'
      )
    } finally {
      setSaving(false)
    }
  }

  const fieldClass =
    'w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white outline-none focus:border-[#9FB8D4]/50'

  if (loading) {
    return (
      <main className="mx-auto min-h-[70vh] max-w-3xl px-3 pb-24 pt-4 text-white">
        <FounderQuickLinks />
        <div className="animate-pulse rounded-xl border border-white/10 bg-white/[0.04] p-4">
          <div className="h-5 w-40 rounded bg-white/10" />
          <div className="mt-5 h-24 rounded bg-white/5" />
        </div>
      </main>
    )
  }

  if (!loaded) {
    return (
      <main className="mx-auto min-h-[70vh] max-w-3xl px-3 pb-24 pt-4 text-white">
        <FounderQuickLinks />
        <section className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
          <h1 className="text-lg font-semibold text-white">
            Pengaturan belum dapat dimuat
          </h1>
          <p role="alert" className="mt-2 text-sm text-white/60">
            {error || 'Periksa akses Founder atau koneksi layanan.'}
          </p>
          <Link
            href="/admin/dashboard"
            className="mt-5 inline-flex text-sm text-[#9FB8D4]"
          >
            Kembali ke Dashboard
          </Link>
        </section>
      </main>
    )
  }

  return (
    <main className="mx-auto min-h-[70vh] max-w-3xl px-3 pb-24 pt-4 text-white">
      <Link
        href="/admin/dashboard"
        className="mb-4 inline-flex items-center gap-2 text-sm text-white/50 hover:text-white"
      >
        <ArrowLeft size={16} />
        Admin Dashboard
      </Link>

      <FounderQuickLinks />

      <header className="mb-6">
        <div className="flex items-center gap-2 text-[#9FB8D4]">
          <ShieldCheck size={19} />
          <span className="text-xs font-semibold uppercase tracking-wider">
            Founder Control
          </span>
        </div>
        <h1 className="mt-2 font-[Cambria,Georgia,serif] text-xl font-bold">Reading Maintenance</h1>
        <p className="mt-1 text-sm text-white/50">
          Kelola ketersediaan layanan membaca Ellaria.
        </p>
      </header>

      <form onSubmit={handleSubmit} className="space-y-3">
        <section className="rounded-2xl border border-white/10 bg-white/[0.035] p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#9FB8D4]/10 text-[#E5EDF4]">
                <BookOpen size={20} />
              </div>
              <div>
                <h2 className="text-sm font-semibold">Layanan membaca</h2>
                <p className="mt-0.5 text-xs text-white/45">
                  Komik, manga, manhwa, dan novel
                </p>
              </div>
            </div>

            <span
              className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                data.enabled
                  ? 'bg-amber-300/10 text-amber-200'
                  : 'bg-emerald-300/10 text-emerald-200'
              }`}
            >
              {data.enabled ? 'Maintenance aktif' : 'Layanan normal'}
            </span>
          </div>

          <label className="mt-5 flex cursor-pointer items-center justify-between gap-3 border-t border-white/10 pt-4">
            <span className="text-sm text-white/75">
              Aktifkan maintenance pembacaan
            </span>
            <input
              type="checkbox"
              checked={data.enabled}
              onChange={(event) =>
                setData((current) => ({
                  ...current,
                  enabled: event.target.checked,
                }))
              }
              className="h-4 w-4 accent-[#9FB8D4]"
            />
          </label>
        </section>

        <section className="rounded-2xl border border-white/10 bg-white/[0.035] p-4">
          <label htmlFor="maintenance-message" className="text-sm font-semibold">
            Pesan untuk pembaca
          </label>
          <textarea
            id="maintenance-message"
            value={data.message}
            onChange={(event) =>
              setData((current) => ({
                ...current,
                message: event.target.value,
              }))
            }
            maxLength={500}
            rows={3}
            className={`${fieldClass} mt-2 resize-y`}
            placeholder="Jelaskan alasan pemeliharaan..."
            required
          />
          <p className="mt-1 text-right text-xs text-white/35">
            {data.message.length}/500
          </p>
        </section>

        <section className="rounded-2xl border border-white/10 bg-white/[0.035] p-4">
          <label
            htmlFor="estimated-end"
            className="flex items-center gap-2 text-sm font-semibold"
          >
            <Clock size={16} />
            Estimasi layanan kembali
          </label>
          <input
            id="estimated-end"
            type="datetime-local"
            value={estimatedEnd}
            onChange={(event) => setEstimatedEnd(event.target.value)}
            className={`${fieldClass} mt-2`}
          />
          <p className="mt-2 text-xs text-white/40">
            Kosongkan jika belum ada estimasi. Waktu mengikuti zona waktu perangkat Founder.
          </p>
        </section>

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300"
          >
            {error}
          </p>
        )}

        {notice && (
          <p
            role="status"
            className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-200"
          >
            {notice}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#9FB8D4] px-4 py-3 text-sm font-semibold text-[#101b2b] transition hover:bg-[#DCE9F7] disabled:opacity-50"
        >
          <Save size={17} />
          {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
        </button>
      </form>

      <p className="mt-5 text-xs leading-5 text-white/35">
        Maintenance ini hanya ditujukan untuk layanan membaca. Discover,
        Posts, Chat, Community, Group, dan Profile tidak sengaja diblokir
        oleh pengaturan ini.
      </p>
    </main>
  )
}
    
