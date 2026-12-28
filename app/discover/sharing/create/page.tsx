
'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft,
  Gift,
  Package,
  ImagePlus,
  X,
  Send,
  RefreshCw,
  CheckCircle2,
} from 'lucide-react'

type InventoryItem = {
  id: string
  name: string
  description: string | null
  type: string
  itemId: string | null
  value: string | null
  isTransferable: boolean
  ownedCopies: number
  availableCopies: number
}

type PreviewImage = {
  id: string
  file: File
  preview: string
}

const MAX_IMAGES = 10
const MAX_SIZE = 3 * 1024 * 1024

export default function CreateGiveawayPage() {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [items, setItems] = useState<InventoryItem[]>([])
  const [selectedItemId, setSelectedItemId] = useState('')
  const [claimLimit, setClaimLimit] = useState('10')
  const [content, setContent] = useState('')
  const [images, setImages] = useState<PreviewImage[]>([])
  const [loadingItems, setLoadingItems] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const selectedItem = items.find(
    (item) => item.id === selectedItemId
  )

  async function loadInventory() {
    setLoadingItems(true)
    setError('')

    try {
      const response = await fetch('/api/sharing/inventory', {
        cache: 'no-store',
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Gagal mengambil inventaris'
        )
      }

      const availableItems: InventoryItem[] = data.items || []

      setItems(availableItems)

      setSelectedItemId((current) => {
        if (
          current &&
          availableItems.some((item) => item.id === current)
        ) {
          return current
        }

        return availableItems[0]?.id || ''
      })
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal mengambil inventaris'
      )
    } finally {
      setLoadingItems(false)
    }
  }

  useEffect(() => {
    loadInventory()
  }, [])

  function addImages(files: FileList | null) {
    if (!files) return

    setError('')

    const selected = Array.from(files)
    const remaining = MAX_IMAGES - images.length

    if (remaining <= 0) {
      setError('Maksimal 10 gambar per giveaway.')
      return
    }

    const validImages: PreviewImage[] = []

    for (const file of selected.slice(0, remaining)) {
      if (
        !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
      ) {
        setError('Gunakan gambar JPEG, PNG, atau WebP.')
        continue
      }

      if (file.size > MAX_SIZE) {
        setError(`${file.name} melebihi batas ukuran 3MB.`)
        continue
      }

      validImages.push({
        id: `${file.name}-${file.lastModified}-${Math.random()}`,
        file,
        preview: URL.createObjectURL(file),
      })
    }

    setImages((current) => [...current, ...validImages])

    if (selected.length > remaining) {
      setError(
        'Sebagian gambar tidak ditambahkan karena batas maksimal 10.'
      )
    }
  }

  function removeImage(id: string) {
    setImages((current) => {
      const target = current.find((image) => image.id === id)

      if (target) {
        URL.revokeObjectURL(target.preview)
      }

      return current.filter((image) => image.id !== id)
    })
  }

  async function uploadImage(file: File): Promise<string> {
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()

      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result)
        } else {
          reject(new Error('Gagal membaca gambar.'))
        }
      }

      reader.onerror = () => reject(new Error('Gagal membaca gambar.'))
      reader.readAsDataURL(file)
    })

    const response = await fetch('/api/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        file: base64,
        fileName: file.name,
        mimeType: file.type,
        folder: 'posts',
      }),
    })

    const data = await response.json()

    if (!response.ok || !data.success || !data.data?.url) {
      throw new Error(
        data.message || 'Gagal mengunggah gambar.'
      )
    }

    return data.data.url
  }

  async function submitGiveaway() {
    if (submitting) return

    setError('')

    if (!selectedItemId) {
      setError('Pilih item yang ingin dibagikan.')
      return
    }

    const parsedLimit = Number(claimLimit)

    if (
      !Number.isInteger(parsedLimit) ||
      parsedLimit < 1 ||
      parsedLimit > 1000
    ) {
      setError('Batas klaim harus berupa angka 1 sampai 1000.')
      return
    }

    if (!content.trim() && images.length === 0) {
      setError('Tambahkan deskripsi atau gambar giveaway.')
      return
    }

    setSubmitting(true)

    try {
      const mediaUrls: string[] = []

      for (const image of images) {
        mediaUrls.push(await uploadImage(image.file))
      }

      const response = await fetch('/api/sharing/giveaways', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          inventoryItemId: selectedItemId,
          claimLimit: parsedLimit,
          content: content.trim() || null,
          mediaUrls,
        }),
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Gagal membuat giveaway.'
        )
      }

      images.forEach((image) => {
        URL.revokeObjectURL(image.preview)
      })

      router.replace('/discover/sharing')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat membuat giveaway.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="min-h-screen bg-[#211923] px-3 pb-24 pt-4 text-white sm:px-5">
      <div className="mx-auto max-w-2xl">
        <header className="mb-4">
          <Link
            href="/discover/sharing"
            className="mb-4 inline-flex items-center gap-2 text-xs text-[#e7a9c6]/70"
          >
            <ArrowLeft size={15} />
            Kembali ke Sharing
          </Link>

          <div className="flex items-center gap-2 text-[#f3dce8]">
            <Gift size={19} />
            <span className="text-[10px] font-semibold uppercase tracking-[0.2em]">
              Community sharing
            </span>
          </div>

          <h1 className="mt-2 text-xl font-bold">
            Buat Giveaway
          </h1>

          <p className="mt-2 text-xs leading-5 text-white/45">
            Bagikan item milikmu kepada komunitas Ellaria.
            Pengguna lain dapat mengajukan klaim dan kamu
            bebas memilih penerimanya.
          </p>
        </header>

        <section className="rounded-xl border border-white/10 bg-[#4b3042]/75 p-3 sm:p-4">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold">
              Pilih item giveaway
            </h2>

            <button
              type="button"
              onClick={loadInventory}
              disabled={loadingItems || submitting}
              className="flex items-center gap-1.5 text-xs text-[#f3dce8]/70 disabled:opacity-40"
            >
              <RefreshCw
                size={13}
                className={loadingItems ? 'animate-spin' : ''}
              />
              Muat ulang
            </button>
          </div>

          {loadingItems ? (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-6 text-center text-xs text-white/45">
              Memuat inventaris...
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-6 text-center">
              <Package
                size={28}
                className="mx-auto mb-3 text-white/30"
              />
              <p className="text-sm font-medium">
                Belum ada item yang bisa dibagikan
              </p>
              <p className="mt-2 text-xs leading-5 text-white/40">
                Item harus sudah kamu miliki dan memiliki izin
                untuk dipindahtangankan.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {items.map((item) => {
                const active = selectedItemId === item.id

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedItemId(item.id)}
                    disabled={submitting}
                    className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${
                      active
                        ? 'border-[#e7a9c6]/50 bg-[#e7a9c6]/[0.08]'
                        : 'border-white/10 bg-white/[0.025] hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#f3dce8]/[0.08] text-[#f3dce8]">
                      <Package size={20} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">
                        {item.name}
                      </p>

                      <p className="mt-1 text-[11px] text-white/40">
                        {item.type} · Tersedia {item.availableCopies} salinan
                      </p>

                      {item.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-white/35">
                          {item.description}
                        </p>
                      )}
                    </div>

                    <div
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                        active
                          ? 'border-[#e7a9c6] bg-[#e7a9c6] text-[#211923]'
                          : 'border-white/25'
                      }`}
                    >
                      {active && <CheckCircle2 size={14} />}
                    </div>
                  </button>
                )
              })}
            </div>
          )}

          {selectedItem && (
            <div className="mt-3 rounded-xl border border-[#f3dce8]/10 bg-[#f3dce8]/[0.04] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#f3dce8]/60">
                Item dipilih
              </p>
              <p className="mt-1 text-sm font-semibold">
                {selectedItem.name}
              </p>
              <p className="mt-1 text-xs text-white/40">
                {selectedItem.ownedCopies} salinan dimiliki ·{' '}
                {selectedItem.availableCopies} salinan tersedia
              </p>
            </div>
          )}
        </section>

        <section className="mt-5 rounded-xl border border-white/10 bg-[#4b3042]/75 p-3 sm:p-4">
          <h2 className="mb-3 text-sm font-semibold">
            Pengaturan klaim
          </h2>

          <label
            htmlFor="claimLimit"
            className="mb-2 block text-xs text-white/60"
          >
            Batas jumlah klaim
          </label>

          <input
            id="claimLimit"
            type="number"
            min={1}
            max={1000}
            step={1}
            value={claimLimit}
            onChange={(event) => setClaimLimit(event.target.value)}
            disabled={submitting}
            className="w-full rounded-xl border border-white/10 bg-[#211923] px-3 py-3 text-sm text-white outline-none focus:border-[#e7a9c6]/50"
          />

          <p className="mt-2 text-[11px] leading-5 text-white/40">
            Maksimal 1000 klaim. Jumlah klaim bukan jumlah penerima
            yang wajib dipilih. Kamu tetap bebas memilih sebagian
            atau seluruh pengklaim.
          </p>
        </section>

        <section className="mt-5 rounded-xl border border-white/10 bg-[#4b3042]/75 p-3 sm:p-4">
          <h2 className="mb-3 text-sm font-semibold">
            Deskripsi giveaway
          </h2>

          <textarea
            value={content}
            onChange={(event) => setContent(event.target.value)}
            maxLength={5000}
            rows={6}
            disabled={submitting}
            placeholder="Ceritakan item yang kamu bagikan..."
            className="w-full resize-y rounded-xl border border-white/10 bg-[#211923] p-3 text-sm leading-6 text-white outline-none placeholder:text-white/30 focus:border-[#e7a9c6]/50"
          />

          <div className="mt-2 flex justify-end text-[11px] text-white/35">
            {content.length}/5000
          </div>

          {images.length > 0 && (
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {images.map((image) => (
                <div
                  key={image.id}
                  className="relative aspect-square overflow-hidden rounded-xl bg-black/20"
                >
                  <img
                    src={image.preview}
                    alt="Pratinjau gambar giveaway"
                    className="h-full w-full object-cover"
                  />

                  <button
                    type="button"
                    onClick={() => removeImage(image.id)}
                    disabled={submitting}
                    className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white"
                    aria-label="Hapus gambar"
                  >
                    <X size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 flex items-center justify-between border-t border-white/[0.08] pt-4">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={submitting || images.length >= MAX_IMAGES}
              className="flex items-center gap-2 rounded-xl border border-[#e7a9c6]/20 bg-[#e7a9c6]/[0.08] px-3 py-2.5 text-xs font-medium text-[#f3dce8] disabled:opacity-40"
            >
              <ImagePlus size={17} />
              Tambah gambar
            </button>

            <span className="text-[11px] text-white/40">
              {images.length}/{MAX_IMAGES} gambar
            </span>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              hidden
              onChange={(event) => {
                addImages(event.target.files)
                event.target.value = ''
              }}
            />
          </div>
        </section>

        <div className="mt-5 rounded-xl border border-[#f3dce8]/10 bg-[#f3dce8]/[0.04] p-3">
          <p className="text-xs font-semibold text-[#f3dce8]">
            Informasi penting
          </p>
          <p className="mt-1 text-xs leading-5 text-white/45">
            Membuat giveaway tidak langsung memindahkan item.
            Setelah memilih penerima, kamu perlu menyiapkan item
            dan mengirimkannya melalui halaman Sharing.
          </p>
        </div>

        {error && (
          <p className="mt-4 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-xs text-red-200">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={submitGiveaway}
          disabled={
            submitting ||
            loadingItems ||
            items.length === 0 ||
            !selectedItemId
          }
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-[#e7a9c6] px-4 py-3.5 text-sm font-semibold text-[#211923] transition hover:bg-[#f3dce8] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Send size={17} />
          {submitting ? 'Menerbitkan giveaway...' : 'Terbitkan giveaway'}
        </button>

        <p className="mt-3 text-center text-[11px] text-white/35">
          Giveaway akan diterbitkan secara publik.
          Gambar maksimal 3MB per file.
        </p>
      </div>
    </main>
  )
}
    
