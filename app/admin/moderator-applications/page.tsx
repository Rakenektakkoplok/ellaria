'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'

type Application = {
  id: string
  userId: string
  motivation: string
  experience: string | null
  availability: string
  status: string
  reviewNote: string | null
  createdAt: string
  username: string | null
  email: string | null
  avatar: string | null
}

type ApplicationsResponse = {
  success?: boolean
  data?: Application[]
  applications?: Application[]
  error?: string
  message?: string
}

type Filter = 'PENDING' | 'APPROVED' | 'REJECTED'

export default function ModeratorApplicationsPage() {
  const { data: session, status: sessionStatus } = useSession()
  const router = useRouter()

  // Simpan semua data dari API. Penyaringan kategori dilakukan saat render,
  // bukan ketika data pertama kali diterima.
  const [applications, setApplications] = useState<Application[]>([])
  const [filter, setFilter] = useState<Filter>('PENDING')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({})
  const [isFounder, setIsFounder] = useState(false)
  const [accessChecked, setAccessChecked] = useState(false)

  const loadApplications = useCallback(async () => {
    setLoading(true)
    setNotice('')

    try {
      const response = await fetch('/api/founder/moderator-applications', {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      })

      const result = (await response.json()) as ApplicationsResponse

      if (!response.ok || result.success === false) {
        setNotice(
          result.error ||
            result.message ||
            `Tidak bisa memuat pengajuan (HTTP ${response.status}).`,
        )
        return
      }

      const rows = Array.isArray(result.data)
        ? result.data
        : Array.isArray(result.applications)
          ? result.applications
          : null

      if (!rows) {
        setNotice('Format data dari server tidak sesuai. Muat ulang halaman atau hubungi pengelola.')
        return
      }

      setApplications(rows)
    } catch {
      setNotice('Koneksi bermasalah saat memuat pengajuan. Coba muat ulang.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (sessionStatus === 'unauthenticated') {
      router.replace('/login')
      return
    }

    if (sessionStatus === 'authenticated') {
      let active = true
      async function checkAccess() {
        try {
          const response = await fetch('/api/account/roles', { cache: 'no-store', headers: { Accept: 'application/json' } })
          const result = await response.json()
          const roles = Array.isArray(result?.data?.roles) ? result.data.roles.map((role: unknown) => String(role).toUpperCase()) : []
          if (!active) return
          const founder = response.ok && result.success === true && roles.includes('FOUNDER')
          setIsFounder(founder)
          setAccessChecked(true)
          if (founder) void loadApplications()
          else setLoading(false)
        } catch {
          if (!active) return
          setIsFounder(false)
          setAccessChecked(true)
          setNotice('Tidak dapat memeriksa akses Founder. Muat ulang halaman.')
          setLoading(false)
        }
      }
      void checkAccess()
      return () => { active = false }
    }
  }, [sessionStatus, router, loadApplications])

  const visibleApplications = useMemo(
    () =>
      applications.filter(
        (application) =>
          String(application.status || '').toUpperCase() === filter,
      ),
    [applications, filter],
  )

  async function review(applicationId: string, decision: 'APPROVE' | 'REJECT') {
    const promptText =
      decision === 'APPROVE'
        ? 'Setujui pengajuan moderator ini?'
        : 'Tolak pengajuan moderator ini?'

    if (!window.confirm(promptText)) return

    setBusyId(applicationId)
    setNotice('')

    try {
      const response = await fetch('/api/founder/moderator-applications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationId,
          decision,
          reviewNote: reviewNotes[applicationId] || '',
        }),
      })

      const result = await response.json()

      if (!response.ok || result.success === false) {
        setNotice(result.error || result.message || 'Pengajuan gagal diproses.')
        return
      }

      setNotice(
        decision === 'APPROVE'
          ? 'Pengajuan berhasil disetujui.'
          : 'Pengajuan berhasil ditolak.',
      )
      await loadApplications()
    } catch {
      setNotice('Koneksi bermasalah. Coba lagi.')
    } finally {
      setBusyId(null)
    }
  }

  if (sessionStatus === 'loading' || (sessionStatus === 'authenticated' && !accessChecked)) {
    return (
      <main className="min-h-screen bg-[#211923] p-6 text-center text-white">
        Memuat...
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#211923] px-3 py-5 text-white sm:px-5">
      <div className="mx-auto max-w-4xl">
        <button
          onClick={() => router.push('/admin/dashboard')}
          className="mb-5 text-sm text-[#e7a9c6] hover:text-[#f3e4ee]"
        >
          ← Kembali ke Dashboard
        </button>

        <div className="mb-4">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[#e7a9c6]">
            Ellaria Founder
          </p>
          <h1 className="mt-1 font-[Cambria,Georgia,serif] text-xl font-bold sm:text-2xl">
            Pengajuan Moderator
          </h1>
          <p className="mt-2 text-sm text-white/60">
            Tinjau pengajuan dan tentukan siapa yang mendapat role Moderator.
          </p>
        </div>

        {!isFounder ? (
          <div className="rounded-xl border border-red-400/20 bg-red-500/10 p-4 text-sm text-red-200">
            Halaman ini khusus Founder.
          </div>
        ) : (
          <>
            <div className="mb-5 flex flex-wrap gap-2">
              {(['PENDING', 'APPROVED', 'REJECTED'] as const).map((value) => (
                <button
                  key={value}
                  onClick={() => setFilter(value)}
                  className={`rounded-full px-4 py-2 text-sm transition ${
                    filter === value
                      ? 'bg-[#e7a9c6] text-[#211923]'
                      : 'border border-white/10 bg-white/5 text-white/65 hover:bg-white/10'
                  }`}
                >
                  {value === 'PENDING'
                    ? 'Menunggu'
                    : value === 'APPROVED'
                      ? 'Disetujui'
                      : 'Ditolak'}
                </button>
              ))}

              <button
                onClick={() => void loadApplications()}
                disabled={loading}
                className="ml-auto rounded-full border border-white/10 px-4 py-2 text-sm text-white/70 hover:bg-white/10 disabled:opacity-50"
              >
                {loading ? 'Memuat...' : 'Muat ulang'}
              </button>
            </div>

            {notice && (
              <div className="mb-4 rounded-xl border border-[#e7a9c6]/20 bg-[#e7a9c6]/10 p-3 text-sm text-[#f3e4ee]">
                {notice}
              </div>
            )}

            {loading ? (
              <p className="py-10 text-center text-sm text-white/50">
                Memuat pengajuan...
              </p>
            ) : visibleApplications.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-6 text-center text-sm text-white/50">
                Belum ada pengajuan pada kategori ini.
                {applications.length > 0 && (
                  <p className="mt-2 text-xs text-white/35">
                    Data dari server: {applications.length} pengajuan. Periksa
                    kategori status yang dipilih.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {visibleApplications.map((application) => (
                  <article
                    key={application.id}
                    className="rounded-2xl border border-white/10 bg-[#382c39] p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="font-semibold">
                          {application.username || 'Pengguna Ellaria'}
                        </h2>
                        <p className="mt-1 text-xs text-white/45">
                          {application.email || 'Email tidak tersedia'}
                        </p>
                      </div>
                      <span className="rounded-full bg-white/10 px-3 py-1 text-xs text-white/70">
                        {String(application.status).toUpperCase()}
                      </span>
                    </div>

                    <div className="mt-4 space-y-3 text-sm">
                      <div>
                        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[#e7a9c6]">
                          Alasan mendaftar
                        </p>
                        <p className="whitespace-pre-wrap text-white/80">
                          {application.motivation}
                        </p>
                      </div>

                      <div>
                        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[#e7a9c6]">
                          Pengalaman
                        </p>
                        <p className="whitespace-pre-wrap text-white/75">
                          {application.experience || 'Tidak dicantumkan'}
                        </p>
                      </div>

                      <div>
                        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[#e7a9c6]">
                          Ketersediaan
                        </p>
                        <p className="whitespace-pre-wrap text-white/75">
                          {application.availability}
                        </p>
                      </div>

                      <p className="text-xs text-white/40">
                        Dikirim:{' '}
                        {new Date(application.createdAt).toLocaleString('id-ID')}
                      </p>

                      {application.reviewNote && (
                        <p className="text-xs text-white/55">
                          Catatan: {application.reviewNote}
                        </p>
                      )}
                    </div>

                    {filter === 'PENDING' && (
                      <div className="mt-5 border-t border-white/10 pt-4">
                        <label
                          className="mb-2 block text-xs text-white/55"
                          htmlFor={`note-${application.id}`}
                        >
                          Catatan Founder (opsional)
                        </label>
                        <textarea
                          id={`note-${application.id}`}
                          value={reviewNotes[application.id] || ''}
                          onChange={(event) =>
                            setReviewNotes((current) => ({
                              ...current,
                              [application.id]: event.target.value,
                            }))
                          }
                          maxLength={1000}
                          rows={2}
                          placeholder="Tulis catatan jika diperlukan..."
                          className="w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white outline-none focus:border-[#e7a9c6]"
                        />

                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            disabled={busyId === application.id}
                            onClick={() => void review(application.id, 'APPROVE')}
                            className="rounded-xl bg-[#e7a9c6] px-4 py-2 text-sm font-semibold hover:bg-[#f3dce8] disabled:opacity-50"
                          >
                            {busyId === application.id
                              ? 'Memproses...'
                              : 'Setujui'}
                          </button>
                          <button
                            disabled={busyId === application.id}
                            onClick={() => void review(application.id, 'REJECT')}
                            className="rounded-xl border border-red-400/30 px-4 py-2 text-sm text-red-200 hover:bg-red-500/10 disabled:opacity-50"
                          >
                            Tolak
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </main>
  )
}
