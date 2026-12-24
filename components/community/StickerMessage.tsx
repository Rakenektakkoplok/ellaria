
'use client'

const stickerData: Record<string, { label: string; text: string; style: string }> = {
  hello: { label: 'Halo', text: 'HALO!', style: 'bg-sky-300/15 text-sky-200' },
  thanks: { label: 'Terima kasih', text: 'TERIMA KASIH', style: 'bg-blue-300/15 text-blue-200' },
  sorry: { label: 'Maaf', text: 'MAAF YA', style: 'bg-cyan-300/15 text-cyan-200' },
  love: { label: 'Suka', text: 'SUKA!', style: 'bg-rose-300/15 text-rose-200' },
  laugh: { label: 'Lucu', text: 'HAHA!', style: 'bg-amber-300/15 text-amber-200' },
  wow: { label: 'Terkejut', text: 'WOW!', style: 'bg-teal-300/15 text-teal-200' },
  sad: { label: 'Sedih', text: 'HUHU...', style: 'bg-sky-200/15 text-sky-100' },
  congrats: { label: 'Selamat', text: 'SELAMAT!', style: 'bg-emerald-300/15 text-emerald-200' },
}

export function getStickerId(content: string): string | null {
  const match = content.match(/^\[sticker:([a-z]+)\]$/)
  return match && stickerData[match[1]] ? match[1] : null
}

export default function StickerMessage({ stickerId }: { stickerId: string }) {
  const sticker = stickerData[stickerId]

  if (!sticker) return null

  return (
    <div
      role="img"
      aria-label={`Sticker ${sticker.label}`}
      className={`flex min-h-24 min-w-32 max-w-48 items-center justify-center rounded-2xl border border-[#8eb8d7]/15 px-5 py-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ${sticker.style}`}
    >
      <span className="text-center text-lg font-black tracking-wider">
        {sticker.text}
      </span>
    </div>
  )
}
    
