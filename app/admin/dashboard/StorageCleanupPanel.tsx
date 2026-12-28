
'use client'

import { useCallback, useEffect, useState } from 'react'

type OrphanFile = {
  key: string
  size: number | null
  lastModified: string | null
}

function formatSize(size: number | null) {
  if (size === null) return 'Ukuran tidak diketahui'
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / (1024 * 1024)).toFixed(2)} MB`
}

export function StorageCleanupPanel() {
  const [files, setFiles] = useState<OrphanFile[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [deleting, setDeleting] = useState(false)
  const [message, setMessage] = useState('')

  const loadFiles = useCallback(async () => {
    setLoading(true)
    setMessage('')

    try {
      const response = await fetch('/api/admin/storage/orphans', {
        cache: 'no-store',
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal memeriksa storage.')
      }

      setFiles(result.data || [])
      setSelected([])
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Terjadi kesalahan.'
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadFiles()
  }, [loadFiles])

  function toggleFile(key: string) {
    setSelected(current =>
      current.includes(key)
        ? current.filter(item => item !== key)
        : [...current, key]
    )
  }

  function toggleAll() {
    setSelected(current =>
      current.length === files.length
        ? []
        : files.map(file => file.key)
    )
  }

  async function deleteSelected() {
    if (!selected.length || deleting) return

    const confirmed = window.confirm(
      `Hapus ${selected.length} file yang dipilih secara permanen?`
    )

    if (!confirmed) return

    setDeleting(true)
    setMessage('')

    try {
      const response = await fetch('/api/admin/storage/orphans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keys: selected }),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal menghapus file.')
      }

      setMessage(
        `${result.deleted?.length || 0} file dihapus. ` +
        `${result.failed?.length || 0} gagal.`
      )

      await loadFiles()
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Terjadi kesalahan.'
      )
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section className="glass-card mt-8 rounded-2xl border border-rose-300/10 bg-[#241d27]/85 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">
            Storage Cleanup
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            File chapter tanpa referensi database dan berumur minimal 24 jam.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadFiles()}
          disabled={loading || deleting}
          className="rounded-xl border border-rose-200/15 bg-rose-300/10 px-4 py-2 text-sm text-rose-100 transition hover:bg-rose-300/15 disabled:opacity-50"
        >
          Periksa ulang
        </button>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-300">
          {loading ? 'Memeriksa file...' : `${files.length} kandidat ditemukan`}
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={toggleAll}
            disabled={loading || deleting || files.length === 0}
            className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 disabled:opacity-40"
          >
            {selected.length === files.length && files.length > 0
              ? 'Batalkan pilihan'
              : 'Pilih semua'}
          </button>

          <button
            type="button"
            onClick={() => void deleteSelected()}
            disabled={!selected.length || deleting}
            className="rounded-lg border border-red-300/20 bg-red-400/10 px-3 py-2 text-xs text-red-200 transition hover:bg-red-400/15 disabled:opacity-40"
          >
            {deleting ? 'Menghapus...' : `Hapus pilihan (${selected.length})`}
          </button>
        </div>
      </div>

      {message && (
        <p className="mt-4 rounded-xl border border-rose-200/10 bg-rose-300/5 p-3 text-sm text-rose-100/80">
          {message}
        </p>
      )}

      <div className="mt-4 space-y-2">
        {!loading && files.length === 0 && (
          <div className="rounded-xl border border-white/5 bg-white/[0.02] p-5 text-center text-sm text-slate-400">
            Tidak ada file yatim yang memenuhi syarat.
          </div>
        )}

        {files.map(file => (
          <label
            key={file.key}
            className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/5 bg-white/[0.025] p-3 transition hover:border-rose-200/15 hover:bg-rose-300/[0.04]"
          >
            <input
              type="checkbox"
              checked={selected.includes(file.key)}
              onChange={() => toggleFile(file.key)}
              disabled={deleting}
              className="mt-1 accent-rose-400"
            />

            <span className="min-w-0 flex-1">
              <span className="block break-all text-sm text-rose-100/80">
                {file.key}
              </span>
              <span className="mt-1 block text-xs text-slate-500">
                {formatSize(file.size)}
                {file.lastModified
                  ? ` · ${new Date(file.lastModified).toLocaleString('id-ID')}`
                  : ''}
              </span>
            </span>
          </label>
        ))}
      </div>

      <p className="mt-4 text-xs leading-relaxed text-slate-500">
        File yang masih dipakai chapter tidak ditampilkan. Penghapusan
        dibatasi maksimal 100 file per proses dan dicatat di Audit Log.
      </p>
    </section>
  )
}
    
