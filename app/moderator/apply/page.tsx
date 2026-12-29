'use client'

import { FormEvent, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'

type Application = {
  id: string
  motivation: string
  experience: string | null
  availability: string
  status: string
  reviewNote: string | null
  createdAt: string
  reviewedAt: string | null
}

export default function ModeratorApplyPage() {
  const { status: sessionStatus } = useSession()
  const router = useRouter()
  const [motivation, setMotivation] = useState('')
  const [experience, setExperience] = useState('')
  const [availability, setAvailability] = useState('')
  const [applications, setApplications] = useState<Application[]>([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function loadApplications() {
    try {
      const response = await fetch('/api/moderator-applications', { cache: 'no-store' })
      const result = await response.json()
      if (response.status === 401) {
        router.push('/login')
        return
      }
      if (result.success) setApplications(result.data)
      else setError(result.message || 'Gagal memuat status pengajuan.')
    } catch {
      setError('Tidak dapat terhubung ke server.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (sessionStatus === 'unauthenticated') {
      router.push('/login')
      return
    }
    if (sessionStatus === 'authenticated') loadApplications()
  }, [sessionStatus])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setMessage('')

    try {
      const response = await fetch('/api/moderator-applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ motivation, experience, availability }),
      })
      const result = await response.json()

      if (!response.ok || !result.success) {
        setError(result.message || 'Pengajuan gagal dikirim.')
        return
      }

      setMessage(result.message || 'Pengajuan berhasil dikirim.')
      setMotivation('')
      setExperience('')
      setAvailability('')
      await loadApplications()
    } catch {
      setError('Tidak dapat terhubung ke server.')
    } finally {
      setSubmitting(false)
    }
  }

  const hasPending = applications.some((item) => item.status === 'PENDING')

  return (
    <main className="min-h-screen bg-[#101b2b] px-3 py-6 text-white">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="text-sm text-[#9fb8d4] hover:underline">← Kembali ke Ellaria</Link>
        <Link href="/team/apply" className="ml-4 text-sm text-[#DCE9F7] hover:underline">Pengajuan Creator / Translator</Link>

        <div className="mt-4 rounded-xl border border-white/10 bg-[#101b2b]/85 p-4 shadow-md md:p-5">
          <div className="mb-5">
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[#9fb8d4]">ELLARIA TEAM</p>
            <h1 className="mt-1 text-2xl font-bold">Pengajuan Moderator</h1>
            <p className="mt-3 text-sm leading-6 text-white/60">
              Isi formulir ini jika kamu ingin membantu menjaga komunitas dan kualitas konten Ellaria.
              Pengajuan akan diperiksa oleh Founder. Mengirim formulir tidak otomatis memberikan role Moderator.
            </p>
          </div>

          {message && <div className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{message}</div>}
          {error && <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}

          {loading || sessionStatus === 'loading' ? (
            <p className="py-8 text-center text-sm text-white/50">Memuat...</p>
          ) : (
            <>
              {applications.length > 0 && (
                <section className="mb-5 space-y-3">
                  <h2 className="font-semibold">Riwayat pengajuan</h2>
                  {applications.map((application) => (
                    <div key={application.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-white/40">
                          {new Date(application.createdAt).toLocaleString('id-ID')}
                        </span>
                        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          application.status === 'APPROVED'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : application.status === 'REJECTED'
                              ? 'bg-red-500/15 text-red-300'
                              : 'bg-amber-500/15 text-amber-300'
                        }`}>
                          {application.status === 'PENDING' ? 'Menunggu' : application.status === 'APPROVED' ? 'Disetujui' : 'Ditolak'}
                        </span>
                      </div>
                      {application.reviewNote && <p className="mt-2 text-sm text-white/60">Catatan Founder: {application.reviewNote}</p>}
                    </div>
                  ))}
                </section>
              )}

              {hasPending ? (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
                  Pengajuanmu sedang diperiksa. Kamu bisa mengirim pengajuan baru setelah pengajuan ini selesai diproses.
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-5">
                  <div>
                    <label htmlFor="motivation" className="mb-2 block text-sm font-medium">Alasan ingin menjadi Moderator</label>
                    <textarea
                      id="motivation"
                      value={motivation}
                      onChange={(event) => setMotivation(event.target.value)}
                      minLength={30}
                      maxLength={2000}
                      required
                      rows={5}
                      placeholder="Ceritakan alasan dan kontribusi yang ingin kamu berikan..."
                      className="w-full rounded-xl border border-white/10 bg-black/30 p-3 text-sm outline-none transition focus:border-[#9fb8d4]"
                    />
                    <p className="mt-1 text-right text-xs text-white/35">{motivation.length}/2000</p>
                  </div>

                  <div>
                    <label htmlFor="experience" className="mb-2 block text-sm font-medium">Pengalaman (opsional)</label>
                    <textarea
                      id="experience"
                      value={experience}
                      onChange={(event) => setExperience(event.target.value)}
                      maxLength={2000}
                      rows={3}
                      placeholder="Pernah menjadi moderator komunitas atau punya pengalaman terkait?"
                      className="w-full rounded-xl border border-white/10 bg-black/30 p-3 text-sm outline-none transition focus:border-[#9fb8d4]"
                    />
                  </div>

                  <div>
                    <label htmlFor="availability" className="mb-2 block text-sm font-medium">Ketersediaan waktu</label>
                    <input
                      id="availability"
                      value={availability}
                      onChange={(event) => setAvailability(event.target.value)}
                      minLength={3}
                      maxLength={500}
                      required
                      placeholder="Contoh: 1–2 jam setiap hari setelah sekolah"
                      className="w-full rounded-xl border border-white/10 bg-black/30 p-3 text-sm outline-none transition focus:border-[#9fb8d4]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || !motivation.trim() || !availability.trim()}
                    className="w-full rounded-xl bg-[#9fb8d4] px-5 py-3 font-semibold text-[#101b2b] transition hover:bg-[#dce9f7] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {submitting ? 'Mengirim...' : 'Kirim Pengajuan'}
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  )
}
