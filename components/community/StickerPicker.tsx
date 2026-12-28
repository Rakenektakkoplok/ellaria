
'use client'

type Sticker = {
  id: string
  label: string
  text: string
  style: string
}

const stickers: Sticker[] = [
  { id: 'hello', label: 'Halo', text: 'HALO!', style: 'bg-rose-300/15 text-rose-200' },
  { id: 'thanks', label: 'Terima kasih', text: 'TERIMA KASIH', style: 'bg-rose-300/15 text-rose-200' },
  { id: 'sorry', label: 'Maaf', text: 'MAAF YA', style: 'bg-rose-300/15 text-rose-200' },
  { id: 'love', label: 'Suka', text: 'SUKA!', style: 'bg-rose-300/15 text-rose-200' },
  { id: 'laugh', label: 'Lucu', text: 'HAHA!', style: 'bg-amber-300/15 text-amber-200' },
  { id: 'wow', label: 'Terkejut', text: 'WOW!', style: 'bg-rose-300/15 text-rose-200' },
  { id: 'sad', label: 'Sedih', text: 'HUHU...', style: 'bg-rose-200/15 text-rose-100' },
  { id: 'congrats', label: 'Selamat', text: 'SELAMAT!', style: 'bg-emerald-300/15 text-emerald-200' },
]

type Props = {
  onSelect: (stickerId: string) => void
  disabled?: boolean
}

export default function StickerPicker({ onSelect, disabled = false }: Props) {
  return (
    <div className="grid grid-cols-4 gap-2 rounded-2xl border border-[#d9a0bd]/15 bg-[#241d27]/95 p-3 shadow-xl backdrop-blur-xl">
      {stickers.map(sticker => (
        <button
          key={sticker.id}
          type="button"
          disabled={disabled}
          onClick={() => onSelect(sticker.id)}
          className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-xl border border-[#d9a0bd]/10 bg-[#382c39]/45 p-2 transition hover:border-[#d9a0bd]/35 hover:bg-[#4b3947]/65 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
          aria-label={`Kirim sticker ${sticker.label}`}
        >
          <span className={`flex min-h-11 w-full items-center justify-center rounded-lg px-1 text-center text-[10px] font-black tracking-wide ${sticker.style}`}>
            {sticker.text}
          </span>
          <span className="text-[10px] text-[#c9aebb]">{sticker.label}</span>
        </button>
      ))}
    </div>
  )
}
    
