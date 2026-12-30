'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

export default function FounderSetupPage() {
  const router = useRouter()
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [secret, setSecret] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const response = await fetch('/api/admin/setup-founder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName, username, email, password, secret }),
      })
      const responseText = await response.text()
      let data: { message?: string; success?: boolean } = {}
      try {
        data = responseText ? JSON.parse(responseText) : {}
      } catch {
        setError(`Server memberi respons yang tidak valid (HTTP ${response.status}). Coba cek deployment Vercel.`)
        setLoading(false)
        return
      }

      if (!response.ok) {
        setError(data.message || `Pendaftaran gagal (HTTP ${response.status}).`)
        setLoading(false)
        return
      }

      router.push('/login?registered=true')
    } catch (requestError) {
      const detail = requestError instanceof Error ? requestError.message : 'Kesalahan jaringan tidak diketahui.'
      setError(`Permintaan ke server gagal: ${detail}`)
      setLoading(false)
    }
  }

  const fieldClass = 'w-full rounded-xl border border-white/10 bg-black/25 px-4 py-3 text-white outline-none transition placeholder:text-white/25 focus:border-[#F0B7C8]/70 focus:ring-2 focus:ring-[#F0B7C8]/15'
  const labelClass = 'mb-1.5 block text-sm font-medium text-white/80'

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-3 py-8 text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_15%,rgba(168,201,238,0.12),transparent_34%),radial-gradient(circle_at_85%_85%,rgba(132,171,211,0.08),transparent_36%)]" />
      <section className="glass-card relative z-10 w-full max-w-lg rounded-2xl border border-white/10 p-4 shadow-md shadow-rose-950/20 sm:p-5">
        <header className="mb-5 text-center">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.3em] text-[#F7DCE5]">Initial account setup</p>
          <h1 className="font-[Cambria,Georgia,serif] text-2xl font-bold text-white">ELLARIA</h1>
          <h2 className="mt-3 font-[Cambria,Georgia,serif] text-xl font-semibold">Pendaftaran Founder</h2>
          <p className="mt-2 text-sm leading-6 text-white/50">Buat akun pemilik utama Ellaria. Pendaftaran ini hanya dapat digunakan satu kali.</p>
        </header>

        {error && <div role="alert" className="mb-5 rounded-xl border border-red-400/20 bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="displayName" className={labelClass}>Nama utama</label>
            <input id="displayName" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className={fieldClass} placeholder="Contoh: Rαvyn" minLength={2} maxLength={30} required autoComplete="nickname" />
            <p className="mt-1.5 text-xs text-white/35">Boleh memakai simbol dan tidak harus unik.</p>
          </div>
          <div>
            <label htmlFor="username" className={labelClass}>Username</label>
            <div className="flex items-center rounded-xl border border-white/10 bg-black/25 px-4 focus-within:border-[#F0B7C8]/70 focus-within:ring-2 focus-within:ring-[#F0B7C8]/15">
              <span className="mr-1 text-white/40">@</span>
              <input id="username" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, ''))} className="min-w-0 flex-1 bg-transparent py-3 text-white outline-none placeholder:text-white/25" placeholder="ravyn_xy" minLength={3} maxLength={30} pattern="[A-Za-z0-9](?:[A-Za-z0-9._]*[A-Za-z0-9])" title="3–30 karakter: huruf, angka, titik, atau underscore." required autoComplete="username" />
            </div>
            <p className="mt-1.5 text-xs text-white/35">Username harus unik, 3–30 karakter.</p>
          </div>
          <div>
            <label htmlFor="email" className={labelClass}>Email</label>
            <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={fieldClass} placeholder="nama@email.com" required autoComplete="email" />
          </div>
          <div>
            <label htmlFor="password" className={labelClass}>Password</label>
            <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} className={fieldClass} placeholder="Minimal 8 karakter" minLength={8} required autoComplete="new-password" />
          </div>
          <div>
            <label htmlFor="secret" className={labelClass}>Founder setup secret</label>
            <input id="secret" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} className={fieldClass} placeholder="Masukkan secret dari Environment Variables" required autoComplete="off" />
            <p className="mt-1.5 text-xs text-white/35">Secret disimpan di Vercel Environment Variables. Jangan bagikan kepada siapa pun.</p>
          </div>
          <button type="submit" disabled={loading} className="w-full rounded-xl bg-gradient-to-r from-[#D9A9BA] to-[#F0B7C8] px-4 py-3 font-semibold text-white shadow-lg shadow-purple-950/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50">
            {loading ? 'Membuat akun Founder...' : 'Buat akun Founder'}
          </button>
        </form>
        <p className="mt-6 text-center text-sm text-white/45">Sudah punya akun? <Link href="/login" className="font-medium text-[#F7DCE5] hover:text-white">Masuk</Link></p>
      </section>
    </main>
  )
}
