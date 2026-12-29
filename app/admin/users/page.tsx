'use client'

import { useEffect, useState } from 'react'

type Role = 'USER' | 'CREATOR' | 'TRANSLATOR' | 'MODERATOR' | 'ADMIN' | 'FOUNDER'

type User = {
  id: string
  username: string
  email: string
  avatar: string | null
  role: Role
  roles?: Role[]
  coins: number
  exp: number
  level: number
  isBanned: boolean
  followersCount: number
  followingCount: number
  createdAt: string
}

const roleOptions: Role[] = [
  'USER',
  'CREATOR',
  'TRANSLATOR',
  'MODERATOR',
  'ADMIN',
  'FOUNDER',
]

export default function AdminUsersPage() {
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [selectedRoles, setSelectedRoles] = useState<Record<string, Role>>({})
  const [busyUser, setBusyUser] = useState('')
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [totalUsers, setTotalUsers] = useState(0)

  async function loadUsers(targetPage = page) {
    try {
      setLoading(true)
      setError('')
      const params = new URLSearchParams({ page: String(targetPage), limit: '20' })
      if (search.trim()) params.set('search', search.trim())

      const response = await fetch(`/api/admin/users?${params.toString()}`, { cache: 'no-store' })
      const data = await response.json()

      if (!response.ok) throw new Error(data.message || 'Gagal mengambil user')
      setUsers(data.users || data.data || [])
      setPage(data.pagination?.page || targetPage)
      setTotalPages(Math.max(1, data.pagination?.totalPages || 1))
      setTotalUsers(data.pagination?.total || 0)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadUsers()
  }, [])

  async function updateUser(
    userId: string,
    payload: Record<string, unknown>,
    successMessage: string
  ) {
    try {
      setBusyUser(userId)
      const response = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, ...payload }),
      })
      const data = await response.json()

      if (!response.ok) {
        window.alert(data.message || 'Gagal memperbarui user')
        return
      }

      window.alert(successMessage)
      await loadUsers()
    } catch {
      window.alert('Tidak dapat menghubungi server')
    } finally {
      setBusyUser('')
    }
  }

  function getRoles(user: User): Role[] {
    return user.roles?.length ? user.roles : [user.role]
  }

  return (
    <main className="min-h-screen bg-[#211923] px-3 py-4 text-white sm:px-5">
      <div className="mx-auto max-w-7xl">
        <div className="mb-4">
          <p className="text-sm font-semibold uppercase tracking-[0.25em] text-[#e7a9c6]">
            Ellaria Control
          </p>
          <h1 className="mt-2 font-[Cambria,Georgia,serif] text-xl font-bold sm:text-2xl">Manajemen User</h1>
          <p className="mt-1 text-sm text-white/50">
            Kelola status akun, coin, dan beberapa role dalam satu akun.
          </p>
        </div>

        <div className="mb-4 flex flex-col gap-2 rounded-xl border border-[#e7a9c6]/15 bg-white/[0.04] p-3 sm:flex-row">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') loadUsers()
            }}
            placeholder="Cari username atau email..."
            className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-4 py-3 outline-none transition focus:border-[#e7a9c6]"
          />
          <button
            onClick={() => { setPage(1); void loadUsers(1) }}
            disabled={loading}
            className="rounded-xl bg-[#e7a9c6] px-6 py-3 font-semibold transition hover:bg-[#f3dce8] disabled:opacity-50"
          >
            Cari User
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-red-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="rounded-xl border border-white/10 bg-white/[0.03] py-8 text-center text-white/60">
            Memuat user...
          </div>
        ) : users.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-7 text-center text-white/50">
            Tidak ada user ditemukan.
          </div>
        ) : (
          <div className="space-y-4">
            {users.map((user) => {
              const roles = getRoles(user)
              const selectedRole = selectedRoles[user.id] || 'CREATOR'
              const isBusy = busyUser === user.id

              return (
                <section
                  key={user.id}
                  className="rounded-xl border border-[#e7a9c6]/15 bg-gradient-to-br from-[#e7a9c6]/[0.07] to-white/[0.02] p-3 shadow-sm shadow-black/10"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="break-all text-lg font-bold">{user.username}</h2>
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${user.isBanned ? 'bg-red-500/15 text-red-300' : 'bg-emerald-500/15 text-emerald-300'}`}>
                          {user.isBanned ? 'Banned' : 'Active'}
                        </span>
                      </div>
                      <p className="mt-1 break-all text-sm text-white/45">{user.email}</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {roles.map((role) => (
                          <span
                            key={role}
                            className="rounded-lg border border-[#e7a9c6]/20 bg-[#e7a9c6]/10 px-2.5 py-1 text-xs font-semibold text-[#f3e4ee]"
                          >
                            {role}
                          </span>
                        ))}
                      </div>
                      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/45">
                        <span>{user.coins} coin</span>
                        <span>Level {user.level}</span>
                        <span>{user.followersCount} followers</span>
                        <span>{user.followingCount} following</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        disabled={isBusy || roles.includes('FOUNDER')}
                        onClick={() => updateUser(
                          user.id,
                          { action: user.isBanned ? 'UNBAN' : 'BAN' },
                          user.isBanned ? 'Akun berhasil diaktifkan.' : 'Akun berhasil diblokir.'
                        )}
                        className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm font-medium hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {user.isBanned ? 'Unban' : 'Ban'}
                      </button>
                      <button
                        disabled={isBusy}
                        onClick={() => updateUser(user.id, { action: 'COINS', amount: 10 }, '10 coin berhasil ditambahkan.')}
                        className="rounded-xl border border-rose-400/20 bg-rose-400/10 px-3 py-2 text-sm font-medium text-rose-200 hover:bg-rose-400/20 disabled:opacity-40"
                      >
                        +10 Coin
                      </button>
                    </div>
                  </div>

                  <div className="mt-5 border-t border-white/10 pt-4">
                    <p className="mb-2 text-sm font-semibold text-white/80">Kelola role</p>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <select
                        value={selectedRole}
                        onChange={(event) => setSelectedRoles((current) => ({
                          ...current,
                          [user.id]: event.target.value as Role,
                        }))}
                        className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#1b1720] px-3 py-3 text-sm outline-none focus:border-[#e7a9c6]"
                      >
                        {roleOptions.map((role) => (
                          <option key={role} value={role}>{role}</option>
                        ))}
                      </select>
                      <button
                        disabled={isBusy || roles.includes(selectedRole)}
                        onClick={() => updateUser(
                          user.id,
                          { role: selectedRole, roleAction: 'ADD' },
                          `Role ${selectedRole} berhasil ditambahkan.`
                        )}
                        className="rounded-xl bg-[#e7a9c6] px-4 py-3 text-sm font-semibold hover:bg-[#f3dce8] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Tambah Role
                      </button>
                      <button
                        disabled={isBusy || !roles.includes(selectedRole) || selectedRole === 'FOUNDER'}
                        onClick={() => {
                          if (window.confirm(`Cabut role ${selectedRole} dari ${user.username}?`)) {
                            updateUser(
                              user.id,
                              { role: selectedRole, roleAction: 'REMOVE' },
                              `Role ${selectedRole} berhasil dicabut.`
                            )
                          }
                        }}
                        className="rounded-xl border border-red-400/20 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-200 hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Cabut Role
                      </button>
                    </div>
                    <p className="mt-2 text-xs text-white/35">
                      Pemberian atau pencabutan Admin, Moderator, dan Founder tetap dibatasi oleh sistem khusus Founder.
                    </p>
                  </div>
                </section>
              )
            })}
          </div>
        )}

        {!loading && totalUsers > 0 && (
          <div className="mt-6 flex flex-col items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:flex-row">
            <p className="text-xs text-white/45">
              Menampilkan {users.length} dari {totalUsers} pengguna · Halaman {page} dari {totalPages}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void loadUsers(page - 1)}
                disabled={loading || page <= 1}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-white/75 hover:bg-white/5 disabled:opacity-35"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                onClick={() => void loadUsers(page + 1)}
                disabled={loading || page >= totalPages}
                className="rounded-xl border border-[#e7a9c6]/20 bg-[#e7a9c6]/10 px-4 py-2 text-xs font-semibold text-[#f3e4ee] hover:bg-[#e7a9c6]/15 disabled:opacity-35"
              >
                Berikutnya
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
