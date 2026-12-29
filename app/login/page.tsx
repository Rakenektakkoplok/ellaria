'use client'

import { useState } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const result = await signIn('credentials', {
        email,
        password,
        redirect: false,
      })

      if (result?.error) {
        setError('Email atau password salah')
        setLoading(false)
        return
      }

      router.push('/')
      router.refresh()
    } catch {
      setError('Terjadi kesalahan. Silakan coba lagi.')
      setLoading(false)
    }
  }

  return (
    <main className="relative flex min-h-[calc(100dvh-64px)] items-center justify-center overflow-hidden px-3 py-10 text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_15%,rgba(168,201,238,0.13),transparent_34%),radial-gradient(circle_at_85%_80%,rgba(84,129,174,0.12),transparent_36%)]" />

      <section className="liquid-glass relative z-10 w-full max-w-md rounded-2xl border border-rose-100/10 bg-[#241d27]/85 p-4 shadow-md shadow-slate-950/20 sm:p-5">
        <div className="mb-5 text-center">
          <h1 className="text-2xl font-bold tracking-[0.16em] text-white">
            ELLARIA
          </h1>
          <p className="mt-2 text-sm text-white/55">
            Masuk ke akun Ellaria
          </p>
        </div>

        {error && (
          <div role="alert" className="mb-5 rounded-xl border border-red-400/20 bg-red-500/10 p-3 text-sm text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-white/80">
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              placeholder="nama@email.com"
              className="w-full rounded-xl border border-white/10 bg-[#1b141d]/70 px-3 py-2.5 text-white outline-none transition placeholder:text-white/25 focus:border-rose-200/60 focus:ring-2 focus:ring-rose-200/15"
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
              autoComplete="current-password"
              placeholder="Masukkan password"
              className="w-full rounded-xl border border-white/10 bg-[#1b141d]/70 px-3 py-2.5 text-white outline-none transition placeholder:text-white/25 focus:border-rose-200/60 focus:ring-2 focus:ring-rose-200/15"
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-gradient-to-r from-[#d98eae] to-[#f0bfd3] px-4 py-3 font-semibold text-[#241d27] shadow-lg shadow-slate-950/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? 'Memuat...' : 'Masuk'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-white/50">
          Belum punya akun?{' '}
          <Link href="/register" className="font-medium text-rose-100 transition hover:text-white">
            Daftar sekarang
          </Link>
        </p>
      </section>
    </main>
  )
}
