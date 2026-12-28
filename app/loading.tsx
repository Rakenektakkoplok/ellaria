
import { BookOpen } from 'lucide-react'

export default function Loading() {
  return (
    <main
      aria-busy="true"
      aria-live="polite"
      className="mx-auto min-h-[65vh] w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8"
    >
      <span className="sr-only">Memuat halaman Ellaria...</span>

      <div className="flex min-h-[52vh] flex-col items-center justify-center">
        <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-200/15 bg-rose-200/[0.07]">
          <BookOpen
            size={25}
            strokeWidth={1.7}
            className="text-rose-200"
            aria-hidden="true"
          />
          <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-[#241d27] bg-rose-200 motion-safe:animate-pulse" />
        </div>

        <p className="mt-4 text-sm font-medium text-white/75">
          Menyiapkan halaman
        </p>
        <p className="mt-1 text-xs text-white/40">
          Mohon tunggu sebentar...
        </p>

        <div className="mt-8 w-full max-w-md space-y-3" aria-hidden="true">
          <div className="h-3 w-2/5 rounded-full bg-white/[0.07] motion-safe:animate-pulse" />
          <div className="h-3 w-full rounded-full bg-white/[0.05] motion-safe:animate-pulse" />
          <div className="h-3 w-4/5 rounded-full bg-white/[0.05] motion-safe:animate-pulse" />
          <div className="grid grid-cols-3 gap-3 pt-3">
            <div className="aspect-[4/5] rounded-xl bg-white/[0.05] motion-safe:animate-pulse" />
            <div className="aspect-[4/5] rounded-xl bg-white/[0.05] motion-safe:animate-pulse" />
            <div className="aspect-[4/5] rounded-xl bg-white/[0.05] motion-safe:animate-pulse" />
          </div>
        </div>
      </div>
    </main>
  )
}
    
