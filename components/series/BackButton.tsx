'use client'

import { useRouter } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'

export default function BackButton() {
  const router = useRouter()

  return (
    <button
      type="button"
      onClick={() => router.back()}
      className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#97A7D3]/35 bg-white/65 px-4 text-xs font-semibold text-[#263653] shadow-sm backdrop-blur-xl transition hover:-translate-x-0.5 hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#97A7D3]"
    >
      <ArrowLeft size={15} />
      Kembali
    </button>
  )
}
