'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

export default function RegisterPage() {
  const router = useRouter()
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: displayName.trim(),
          username: username.trim().toLowerCase(),
          email: email.trim().toLowerCase(),
          password,
        }),
      })

      const contentType = res.headers.get('content-type') || ''
      const data = contentType.includes('application/json')
        ? await res.json().catch(() => null)
        : null

      if (!res.ok) {
        if (res.status === 429) {
          setError(data?.message || 'Terlalu banyak percobaan. Tunggu 15 menit sebelum mencoba lagi.')
        } else if (res.status >= 500) {
          setError('Server pendaftaran sedang bermasalah. Coba lagi beberapa saat.')
        } else {
          setError(data?.message || 'Data pendaftaran belum valid. Periksa kembali isianmu.')
        }
        return
      }

      router.push('/login?registered=true')
    } catch {
      setError('Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="relative flex min-h-[calc(100dvh-64px)] items-center justify-center overflow-hidden px-3 py-10 text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_15%,rgba(168,201,238,0.13),transparent_32%),radial-gradient(circle_at_85%_80%,rgba(84,129,174,0.12),transparent_35%)]" />

      <section className="glass-card relative z-10 w-full max-w-md rounded-2xl border border-white/10 p-4 shadow-md shadow-slate-950/15 sm:p-5">
        <div className="mb-5 text-center">
          <h1 className="text-2xl font-bold tracking-[0.16em] text-white">
            ELLARIA
          </h1>
          <p className="mt-2 text-sm text-white/50">
            Buat akun dan mulai menjelajahi Ellaria
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-red-400/20 bg-red-500/10 p-3 text-sm text-red-300"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="displayName" className="mb-1.5 block text-sm font-medium text-white/80">
              Nama utama
            </label>
            <input
              id="displayName"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Contoh: Rαvyn"
              autoComplete="nickname"
              className="w-full rounded-xl border border-white/10 bg-[#1d3044]/70 px-3 py-2.5 text-white outline-none transition placeholder:text-white/25 focus:border-sky-200/60 focus:ring-2 focus:ring-sky-200/15"
              required
              minLength={2}
              maxLength={30}
            />
            <p className="mt-1.5 text-xs text-white/35">
              Bisa memakai simbol dan boleh sama dengan nama pengguna lain.
            </p>
          </div>

          <div>
            <label htmlFor="username" className="mb-1.5 block text-sm font-medium text-white/80">
              Username
            </label>
            <div className="flex items-center rounded-xl border border-white/10 bg-[#1d3044]/70 px-4 focus-within:border-[#f0bfd3]/60 focus-within:ring-2 focus-within:ring-[#f0bfd3]/15">
              <span className="mr-1 text-white/40">@</span>
              <input
                id="username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, ''))}
                placeholder="ravyn_xy"
                autoComplete="username"
                className="min-w-0 flex-1 bg-transparent py-3 text-white outline-none placeholder:text-white/25"
                required
                minLength={3}
                maxLength={30}
                pattern="[A-Za-z0-9][A-Za-z0-9._]*[A-Za-z0-9]"
                title="Gunakan 3–30 karakter: huruf, angka, titik, atau underscore."
              />
            </div>
            <p className="mt-1.5 text-xs text-white/35">
              Harus unik. Gunakan huruf, angka, titik, atau underscore.
            </p>
          </div>

          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-white/80">
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@email.com"
              autoComplete="email"
              className="w-full rounded-xl border border-white/10 bg-[#1d3044]/70 px-3 py-2.5 text-white outline-none transition placeholder:text-white/25 focus:border-sky-200/60 focus:ring-2 focus:ring-sky-200/15"
              required
            />
          </div>

          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-white/80">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimal 8 karakter"
              autoComplete="new-password"
              className="w-full rounded-xl border border-white/10 bg-[#1d3044]/70 px-3 py-2.5 text-white outline-none transition placeholder:text-white/25 focus:border-sky-200/60 focus:ring-2 focus:ring-sky-200/15"
              required
              minLength={8}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-gradient-to-r from-[#9fc4e8] to-[#c4ddf6] px-4 py-3 font-semibold text-[#172536] shadow-lg shadow-slate-950/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? 'Membuat akun...' : 'Daftar'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-white/45">
          Sudah punya akun?{' '}
          <Link href="/login" className="font-medium text-sky-200 transition hover:text-white">
            Masuk
          </Link>
        </p>
      </section>
    </main>
  )
}
