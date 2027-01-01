'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Languages, Palette, Send, Clock3 } from 'lucide-react'

type Application = {
  id: string
  requestedRole: 'CREATOR' | 'TRANSLATOR'
  status: string
  reviewNote: string | null
  createdAt: string
}

export default function RoleApplyPage() {
  const { status: sessionStatus } = useSession()
  const router = useRouter()
  const [requestedRole, setRequestedRole] = useState<'CREATOR' | 'TRANSLATOR'>('CREATOR')
  const [motivation, setMotivation] = useState('')
  const [experience, setExperience] = useState('')
  const [portfolioUrl, setPortfolioUrl] = useState('')
  const [languages, setLanguages] = useState('English, Indonesia')
  const [applications, setApplications] = useState<Application[]>([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/role-applications', { cache: 'no-store' })
      const result = await response.json()
      if (response.status === 401) { router.push('/login'); return }
      if (!response.ok || !result.success) throw new Error(result.message || 'Gagal memuat riwayat.')
      setApplications(result.data || [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data.')
    } finally {
      setLoading(false)
    }
  }, [router])

  useEffect(() => {
    if (sessionStatus === 'unauthenticated') router.push('/login')
    if (sessionStatus === 'authenticated') void load()
  }, [sessionStatus, router, load])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/role-applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestedRole,
          motivation,
          experience,
          portfolioUrl,
          languages: requestedRole === 'TRANSLATOR' ? languages.split(',').map((value) => value.trim()).filter(Boolean) : [],
        }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Pengajuan gagal dikirim.')
      setNotice(result.message || 'Pengajuan berhasil dikirim.')
      setMotivation('')
      setExperience('')
      setPortfolioUrl('')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tidak dapat mengirim pengajuan.')
    } finally {
      setSubmitting(false)
    }
  }

  const pending = applications.some((item) => item.requestedRole === requestedRole && item.status === 'PENDING')
  const field = 'mt-2 w-full rounded-xl border border-[#97A7D3]/30 bg-[#FFFFFF]/80 px-4 py-3 text-sm text-[#34496f] outline-none placeholder:text-[#8793A7] focus:border-rose-200/35'

  return (
    <main className="min-h-screen bg-[#F7F9FC] px-3 py-5 text-[#34496f] sm:py-7">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="inline-flex items-center gap-2 text-sm text-rose-100/60 hover:text-[#34496f]"><ArrowLeft size={16} /> Kembali ke Ellaria</Link>
        <header className="mt-4 rounded-2xl border border-rose-100/10 bg-gradient-to-br from-[#E7ECF5]/85 to-[#FFFFFF]/90 p-4 shadow-md sm:p-5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-rose-100/55">ELLARIA TEAM</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">Bergabung dengan tim</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-[#64718a]">Ajukan akses Creator untuk menerbitkan karya atau Translator untuk membantu menerjemahkan chapter. Founder akan meninjau setiap pengajuan.</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setRequestedRole('CREATOR')} className={`rounded-2xl border p-4 text-left transition ${requestedRole === 'CREATOR' ? 'border-rose-100/30 bg-rose-100/10' : 'border-[#97A7D3]/30 bg-[#F7F9FC]'}`}>
              <Palette size={20} className="text-rose-100" />
              <span className="mt-3 block text-sm font-semibold">Creator</span>
              <span className="mt-1 block text-xs text-[#748198]">Terbitkan seri dan chapter</span>
            </button>
            <button type="button" onClick={() => setRequestedRole('TRANSLATOR')} className={`rounded-2xl border p-4 text-left transition ${requestedRole === 'TRANSLATOR' ? 'border-rose-100/30 bg-rose-100/10' : 'border-[#97A7D3]/30 bg-[#F7F9FC]'}`}>
              <Languages size={20} className="text-rose-100" />
              <span className="mt-3 block text-sm font-semibold">Translator</span>
              <span className="mt-1 block text-xs text-[#748198]">Terjemahkan karya Ellaria</span>
            </button>
          </div>
        </header>

        {error && <p role="alert" className="mt-4 rounded-xl border border-red-300/20 bg-red-300/10 p-3 text-sm text-red-100">{error}</p>}
        {notice && <p role="status" className="mt-4 rounded-xl border border-emerald-300/20 bg-emerald-300/10 p-3 text-sm text-emerald-100">{notice}</p>}

        <section className="mt-4 rounded-2xl border border-[#97A7D3]/30 bg-[#FFFFFF]/75 p-4 shadow-md sm:p-5">
          <div className="mb-5">
            <h2 className="text-lg font-semibold">Formulir {requestedRole === 'CREATOR' ? 'Creator' : 'Translator'}</h2>
            <p className="mt-1 text-xs text-[#748198]">Isi informasi dengan jujur. Pengajuan tidak otomatis memberikan akses role.</p>
          </div>
          {pending ? (
            <div className="rounded-2xl border border-amber-200/20 bg-amber-200/10 p-4 text-sm text-amber-100">Pengajuan {requestedRole === 'CREATOR' ? 'Creator' : 'Translator'} kamu masih menunggu pemeriksaan Founder.</div>
          ) : (
            <form onSubmit={submit} className="space-y-3">
              <label className="block text-sm font-medium">Alasan ingin bergabung
                <textarea value={motivation} onChange={(e) => setMotivation(e.target.value)} minLength={40} maxLength={3000} required rows={5} placeholder="Ceritakan tujuan dan kontribusi yang ingin kamu berikan..." className={field} />
                <span className="mt-1 block text-right text-[11px] text-[#8793A7]">{motivation.length}/3000</span>
              </label>
              <label className="block text-sm font-medium">Pengalaman atau kemampuan
                <textarea value={experience} onChange={(e) => setExperience(e.target.value)} maxLength={3000} rows={3} placeholder="Pengalaman membuat karya, menulis, menyunting, atau menerjemahkan..." className={field} />
              </label>
              <label className="block text-sm font-medium">Portofolio (opsional)
                <input type="url" value={portfolioUrl} onChange={(e) => setPortfolioUrl(e.target.value)} maxLength={2048} placeholder="https://..." className={field} />
              </label>
              {requestedRole === 'TRANSLATOR' && <label className="block text-sm font-medium">Bahasa yang dikuasai
                <input value={languages} onChange={(e) => setLanguages(e.target.value)} placeholder="Contoh: English, Indonesia, Japanese" className={field} required />
                <span className="mt-1 block text-xs text-[#8793A7]">Pisahkan setiap bahasa dengan koma.</span>
              </label>}
              <button type="submit" disabled={submitting || motivation.trim().length < 40 || (requestedRole === 'TRANSLATOR' && !languages.trim())} className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-rose-100/20 bg-rose-100/15 px-4 py-3 text-sm font-semibold text-rose-50 transition hover:bg-rose-100/20 disabled:cursor-not-allowed disabled:opacity-40">
                <Send size={16} /> {submitting ? 'Mengirim...' : 'Kirim pengajuan'}
              </button>
            </form>
          )}
        </section>

        <section className="mt-5 rounded-3xl border border-[#97A7D3]/30 bg-[#F7F9FC]/55 p-5 sm:p-6">
          <h2 className="font-semibold">Riwayat pengajuan</h2>
          {loading || sessionStatus === 'loading' ? <p className="mt-4 text-sm text-[#748198]">Memuat...</p> : applications.length === 0 ? <p className="mt-4 text-sm text-[#748198]">Belum ada pengajuan.</p> : <div className="mt-4 space-y-3">
            {applications.map((item) => <article key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#97A7D3]/30 bg-white p-4">
              <div><p className="text-sm font-medium">{item.requestedRole === 'CREATOR' ? 'Creator' : 'Translator'}</p><p className="mt-1 text-xs text-[#8793A7]">{new Date(item.createdAt).toLocaleString('id-ID')}</p></div>
              <span className={`rounded-full px-3 py-1 text-xs font-medium ${item.status === 'APPROVED' ? 'bg-emerald-300/10 text-emerald-100' : item.status === 'REJECTED' ? 'bg-red-300/10 text-red-100' : 'bg-amber-300/10 text-amber-100'}`}>{item.status === 'PENDING' ? 'Menunggu' : item.status === 'APPROVED' ? 'Disetujui' : 'Ditolak'}</span>
              {item.reviewNote && <p className="w-full text-xs text-[#64718a]">Catatan Founder: {item.reviewNote}</p>}
            </article>)}
          </div>}
        </section>
      </div>
    </main>
  )
}
