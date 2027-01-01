
'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import {
  ArrowLeft,
  Save,
  User,
  Image as ImageIcon,
  FileText,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Upload,
  X,
} from 'lucide-react'

type ProfileData = {
  username: string
  avatar: string | null
  coverImage: string | null
  bio: string | null
  profileNameColor?: string | null
  profileNameFont?: string | null
  profileRoleIcon?: string | null
  profileVerifiedBadgeColor?: string | null
}

export default function EditProfilePage() {
  const router = useRouter()
  const { data: session, status, update } = useSession()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const coverInputRef = useRef<HTMLInputElement>(null)

  const [form, setForm] = useState({
    username: '',
    avatar: '',
    coverImage: '',
    bio: '',
    profileNameColor: '#263653',
    profileNameFont: 'default',
    profileRoleIcon: 'default',
    profileVerifiedBadgeColor: '#3B82F6',
  })

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [uploadingCover, setUploadingCover] = useState(false)
  const [storyArchiveEnabled, setStoryArchiveEnabled] = useState(true)
  const [savingArchive, setSavingArchive] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login')
      return
    }

    if (status !== 'authenticated') return

    const username = session.user?.username

    if (!username) {
      setError('Data akun tidak ditemukan.')
      setLoading(false)
      return
    }

    let active = true

    async function loadProfile() {
      try {
        const response = await fetch(
          `/api/profile/${encodeURIComponent(username!)}`,
          { cache: 'no-store' }
        )

        const result = await response.json()

        if (!response.ok || !result.success) {
          throw new Error(
            result.message || 'Gagal mengambil data profil.'
          )
        }

        if (!active) return

        const profile: ProfileData = result.data

        setForm({
          username: profile.username || '',
          avatar: profile.avatar || '',
          coverImage: profile.coverImage || '',
          bio: profile.bio || '',
          profileNameColor: profile.profileNameColor || '#263653',
          profileNameFont: profile.profileNameFont || 'default',
          profileRoleIcon: profile.profileRoleIcon || 'default',
          profileVerifiedBadgeColor: profile.profileVerifiedBadgeColor || '#3B82F6',
        })

        try {
          const archiveResponse = await fetch(
            '/api/users/story-archive',
            { cache: 'no-store' }
          )

          const archiveResult = await archiveResponse.json()

          if (
            active &&
            archiveResponse.ok &&
            archiveResult.success
          ) {
            setStoryArchiveEnabled(
              archiveResult.enabled === true
            )
          }
        } catch {
          // Gunakan nilai default jika pengaturan arsip gagal dimuat.
        }
      } catch (err) {
        if (!active) return

        setError(
          err instanceof Error
            ? err.message
            : 'Terjadi kesalahan.'
        )
      } finally {
        if (active) setLoading(false)
      }
    }

    loadProfile()

    return () => {
      active = false
    }
  }, [status, session, router])

  function updateField(
    field: keyof typeof form,
    value: string
  ) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }))

    setMessage('')
    setError('')
  }

  async function handleAvatarSelect(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0]

    if (!file) return

    event.target.value = ''

    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
    ]

    if (!allowedTypes.includes(file.type)) {
      setError('Gunakan gambar JPEG, PNG, WebP, atau GIF.')
      return
    }

    if (file.size > 3 * 1024 * 1024) {
      setError('Ukuran foto profil maksimal 3 MB.')
      return
    }

    setUploadingAvatar(true)
    setError('')
    setMessage('')

    try {
      const fileData = await new Promise<string>(
        (resolve, reject) => {
          const reader = new FileReader()

          reader.onload = () => {
            if (typeof reader.result === 'string') {
              resolve(reader.result)
            } else {
              reject(new Error('Gagal membaca gambar.'))
            }
          }

          reader.onerror = () => {
            reject(new Error('Gagal membaca gambar.'))
          }

          reader.readAsDataURL(file)
        }
      )

      const response = await fetch('/api/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          file: fileData,
          fileName: file.name,
          mimeType: file.type,
          folder: 'avatars',
        }),
      })

      const result = await response.json()

      if (!response.ok || !result.success || !result.data?.url) {
        throw new Error(
          result.message || 'Gagal mengunggah foto profil.'
        )
      }

      setForm((current) => ({
        ...current,
        avatar: result.data.url,
      }))

      setMessage('Foto profil berhasil diunggah.')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat mengunggah foto.'
      )
    } finally {
      setUploadingAvatar(false)
    }
  }

  function removeAvatar() {
    setForm((current) => ({ ...current, avatar: '' }))
    setMessage('')
    setError('')
  }

  async function handleCoverSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    event.target.value = ''
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) { setError('Gunakan gambar JPEG, PNG, WebP, atau GIF untuk cover.'); return }
    if (file.size > 3 * 1024 * 1024) { setError('Ukuran cover maksimal 3 MB.'); return }
    setUploadingCover(true); setError(''); setMessage('')
    try {
      const fileData = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Gagal membaca gambar.'))
        reader.onerror = () => reject(new Error('Gagal membaca gambar.'))
        reader.readAsDataURL(file)
      })
      const response = await fetch('/api/upload', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file: fileData, fileName: file.name, mimeType: file.type, folder: 'covers' }) })
      const result = await response.json()
      if (!response.ok || !result.success || !result.data?.url) throw new Error(result.message || 'Gagal mengunggah cover.')
      setForm(current => ({ ...current, coverImage: result.data.url }))
      setMessage('Cover profil berhasil diunggah. Simpan profil untuk menerapkannya.')
    } catch (err) { setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat mengunggah cover.') }
    finally { setUploadingCover(false) }
  }

  function removeCover() { setForm(current => ({ ...current, coverImage: '' })); setMessage(''); setError('') }

  async function handleArchiveToggle() {
    const nextValue = !storyArchiveEnabled

    setSavingArchive(true)
    setError('')
    setMessage('')

    try {
      const response = await fetch('/api/users/update', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          storyArchiveEnabled: nextValue,
        }),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Gagal memperbarui pengaturan arsip.'
        )
      }

      setStoryArchiveEnabled(nextValue)

      setMessage(
        nextValue
          ? 'Arsip Story berhasil diaktifkan.'
          : 'Arsip Story berhasil dinonaktifkan.'
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan.'
      )
    } finally {
      setSavingArchive(false)
    }
  }

  async function handleSubmit(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    setSaving(true)
    setMessage('')
    setError('')

    try {
      const response = await fetch('/api/users/update', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: form.username.trim(),
          avatar: form.avatar.trim() || null,
          coverImage: form.coverImage.trim() || null,
          bio: form.bio.trim() || null,
          profileNameColor: form.profileNameColor,
          profileNameFont: form.profileNameFont,
          profileRoleIcon: form.profileRoleIcon,
          profileVerifiedBadgeColor: form.profileVerifiedBadgeColor,
        }),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Gagal memperbarui profil.'
        )
      }

      await update()

      setMessage('Profil berhasil diperbarui.')
      router.refresh()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat menyimpan.'
      )
    } finally {
      setSaving(false)
    }
  }

  if (status === 'loading' || loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#DFE6E9] text-[#263653]">
        <div className="flex items-center gap-3 text-sm text-[#263653]/55">
          <Loader2 className="h-5 w-5 animate-spin text-[#97A7D3]" />
          Memuat profil...
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#DFE6E9] px-3 pb-24 pt-4 text-[#263653]">
      <div className="mx-auto max-w-2xl">
        <Link
          href="/profile"
          className="liquid-glass mb-4 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm text-[#263653]/75 transition hover:border-[#97A7D3]/40 hover:text-[#34496f]"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Profil
        </Link>

        <div className="liquid-glass overflow-hidden rounded-xl">
          <div className="border-b border-[#97A7D3]/35 p-4 sm:p-5">
            <div className="flex items-center gap-3">
              <div className="liquid-glass flex h-11 w-11 items-center justify-center rounded-xl text-[#34496f]">
                <User className="h-5 w-5" />
              </div>

              <div>
                <h1 className="font-[Cambria,Georgia,serif] text-xl font-bold">
                  Edit Profil
                </h1>
                <p className="mt-1 text-xs text-[#263653]/50">
                  Perbarui informasi akun Ellaria kamu.
                </p>
              </div>
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="space-y-6 p-4 sm:p-5"
          >
            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-300/20 bg-red-400/10 p-3 text-sm text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                {error}
              </div>
            )}

            {message && (
              <div className="flex items-start gap-2 rounded-xl border border-[#97A7D3]/20 bg-[#97A7D3]/10 p-3 text-sm text-[#34496f]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                {message}
              </div>
            )}

            <div>
              <label className="mb-2 flex items-center gap-2 text-sm font-medium text-[#263653]/85">
                <User className="h-4 w-4 text-[#34496f]" />
                Username
              </label>

              <input
                type="text"
                required
                minLength={3}
                maxLength={30}
                value={form.username}
                onChange={(event) =>
                  updateField('username', event.target.value)
                }
                placeholder="Masukkan username"
                className="w-full rounded-xl border border-[#97A7D3]/15 bg-white/75 px-4 py-3 text-sm text-[#263653] outline-none transition placeholder:text-[#263653]/30 focus:border-[#97A7D3]/50 focus:ring-2 focus:ring-[#97A7D3]/10"
              />

              <p className="mt-2 text-xs text-[#263653]/40">
                Username minimal 3 dan maksimal 30 karakter.
              </p>
            </div>

            <div>
              <label className="mb-3 flex items-center gap-2 text-sm font-medium text-[#263653]/85">
                <ImageIcon className="h-4 w-4 text-[#34496f]" />
                Foto Profil
              </label>

              <div className="liquid-glass flex flex-col items-center gap-4 rounded-xl p-5 sm:flex-row">
                <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#97A7D3]/25 bg-white/75 p-1">
                  {form.avatar ? (
                    <img
                      src={form.avatar}
                      alt="Pratinjau foto profil"
                      className="h-full w-full rounded-full border-2 border-[#97A7D3] object-cover"
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center rounded-full border-2 border-[#97A7D3]">
                      <User className="h-10 w-10 text-[#263653]/30" />
                    </span>
                  )}
                </div>

                <div className="flex w-full flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingAvatar || saving}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#97A7D3]/25 bg-[#97A7D3]/10 px-4 py-3 text-sm font-semibold text-[#34496f] transition hover:bg-[#97A7D3]/20 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {uploadingAvatar ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Mengunggah foto...
                      </>
                    ) : (
                      <>
                        <Upload className="h-4 w-4" />
                        Pilih dari Gallery
                      </>
                    )}
                  </button>

                  {form.avatar && (
                    <button
                      type="button"
                      onClick={removeAvatar}
                      disabled={uploadingAvatar || saving}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-300/20 px-4 py-2 text-xs text-red-200 transition hover:bg-red-400/10 disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      Hapus foto
                    </button>
                  )}

                  <p className="text-center text-xs text-[#263653]/40 sm:text-left">
                    JPEG, PNG, WebP, atau GIF. Maksimal 3 MB.
                  </p>
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleAvatarSelect}
                className="hidden"
              />
            </div>

            <div>
              <label className="mb-3 flex items-center gap-2 text-sm font-medium text-[#263653]/85"><ImageIcon className="h-4 w-4 text-[#34496f]" />Cover Profil</label>
              <div className="liquid-glass space-y-3 rounded-xl p-4">
                <div className="h-28 overflow-hidden rounded-xl border border-[#97A7D3]/35 bg-gradient-to-r from-[#97A7D3]/25 via-[#97A7D3]/10 to-[#DFE6E9]">{form.coverImage && <img src={form.coverImage} alt="Pratinjau cover profil" className="h-full w-full object-cover" />}</div>
                <button type="button" onClick={() => coverInputRef.current?.click()} disabled={uploadingCover || saving} className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#97A7D3]/25 bg-[#97A7D3]/10 px-4 py-3 text-sm font-semibold text-[#34496f] transition hover:bg-[#97A7D3]/20 disabled:opacity-50">{uploadingCover ? <><Loader2 className="h-4 w-4 animate-spin" />Mengunggah cover...</> : <><Upload className="h-4 w-4" />Pilih Cover dari Gallery</>}</button>
                {form.coverImage && <button type="button" onClick={removeCover} disabled={uploadingCover || saving} className="w-full rounded-xl border border-red-300/20 px-4 py-2 text-xs text-red-200 hover:bg-red-400/10 disabled:opacity-50">Hapus cover</button>}
                <p className="text-xs text-[#263653]/40">JPEG, PNG, WebP, atau GIF. Maksimal 3 MB. Cover Gallery ini tetap tersimpan sebagai cover pribadi, terpisah dari Profile Banner yang dipakai melalui Inventory.</p>
                <Link href="/inventory" className="inline-flex items-center gap-2 text-xs font-semibold text-[#34496f] transition hover:text-[#263653]">Kelola Profile Banner di Inventory</Link>
                <input ref={coverInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={handleCoverSelect} className="hidden" />
              </div>
            </div>

            <div>
              <label className="mb-2 flex items-center gap-2 text-sm font-medium text-[#263653]/85">
                <FileText className="h-4 w-4 text-[#34496f]" />
                Bio
              </label>

              <textarea
                rows={5}
                maxLength={500}
                value={form.bio}
                onChange={(event) =>
                  updateField('bio', event.target.value)
                }
                placeholder="Ceritakan sedikit tentang dirimu..."
                className="w-full resize-y rounded-xl border border-[#97A7D3]/15 bg-white/75 px-4 py-3 text-sm leading-6 text-[#263653] outline-none transition placeholder:text-[#263653]/30 focus:border-[#97A7D3]/50 focus:ring-2 focus:ring-[#97A7D3]/10"
              />

              <p className="mt-2 text-right text-xs text-[#263653]/40">
                {form.bio.length}/500
              </p>
            </div>


            <section className="liquid-glass space-y-4 rounded-xl p-4">
              <div><h3 className="text-sm font-semibold text-[#263653]">Profile Appearance Studio</h3><p className="mt-1 text-xs leading-5 text-[#263653]/55">Atur identitas visual profil. Status role dan Verified tetap ditentukan Ellaria.</p></div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-medium text-[#263653]/75">Warna username<input type="color" value={form.profileNameColor || '#263653'} onChange={e => updateField('profileNameColor', e.target.value)} className="mt-2 h-10 w-full cursor-pointer rounded-lg border border-[#97A7D3]/30 bg-white p-1"/></label>
                <label className="text-xs font-medium text-[#263653]/75">Warna Verified Badge<input type="color" value={form.profileVerifiedBadgeColor || '#3B82F6'} onChange={e => updateField('profileVerifiedBadgeColor', e.target.value)} className="mt-2 h-10 w-full cursor-pointer rounded-lg border border-[#97A7D3]/30 bg-white p-1"/></label>
                <label className="text-xs font-medium text-[#263653]/75">Font username<select value={form.profileNameFont || 'default'} onChange={e => updateField('profileNameFont', e.target.value)} className="mt-2 w-full rounded-lg border border-[#97A7D3]/30 bg-white px-3 py-2.5 text-sm text-[#263653]"><option value="default">Default</option><option value="serif">Serif</option><option value="rounded">Rounded</option><option value="mono">Monospace</option></select></label>
                <label className="text-xs font-medium text-[#263653]/75">Gaya logo role<select value={form.profileRoleIcon || 'default'} onChange={e => updateField('profileRoleIcon', e.target.value)} className="mt-2 w-full rounded-lg border border-[#97A7D3]/30 bg-white px-3 py-2.5 text-sm text-[#263653]"><option value="default">Standar Ellaria</option><option value="crown">Crown</option><option value="shield">Shield</option><option value="sparkles">Sparkles</option><option value="book">Book</option></select></label>
              </div>
              <div className="rounded-lg border border-[#97A7D3]/25 bg-white/65 p-3"><p className="text-[10px] text-[#7180a0]">Pratinjau username</p><p className="mt-1 text-xl font-bold" style={{ color: form.profileNameColor || '#263653', fontFamily: form.profileNameFont === 'serif' ? 'Georgia,serif' : form.profileNameFont === 'mono' ? 'monospace' : form.profileNameFont === 'rounded' ? 'ui-rounded,system-ui,sans-serif' : 'inherit' }}>Ellaria Profile</p></div>
            </section>
            <div className="liquid-glass rounded-xl p-4">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-[#263653]">
                    Arsip Story
                  </h3>

                  <p className="mt-1 text-xs leading-5 text-[#263653]/50">
                    Simpan Story milikmu secara otomatis setelah masa tayangnya berakhir 24 jam.
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={storyArchiveEnabled}
                  aria-label="Aktifkan arsip Story"
                  disabled={savingArchive || saving}
                  onClick={handleArchiveToggle}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${
                    storyArchiveEnabled
                      ? 'border-[#34496f]/50 bg-[#97A7D3]/70'
                      : 'border-[#97A7D3]/40 bg-[#DFE6E9]'
                  }`}
                >
                  <span
                    className={`pointer-events-none block h-5 w-5 rounded-full border border-white/40 bg-[#34496f] shadow-[0_1px_5px_rgba(0,0,0,0.3)] transition-transform duration-200 ${
                      storyArchiveEnabled
                        ? 'translate-x-[22px]'
                        : 'translate-x-[3px]'
                    }`}
                  />
                </button>
              </div>

              <p className="mt-3 text-xs text-[#263653]/55">
                Status: {savingArchive
                  ? 'Menyimpan...'
                  : storyArchiveEnabled
                    ? 'Aktif'
                    : 'Nonaktif'}
              </p>
            </div>

            <div className="border-t border-[#97A7D3]/35 pt-5">
              <button
                type="submit"
                disabled={saving || uploadingAvatar || savingArchive}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#34496f]/30 bg-gradient-to-r from-[#DFE6E9] to-[#97A7D3] px-5 py-3 font-semibold text-[#1b1720] shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Menyimpan...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    Simpan Perubahan
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </main>
  )
}
    
