
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import {
  ArrowLeft,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  MessageCircle,
  Save,
  ShieldCheck,
  ShoppingBag,
  Users,
  BookOpen,
  Trophy,
  Newspaper,
  Volume2,
  Vibrate,
  AlertCircle,
} from 'lucide-react'

type Preferences = {
  enabled: boolean
  categories: {
    privateMessages: boolean
    groupMessages: boolean
    latestPosts: boolean
    commentsReplies: boolean
    communityActivity: boolean
    comicUpdates: boolean
    announcements: boolean
    rankingsAchievements: boolean
    shopTransactions: boolean
  }
  doNotDisturb: {
    enabled: boolean
    start: string
    end: string
  }
  timeZone: string
  sound: boolean
  vibration: boolean
  hideContent: boolean
}

const DEFAULT_PREFERENCES: Preferences = {
  enabled: false,
  categories: {
    privateMessages: false,
    groupMessages: false,
    latestPosts: false,
    commentsReplies: false,
    communityActivity: false,
    comicUpdates: false,
    announcements: false,
    rankingsAchievements: false,
    shopTransactions: false,
  },
  doNotDisturb: {
    enabled: false,
    start: '22:00',
    end: '07:00',
  },
  timeZone: 'UTC',
  sound: false,
  vibration: false,
  hideContent: true,
}

const CATEGORY_ITEMS = [
  {
    key: 'privateMessages',
    title: 'Pesan pribadi',
    description: 'Pesan baru dari pengguna lain.',
    icon: MessageCircle,
  },
  {
    key: 'groupMessages',
    title: 'Pesan grup',
    description: 'Aktivitas pesan di grup dan ruang komunitas.',
    icon: Users,
  },
  {
    key: 'latestPosts',
    title: 'Postingan terbaru',
    description: 'Postingan dan aktivitas akun yang diikuti.',
    icon: Newspaper,
  },
  {
    key: 'commentsReplies',
    title: 'Komentar dan balasan',
    description: 'Komentar baru dan balasan pada kontenmu.',
    icon: MessageCircle,
  },
  {
    key: 'communityActivity',
    title: 'Aktivitas komunitas',
    description: 'Aktivitas komunitas dan ruang diskusi.',
    icon: Users,
  },
  {
    key: 'comicUpdates',
    title: 'Update komik',
    description: 'Chapter terbaru dari seri yang diikuti.',
    icon: BookOpen,
  },
  {
    key: 'announcements',
    title: 'Pengumuman Ellaria',
    description: 'Informasi resmi dan pemberitahuan platform.',
    icon: Bell,
  },
  {
    key: 'rankingsAchievements',
    title: 'Ranking dan pencapaian',
    description: 'Perubahan ranking serta pencapaian akun.',
    icon: Trophy,
  },
  {
    key: 'shopTransactions',
    title: 'Shop dan transaksi',
    description: 'Informasi pembelian dan transaksi Shop.',
    icon: ShoppingBag,
  },
] as const

type CategoryKey = keyof Preferences['categories']

function Toggle({
  checked,
  onChange,
  disabled = false,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40 ${
        checked
          ? 'border-[#f3dce8]/50 bg-[#e7a9c6]/70'
          : 'border-white/15 bg-[#382c39]/80'
      }`}
    >
      <span
        className={`pointer-events-none block h-5 w-5 rounded-full border border-white/40 bg-[#f3dce8] shadow-[0_1px_5px_rgba(0,0,0,0.3)] transition-transform duration-200 ${
          checked
            ? 'translate-x-[22px]'
            : 'translate-x-[3px]'
        }`}
      />
    </button>
  )
}

export default function NotificationSettingsPage() {
  const router = useRouter()
  const { status } = useSession()

  const [preferences, setPreferences] =
    useState<Preferences>(DEFAULT_PREFERENCES)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const loadRequestRef = useRef(0)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const loadPreferences = useCallback(async () => {
    const requestId = ++loadRequestRef.current
    try {
      const response = await fetch(
        '/api/notifications/preferences',
        { cache: 'no-store' }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Gagal mengambil pengaturan.'
        )
      }

      if (requestId !== loadRequestRef.current) return
      const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
      setPreferences({
        ...DEFAULT_PREFERENCES,
        ...result.data,
        categories: {
          ...DEFAULT_PREFERENCES.categories,
          ...result.data.categories,
        },
        doNotDisturb: {
          ...DEFAULT_PREFERENCES.doNotDisturb,
          ...result.data.doNotDisturb,
        },
        timeZone: typeof result.data.timeZone === 'string' ? result.data.timeZone : browserTimeZone,
      })
    } catch (err) {
      if (requestId === loadRequestRef.current) setError(err instanceof Error ? err.message : 'Terjadi kesalahan.')
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login')
      return
    }

    if (status === 'authenticated') {
      loadPreferences()
    }
  }, [status, router, loadPreferences])

  function updateCategory(
    key: CategoryKey,
    value: boolean
  ) {
    setPreferences((current) => ({
      ...current,
      categories: {
        ...current.categories,
        [key]: value,
      },
    }))
    setMessage('')
    setError('')
  }

  function updatePreference<K extends keyof Preferences>(
    key: K,
    value: Preferences[K]
  ) {
    setPreferences((current) => ({
      ...current,
      [key]: value,
    }))
    setMessage('')
    setError('')
  }

  async function savePreferences(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    setSaving(true)
    setMessage('')
    setError('')

    try {
      const response = await fetch(
        '/api/notifications/preferences',
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            ...preferences,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || preferences.timeZone || 'UTC',
          }),
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Gagal menyimpan pengaturan.'
        )
      }

      setMessage('Pengaturan berhasil disimpan.')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat menyimpan.'
      )
    } finally {
      setSaving(false)
    }
  }

  if (status === 'loading' || loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#211923] text-white">
        <div className="flex items-center gap-3 text-sm text-white/55">
          <Loader2 className="h-5 w-5 animate-spin text-[#e7a9c6]" />
          Memuat pengaturan...
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#211923] px-3 pb-24 pt-4 text-white">
      <div className="mx-auto max-w-2xl">
        <Link
          href="/profile"
          className="liquid-glass mb-4 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm text-white/75 transition hover:border-[#e7a9c6]/40 hover:text-[#f3dce8]"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali
        </Link>

        <form onSubmit={savePreferences}>
          <div className="liquid-glass overflow-hidden rounded-xl">
            <div className="border-b border-white/10 p-4 sm:p-5">
              <div className="flex items-center gap-3">
                <div className="liquid-glass flex h-11 w-11 items-center justify-center rounded-xl text-[#f3dce8]">
                  <Bell className="h-5 w-5" />
                </div>

                <div>
                  <h1 className="font-[Cambria,Georgia,serif] text-xl font-bold">
                    Pengaturan Notifikasi
                  </h1>
                  <p className="mt-1 text-xs text-white/50">
                    Atur pemberitahuan yang ingin kamu terima.
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-6 p-4 sm:p-5">
              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-red-300/20 bg-red-400/10 p-3 text-sm text-red-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  {error}
                </div>
              )}

              {message && (
                <div className="flex items-center gap-2 rounded-xl border border-[#e7a9c6]/20 bg-[#e7a9c6]/10 p-3 text-sm text-[#f3dce8]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  {message}
                </div>
              )}

              <section className="liquid-glass rounded-xl p-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    {preferences.enabled ? (
                      <Bell className="h-5 w-5 text-[#f3dce8]" />
                    ) : (
                      <BellOff className="h-5 w-5 text-white/40" />
                    )}

                    <div>
                      <h2 className="text-sm font-semibold">
                        Aktifkan notifikasi
                      </h2>
                      <p className="mt-1 text-xs text-white/45">
                        {preferences.enabled
                          ? 'Preferensi notifikasi aktif.'
                          : 'Semua notifikasi dinonaktifkan.'}
                      </p>
                    </div>
                  </div>

                  <Toggle
                    checked={preferences.enabled}
                    onChange={(value) =>
                      updatePreference('enabled', value)
                    }
                  />
                </div>
              </section>

              <section>
                <div className="mb-3">
                  <h2 className="text-sm font-semibold">
                    Kategori Notifikasi
                  </h2>
                  <p className="mt-1 text-xs text-white/45">
                    Pilih jenis aktivitas yang ingin diberitahukan.
                  </p>
                </div>

                <div className="liquid-glass divide-y divide-white/[0.07] overflow-hidden rounded-xl">
                  {CATEGORY_ITEMS.map((item) => {
                    const Icon = item.icon

                    return (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-3 p-4 transition hover:bg-[#e7a9c6]/[0.04]"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#e7a9c6]/15 bg-[#e7a9c6]/[0.07] text-[#f3dce8]">
                            <Icon className="h-4 w-4" />
                          </div>

                          <div className="min-w-0">
                            <p className="text-sm font-medium">
                              {item.title}
                            </p>
                            <p className="mt-1 text-xs text-white/45">
                              {item.description}
                            </p>
                          </div>
                        </div>

                        <Toggle
                          checked={preferences.categories[item.key]}
                          disabled={!preferences.enabled}
                          onChange={(value) =>
                            updateCategory(item.key, value)
                          }
                        />
                      </div>
                    )
                  })}
                </div>
              </section>

              <section>
                <div className="mb-3 flex items-center gap-2">
                  <Clock className="h-4 w-4 text-[#f3dce8]" />
                  <h2 className="text-sm font-semibold">
                    Jangan Ganggu
                  </h2>
                </div>

                <div className="liquid-glass rounded-xl p-4">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium">
                        Aktifkan mode Jangan Ganggu
                      </p>
                      <p className="mt-1 text-xs text-white/45">
                        Jeda notifikasi selama jadwal tertentu.
                      </p>
                    </div>

                    <Toggle
                      checked={preferences.doNotDisturb.enabled}
                      onChange={(value) =>
                        updatePreference('doNotDisturb', {
                          ...preferences.doNotDisturb,
                          enabled: value,
                        })
                      }
                    />
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <label className="text-xs text-white/55">
                      Mulai
                      <input
                        type="time"
                        value={preferences.doNotDisturb.start}
                        onChange={(event) =>
                          updatePreference('doNotDisturb', {
                            ...preferences.doNotDisturb,
                            start: event.target.value,
                          })
                        }
                        className="mt-2 w-full rounded-lg border border-[#d9a0bd]/15 bg-[#382c39]/80 px-3 py-2.5 text-sm text-white outline-none focus:border-[#e7a9c6]/50"
                      />
                    </label>

                    <label className="text-xs text-white/55">
                      Berakhir
                      <input
                        type="time"
                        value={preferences.doNotDisturb.end}
                        onChange={(event) =>
                          updatePreference('doNotDisturb', {
                            ...preferences.doNotDisturb,
                            end: event.target.value,
                          })
                        }
                        className="mt-2 w-full rounded-lg border border-[#d9a0bd]/15 bg-[#382c39]/80 px-3 py-2.5 text-sm text-white outline-none focus:border-[#e7a9c6]/50"
                      />
                    </label>
                  </div>
                </div>
              </section>

              <section>
                <div className="mb-3">
                  <h2 className="text-sm font-semibold">
                    Preferensi Perangkat
                  </h2>
                  <p className="mt-1 text-xs text-white/45">
                    Atur tampilan dan suara notifikasi.
                  </p>
                </div>

                <div className="liquid-glass divide-y divide-white/[0.07] overflow-hidden rounded-xl">
                  <div className="flex items-center justify-between gap-3 p-4">
                    <div className="flex items-center gap-3">
                      <Volume2 className="h-5 w-5 text-[#f3dce8]" />
                      <div>
                        <p className="text-sm font-medium">Suara</p>
                        <p className="mt-1 text-xs text-white/45">
                          Izinkan suara notifikasi.
                        </p>
                      </div>
                    </div>

                    <Toggle
                      checked={preferences.sound}
                      onChange={(value) =>
                        updatePreference('sound', value)
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 p-4">
                    <div className="flex items-center gap-3">
                      <Vibrate className="h-5 w-5 text-[#f3dce8]" />
                      <div>
                        <p className="text-sm font-medium">Getaran</p>
                        <p className="mt-1 text-xs text-white/45">
                          Izinkan getaran pada perangkat.
                        </p>
                      </div>
                    </div>

                    <Toggle
                      checked={preferences.vibration}
                      onChange={(value) =>
                        updatePreference('vibration', value)
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 p-4">
                    <div className="flex items-center gap-3">
                      <Lock className="h-5 w-5 text-[#f3dce8]" />
                      <div>
                        <p className="text-sm font-medium">
                          Sembunyikan isi notifikasi
                        </p>
                        <p className="mt-1 text-xs text-white/45">
                          Sembunyikan pesan pada layar terkunci.
                        </p>
                      </div>
                    </div>

                    <Toggle
                      checked={preferences.hideContent}
                      onChange={(value) =>
                        updatePreference('hideContent', value)
                      }
                    />
                  </div>
                </div>
              </section>

              <div className="liquid-glass rounded-xl p-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#f3dce8]" />
                  <p className="text-xs leading-relaxed text-white/50">
                    Pengaturan ini tersimpan pada akun Ellaria kamu.
                    Izin notifikasi browser atau perangkat tetap perlu
                    diaktifkan secara terpisah ketika fitur push
                    notification tersedia.
                  </p>
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#f3dce8]/30 bg-gradient-to-r from-[#f3dce8] to-[#d9a0bd] px-4 py-3 text-sm font-semibold text-[#1b1720] shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </main>
  )
}
    
