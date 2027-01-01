
'use client'

import { useEffect, useState } from 'react'
import {
  Share2,
  Copy,
  Check,
  Search,
  X,
  Users,
  Send,
  Loader2,
  ExternalLink,
} from 'lucide-react'

type ShareButtonProps = {
  postId: string
  postContent?: string | null
}

type SearchUser = {
  id: string
  displayName: string | null
  username: string
  avatar: string | null
}

export default function ShareButton({
  postId,
  postContent,
}: ShareButtonProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [users, setUsers] = useState<SearchUser[]>([])
  const [selected, setSelected] = useState<SearchUser[]>([])
  const [searching, setSearching] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [copied, setCopied] = useState(false)
  const [message, setMessage] = useState('')
  const [messageError, setMessageError] = useState(false)

  function getShareUrl() {
    return `${window.location.origin}/discover/posts/${encodeURIComponent(postId)}`
  }

  useEffect(() => {
    if (!open || query.trim().length < 2) {
      setUsers([])
      setSearching(false)
      return
    }

    let cancelled = false

    const timer = window.setTimeout(async () => {
      setSearching(true)

      try {
        const params = new URLSearchParams({
          type: 'user',
          q: query.trim(),
          limit: '10',
        })

        const response = await fetch(`/api/search?${params}`)
        const result = await response.json()

        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Pencarian gagal.')
        }

        if (!cancelled) {
          setUsers(
            (result.data?.users || []).filter(
              (user: SearchUser) =>
                !selected.some((item) => item.id === user.id)
            )
          )
        }
      } catch {
        if (!cancelled) {
          setUsers([])
        }
      } finally {
        if (!cancelled) {
          setSearching(false)
        }
      }
    }, 350)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query, open, selected])

  function toggleUser(user: SearchUser) {
    setSelected((current) => {
      if (current.some((item) => item.id === user.id)) {
        return current.filter((item) => item.id !== user.id)
      }

      if (current.length >= 20) {
        setMessage('Maksimal 20 penerima.')
        setMessageError(true)
        return current
      }

      setMessage('')
      setMessageError(false)
      return [...current, user]
    })
  }

  async function sendToUsers() {
    if (sharing || selected.length === 0) return

    setSharing(true)
    setMessage('')
    setMessageError(false)

    try {
      const response = await fetch(
        `/api/posts/${encodeURIComponent(postId)}/share`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            recipientIds: selected.map((user) => user.id),
          }),
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Postingan gagal dibagikan.'
        )
      }

      setMessage(result.message || 'Postingan berhasil dibagikan.')
      setMessageError(false)
      setSelected([])
      setQuery('')
      setUsers([])
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Terjadi kesalahan saat membagikan postingan.'
      )
      setMessageError(true)
    } finally {
      setSharing(false)
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(getShareUrl())
      setCopied(true)
      setMessage('Tautan berhasil disalin.')
      setMessageError(false)

      window.setTimeout(() => setCopied(false), 2500)
    } catch {
      setMessage('Tidak dapat menyalin tautan.')
      setMessageError(true)
    }
  }

  async function shareExternally() {
    const url = getShareUrl()
    const description = postContent?.trim()
      ? postContent.trim().slice(0, 180)
      : 'Lihat postingan ini di Ellaria.'

    try {
      if (navigator.share) {
        await navigator.share({
          title: 'Postingan di Ellaria',
          text: description,
          url,
        })
      } else {
        await copyLink()
      }
    } catch (error) {
      if (error instanceof Error && error.name !== 'AbortError') {
        setMessage('Gagal membuka menu berbagi.')
        setMessageError(true)
      }
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => {
            setOpen(true)
            setMessage('')
            setMessageError(false)
          }}
          className="inline-flex items-center gap-2 text-sm text-[#64718a] transition hover:text-rose-300"
        >
          <Share2 size={18} />
          Bagikan
        </button>

        <button
          type="button"
          onClick={copyLink}
          className="inline-flex items-center gap-1.5 text-xs text-[#748198] transition hover:text-rose-300"
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? 'Tersalin' : 'Salin tautan'}
        </button>

        {message && !open && (
          <span
            role="status"
            className={`w-full text-xs ${
              messageError ? 'text-red-300' : 'text-rose-200'
            }`}
          >
            {message}
          </span>
        )}
      </div>

      {open && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setOpen(false)
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-post-title"
            className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#97A7D3]/30 bg-[#FFFFFF] shadow-2xl"
          >
            <header className="flex items-center justify-between border-b border-[#97A7D3]/30 px-4 py-4">
              <div>
                <h2
                  id="share-post-title"
                  className="text-base font-semibold text-[#34496f]"
                >
                  Bagikan postingan
                </h2>
                <p className="mt-1 text-xs text-[#748198]">
                  Pilih pengguna yang akan menerima postingan ini.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Tutup"
                className="rounded-lg p-2 text-[#64718a] transition hover:bg-white/10 hover:text-[#34496f]"
              >
                <X size={19} />
              </button>
            </header>

            <div className="space-y-3 overflow-y-auto p-4">
              <div className="relative">
                <Search
                  size={17}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8793A7]"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Cari nama atau username..."
                  className="w-full rounded-xl border border-[#97A7D3]/30 bg-white/5 py-3 pl-10 pr-3 text-sm text-[#34496f] outline-none placeholder:text-[#8793A7] focus:border-rose-400/60"
                />
              </div>

              {selected.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-[#53668e]">
                      Penerima dipilih
                    </p>
                    <span className="text-xs text-rose-300">
                      {selected.length}/20
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {selected.map((user) => (
                      <button
                        key={user.id}
                        type="button"
                        onClick={() => toggleUser(user)}
                        className="inline-flex items-center gap-2 rounded-full border border-rose-400/30 bg-rose-400/10 py-1 pl-1 pr-2 text-xs text-rose-100"
                      >
                        {user.avatar ? (
                          <img
                            src={user.avatar}
                            alt=""
                            className="h-6 w-6 rounded-full object-cover"
                          />
                        ) : (
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10">
                            {(user.displayName || user.username)
                              .charAt(0)
                              .toUpperCase()}
                          </span>
                        )}
                        {user.displayName || user.username}
                        <X size={13} />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="min-h-32">
                {searching ? (
                  <div className="flex items-center justify-center gap-2 py-8 text-sm text-[#64718a]">
                    <Loader2 size={17} className="animate-spin" />
                    Mencari pengguna...
                  </div>
                ) : query.trim().length < 2 ? (
                  <div className="flex flex-col items-center justify-center gap-2 py-8 text-center text-[#748198]">
                    <Users size={25} />
                    <p className="text-sm">
                      Ketik minimal 2 karakter untuk mencari pengguna.
                    </p>
                  </div>
                ) : users.length === 0 ? (
                  <p className="py-8 text-center text-sm text-[#748198]">
                    Pengguna tidak ditemukan.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {users.map((user) => (
                      <button
                        key={user.id}
                        type="button"
                        onClick={() => toggleUser(user)}
                        className="flex w-full items-center gap-3 rounded-xl p-3 text-left transition hover:bg-white/5"
                      >
                        {user.avatar ? (
                          <img
                            src={user.avatar}
                            alt=""
                            className="h-10 w-10 rounded-full object-cover"
                          />
                        ) : (
                          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-sm font-semibold text-[#53668e]">
                            {(user.displayName || user.username)
                              .charAt(0)
                              .toUpperCase()}
                          </span>
                        )}

                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-[#34496f]">
                            {user.displayName || user.username}
                          </span>
                          <span className="block truncate text-xs text-[#748198]">
                            @{user.username}
                          </span>
                        </span>

                        <span className="rounded-full border border-white/15 px-3 py-1 text-xs text-[#64718a]">
                          Pilih
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {message && (
                <p
                  role="status"
                  className={`rounded-lg px-3 py-2 text-xs ${
                    messageError
                      ? 'bg-red-400/10 text-red-300'
                      : 'bg-emerald-400/10 text-emerald-300'
                  }`}
                >
                  {message}
                </p>
              )}
            </div>

            <footer className="space-y-2 border-t border-[#97A7D3]/30 p-4">
              <button
                type="button"
                onClick={sendToUsers}
                disabled={sharing || selected.length === 0}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-500 px-4 py-3 text-sm font-semibold text-[#34496f] transition hover:bg-rose-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {sharing ? (
                  <Loader2 size={17} className="animate-spin" />
                ) : (
                  <Send size={17} />
                )}
                {sharing
                  ? 'Mengirim...'
                  : `Kirim${selected.length ? ` (${selected.length})` : ''}`}
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={shareExternally}
                  className="flex items-center justify-center gap-2 rounded-xl border border-[#97A7D3]/30 py-2.5 text-xs text-[#34496f]/65 transition hover:bg-white/5"
                >
                  <ExternalLink size={15} />
                  Menu perangkat
                </button>

                <button
                  type="button"
                  onClick={copyLink}
                  className="flex items-center justify-center gap-2 rounded-xl border border-[#97A7D3]/30 py-2.5 text-xs text-[#34496f]/65 transition hover:bg-white/5"
                >
                  {copied ? <Check size={15} /> : <Copy size={15} />}
                  {copied ? 'Tersalin' : 'Salin tautan'}
                </button>
              </div>
            </footer>
          </section>
        </div>
      )}
    </>
  )
}
    
