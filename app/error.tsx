
'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { AlertTriangle, RefreshCw, Home } from 'lucide-react'
import { ROUTES } from '@/lib/routes'

type ErrorProps = {
  error: Error & { digest?: string }
  reset: () => void
}

export default function Error({
  error,
  reset,
}: ErrorProps) {
  useEffect(() => {
    console.error('ELLARIA PAGE ERROR:', error)
  }, [error])

  return (
    <main
      role="alert"
      className="flex min-h-[70vh] w-full items-center justify-center px-4 py-10"
    >
      <section className="w-full max-w-md rounded-2xl border border-rose-200/10 bg-[#382c39] p-6 text-center shadow-lg sm:p-8">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-200/15 bg-amber-200/[0.07]">
          <AlertTriangle
            size={25}
            strokeWidth={1.8}
            className="text-amber-200"
            aria-hidden="true"
          />
        </div>

        <h1 className="mt-5 text-lg font-semibold text-[#F5F7FB]">
          Halaman mengalami kendala
        </h1>

        <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-white/60">
          Maaf, halaman ini tidak dapat ditampilkan dengan baik.
          Coba muat ulang halaman. Jika masalah berlanjut,
          silakan kembali ke halaman utama.
        </p>

        {error.digest && (
          <p className="mt-3 text-[11px] text-white/35">
            Kode referensi: {error.digest}
          </p>
        )}

        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#e7a9c6] px-4 py-2 text-sm font-semibold text-[#241d27] transition hover:bg-[#f3c1d7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-200 focus-visible:ring-offset-2 focus-visible:ring-offset-[#382c39]"
          >
            <RefreshCw size={16} aria-hidden="true" />
            Coba lagi
          </button>

          <Link
            href={ROUTES.home}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-rose-200/15 bg-white/[0.04] px-4 py-2 text-sm font-medium text-[#F5F7FB] transition hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-200"
          >
            <Home size={16} aria-hidden="true" />
            Halaman utama
          </Link>
        </div>
      </section>
    </main>
  )
}
    
