'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Megaphone } from 'lucide-react'

type AnnouncementItem = {
  id: string
  content: string
  createdAt?: string
}

export default function AnnouncementsPage() {
  const [items, setItems] = useState<AnnouncementItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/announcements', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Gagal memuat pengumuman')
        const result = await response.json()
        if (!result.success || !Array.isArray(result.data)) throw new Error('Data tidak valid')
        setItems(result.data)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [])

  return (
    <main className="ellaria-home-redesign min-h-screen px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#97a7d3]/35 bg-white/70 px-4 py-2 text-xs font-semibold text-[#34496f] shadow-sm transition hover:bg-white">
          <ArrowLeft size={15} /> Kembali ke Beranda
        </Link>
        <header className="mb-6 rounded-3xl border border-[#97a7d3]/35 bg-white/75 p-5 shadow-[0_8px_28px_rgba(42,58,88,.07)] backdrop-blur-xl sm:p-7">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-[#97a7d3]/25 text-[#34496f]">
            <Megaphone size={19} />
          </div>
          <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#64769b]">Ellaria Updates</p>
          <h1 className="mt-1 text-2xl font-bold text-[#263653] sm:text-3xl">Pengumuman</h1>
          <p className="mt-2 text-sm text-[#64718a]">Informasi terbaru dari Ellaria.</p>
        </header>
        {loading ? (
          <div className="rounded-2xl border border-[#97a7d3]/30 bg-white/70 p-5 text-sm text-[#64718a]">Memuat pengumuman...</div>
        ) : error ? (
          <div role="alert" className="rounded-2xl border border-rose-200 bg-white/80 p-5 text-sm text-rose-700">Pengumuman belum dapat dimuat. Coba lagi nanti.</div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-[#97a7d3]/30 bg-white/70 p-5 text-sm text-[#64718a]">Belum ada pengumuman aktif.</div>
        ) : (
          <div className="space-y-3">
            {items.map(item => (
              <article key={item.id} className="rounded-2xl border border-[#97a7d3]/30 bg-white/80 p-4 shadow-[0_5px_18px_rgba(42,58,88,.05)] sm:p-5">
                <p className="whitespace-pre-wrap break-words text-sm leading-7 text-[#34496f]">{item.content}</p>
                {item.createdAt && <time className="mt-3 block text-[10px] text-[#8290aa]">{new Date(item.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</time>}
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
