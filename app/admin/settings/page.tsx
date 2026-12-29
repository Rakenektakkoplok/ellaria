
'use client'

import { useEffect, useState } from 'react'

type RevenueScheme = {
  key: string
  name: string
  creatorSharePercent: string
  active: boolean
}

const inputClass =
  'w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-white outline-none focus:border-[#D9C8D8]'

const emptyScheme = (): RevenueScheme => ({
  key: '',
  name: '',
  creatorSharePercent: '',
  active: true,
})

export default function AdminSettingsPage() {
  const [siteName, setSiteName] = useState('Ellaria エル')
  const [waitSeconds, setWaitSeconds] = useState('6')
  const [coinPrice, setCoinPrice] = useState('1')

  const [isFounder, setIsFounder] = useState(false)
  const [minShare, setMinShare] = useState('')
  const [maxShare, setMaxShare] = useState('')
  const [schemes, setSchemes] = useState<RevenueScheme[]>([])

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function loadSettings() {
      try {
        const response = await fetch('/api/admin/settings', {
          cache: 'no-store',
        })

        const result = await response.json()

        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Gagal mengambil pengaturan.')
        }

        if (cancelled) return

        const data = result.data

        setSiteName(String(data.siteName ?? 'Ellaria エル'))
        setWaitSeconds(String(data.waitSeconds ?? 6))
        setCoinPrice(String(data.coinPrice ?? 1))

        if (Object.prototype.hasOwnProperty.call(data, 'creatorRevenuePolicy')) {
          setIsFounder(true)

          const policy = data.creatorRevenuePolicy

          if (policy) {
            setMinShare(String(policy.minCreatorSharePercent ?? ''))
            setMaxShare(String(policy.maxCreatorSharePercent ?? ''))

            setSchemes(
              Array.isArray(policy.schemes)
                ? policy.schemes.map((scheme: unknown) => {
                    const item = scheme && typeof scheme === 'object' && !Array.isArray(scheme)
                      ? scheme as Record<string, unknown>
                      : {}
                    return {
                      key: String(item.key ?? ''),
                      name: String(item.name ?? ''),
                      creatorSharePercent: String(item.creatorSharePercent ?? ''),
                      active: Boolean(item.active),
                    }
                  })
                : []
            )
          }
        }
      } catch (error) {
        if (!cancelled) {
          alert(
            error instanceof Error
              ? error.message
              : 'Gagal mengambil pengaturan.'
          )
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadSettings()

    return () => {
      cancelled = true
    }
  }, [])

  function updateScheme(index: number, field: keyof RevenueScheme, value: string | boolean) {
    setSchemes(current =>
      current.map((scheme, i) =>
        i === index ? { ...scheme, [field]: value } : scheme
      )
    )
  }

  function addScheme() {
    setSchemes(current => [...current, emptyScheme()])
  }

  function removeScheme(index: number) {
    setSchemes(current => current.filter((_, i) => i !== index))
  }

  async function saveSettings() {
    if (!siteName.trim()) {
      alert('Nama website tidak boleh kosong.')
      return
    }

    if (
      !Number.isInteger(Number(waitSeconds)) ||
      Number(waitSeconds) < 0 ||
      !Number.isInteger(Number(coinPrice)) ||
      Number(coinPrice) < 0
    ) {
      alert('Pengaturan waktu dan harga Coin harus berupa angka bulat yang valid.')
      return
    }

    let creatorRevenuePolicy

    if (isFounder) {
      if (minShare.trim() === '' || maxShare.trim() === '') {
        alert('Isi batas minimum dan maksimum bagian Creator.')
        return
      }

      const min = Number(minShare)
      const max = Number(maxShare)

      if (
        !Number.isFinite(min) ||
        !Number.isFinite(max) ||
        min < 0 ||
        max > 100 ||
        min > max
      ) {
        alert('Batas persentase tidak valid.')
        return
      }

      const keys = new Set<string>()

      for (const scheme of schemes) {
        const key = scheme.key.trim()
        const name = scheme.name.trim()
        const percentage = Number(scheme.creatorSharePercent)

        if (!key || !/^[a-z0-9_-]+$/.test(key) || !name) {
          alert('Setiap skema harus memiliki Key dan nama yang valid.')
          return
        }

        if (keys.has(key)) {
          alert('Key skema tidak boleh sama.')
          return
        }

        keys.add(key)

        if (
          scheme.creatorSharePercent.trim() === '' ||
          !Number.isFinite(percentage) ||
          percentage < min ||
          percentage > max
        ) {
          alert(`Persentase skema "${name}" harus berada dalam batas Founder.`)
          return
        }
      }

      creatorRevenuePolicy = {
        minCreatorSharePercent: min,
        maxCreatorSharePercent: max,
        schemes: schemes.map(scheme => ({
          key: scheme.key.trim(),
          name: scheme.name.trim(),
          creatorSharePercent: Number(scheme.creatorSharePercent),
          active: scheme.active,
        })),
      }
    }

    try {
      setSaving(true)

      const payload: Record<string, unknown> = {
        siteName: siteName.trim(),
        waitSeconds: Number(waitSeconds),
        coinPrice: Number(coinPrice),
      }

      if (isFounder) {
        payload.creatorRevenuePolicy = creatorRevenuePolicy
      }

      const response = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal menyimpan pengaturan.')
      }

      alert('Pengaturan berhasil disimpan.')
    } catch (error) {
      alert(
        error instanceof Error
          ? error.message
          : 'Gagal menyimpan pengaturan.'
      )
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-[#241d27] px-3 py-5 text-white">
        <div className="mx-auto max-w-3xl text-sm text-white/45">
          Memuat pengaturan Ellaria...
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#241d27] px-3 py-4 text-white md:px-6">
      <div className="mx-auto max-w-3xl">
        <div className="mb-4">
          <h1 className="font-[Cambria,Georgia,serif] text-xl font-bold">Admin Settings</h1>
          <p className="mt-1 text-sm text-white/45">
            Pengaturan utama Ellaria.
          </p>
        </div>

        <section className="space-y-4 rounded-xl border border-white/10 bg-white/[0.03] p-4">
          <h2 className="text-lg font-semibold">Pengaturan Website</h2>

          <div>
            <label className="mb-2 block text-sm text-white/45">
              Nama Website
            </label>
            <input
              value={siteName}
              onChange={event => setSiteName(event.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label className="mb-2 block text-sm text-white/45">
              Waktu Tunggu Unlock Gratis (detik)
            </label>
            <input
              type="number"
              min="0"
              value={waitSeconds}
              onChange={event => setWaitSeconds(event.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label className="mb-2 block text-sm text-white/45">
              Harga 1 Chapter Premium
            </label>
            <input
              type="number"
              min="0"
              value={coinPrice}
              onChange={event => setCoinPrice(event.target.value)}
              className={inputClass}
            />
            <p className="mt-1 text-xs text-white/35">
              Harga dalam Coin Ellaria.
            </p>
          </div>
        </section>

        {isFounder && (
          <section className="mt-4 space-y-4 rounded-xl border border-[#D9C8D8]/20 bg-[#D9C8D8]/[0.04] p-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold">
                  Kebijakan Pendapatan Creator
                </h2>
                <span className="rounded-full bg-[#D9C8D8]/15 px-2 py-1 text-xs text-[#F0E8F0]">
                  Founder
                </span>
              </div>
              <p className="mt-2 text-sm text-white/45">
                Founder menentukan batas persentase. Creator nantinya memilih
                salah satu skema yang tersedia.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm text-white/45">
                  Batas Minimum Creator (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={minShare}
                  onChange={event => setMinShare(event.target.value)}
                  placeholder="Belum ditentukan"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="mb-2 block text-sm text-white/45">
                  Batas Maksimum Creator (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={maxShare}
                  onChange={event => setMaxShare(event.target.value)}
                  placeholder="Belum ditentukan"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-black/20 p-3 text-xs leading-relaxed text-white/45">
              Persentase skema Creator wajib berada di antara batas minimum
              dan maksimum. Skema yang dinonaktifkan tidak boleh ditawarkan
              kepada Creator.
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold">Daftar Skema</h3>
                <span className="text-xs text-white/35">
                  {schemes.length}/20 skema
                </span>
              </div>

              {schemes.map((scheme, index) => (
                <div
                  key={index}
                  className="space-y-3 rounded-xl border border-white/10 bg-black/20 p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">
                      Skema {index + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeScheme(index)}
                      className="text-xs text-red-400 hover:text-red-300"
                    >
                      Hapus
                    </button>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs text-white/45">
                      Nama Skema
                    </label>
                    <input
                      value={scheme.name}
                      onChange={event =>
                        updateScheme(index, 'name', event.target.value)
                      }
                      placeholder="Contoh: Skema Standar"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs text-white/45">
                      Key Unik
                    </label>
                    <input
                      value={scheme.key}
                      onChange={event =>
                        updateScheme(
                          index,
                          'key',
                          event.target.value.toLowerCase().replace(/\s+/g, '-')
                        )
                      }
                      placeholder="skema-standar"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs text-white/45">
                      Bagian Creator (%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={scheme.creatorSharePercent}
                      onChange={event =>
                        updateScheme(index, 'creatorSharePercent', event.target.value)
                      }
                      placeholder="Tentukan persentase"
                      className={inputClass}
                    />
                  </div>

                  <label className="flex items-center gap-2 text-sm text-gray-300">
                    <input
                      type="checkbox"
                      checked={scheme.active}
                      onChange={event =>
                        updateScheme(index, 'active', event.target.checked)
                      }
                      className="accent-[#D9C8D8]"
                    />
                    Skema aktif dan tersedia untuk Creator
                  </label>
                </div>
              ))}

              <button
                type="button"
                onClick={addScheme}
                disabled={schemes.length >= 20}
                className="w-full rounded-xl border border-dashed border-[#D9C8D8]/40 px-4 py-3 text-sm font-medium text-[#F0E8F0] hover:bg-[#D9C8D8]/10 disabled:opacity-40"
              >
                + Tambah Skema
              </button>
            </div>
          </section>
        )}

        <button
          onClick={saveSettings}
          disabled={saving}
          className="mt-5 w-full rounded-xl bg-[#D9C8D8] px-6 py-3 font-semibold text-black disabled:opacity-50"
        >
          {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
        </button>
      </div>
    </main>
  )
}
    
