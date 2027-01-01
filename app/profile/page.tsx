import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { redirect } from 'next/navigation'
import FollowStats from '@/components/profile/FollowStats'

export default async function ProfilePage() {
  const session = await getServerSession(authOptions)

  if (!session?.user?.id) {
    redirect('/login')
  }

  const user = await prisma.user.findUnique({
    where: {
      id: session.user.id,
    },
    select: {
      id: true,
      displayName: true,
      username: true,
      email: true,
      avatar: true,
      coverImage: true,
      bio: true,
      role: true,
      userRoles: { select: { role: true } },
      coins: true,
      exp: true,
      level: true,
      followersCount: true,
      followingCount: true,
      createdAt: true,
      titles: { where: { isActive: true }, select: { title: { select: { id: true, name: true, color: true } } }, take: 1 },
      frames: { where: { isActive: true }, select: { frame: { select: { id: true, image: true, name: true } } }, take: 1 },
      profileBanners: { where: { isActive: true }, select: { banner: { select: { id: true, image: true, name: true } } }, take: 1 },
      bannerEffects: { where: { isActive: true }, select: { effect: { select: { id: true, name: true, style: true } } }, take: 1 },
    },
  })

  if (!user) {
    redirect('/login')
  }

  const displayName = user.displayName?.trim() || user.username
  const initial = displayName.charAt(0).toUpperCase()
  const activeProfileBanner = user.profileBanners[0]?.banner
  const profileCoverImage = activeProfileBanner?.image || user.coverImage
  const activeBannerEffect = user.bannerEffects[0]?.effect
  const profileRoles = Array.from(new Set([user.role, ...user.userRoles.map((item) => item.role)]))
  const visibleRoles = profileRoles.filter((role) => role !== 'USER')

  return (
    <main className="min-h-screen bg-[#DFE6E9] px-3 pb-28 pt-4 text-[#263653] sm:px-5 sm:pt-6">
      <div className="mx-auto max-w-4xl">
        <div className="overflow-hidden rounded-2xl border border-[#97A7D3]/45 bg-white/75 shadow-xl shadow-black/20 backdrop-blur-sm">
          <div className={`profile-banner relative h-24 overflow-hidden sm:h-28 bg-gradient-to-r from-[#97A7D3]/70 via-[#97A7D3]/25 to-[#172536] ${activeBannerEffect ? `profile-banner--${activeBannerEffect.style}` : ""}`} style={profileCoverImage ? { backgroundImage: `linear-gradient(90deg, rgba(223,230,233,.24), rgba(223,230,233,.08)), url("${profileCoverImage}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined} />

          <div className="px-4 pb-5 sm:px-5 sm:pb-6">
            <div className="relative -mt-9 mb-3 flex items-end justify-between sm:-mt-10">
              <div className="relative h-[76px] w-[76px] shrink-0 sm:h-20 sm:w-20">
                {user.avatar ? (
                  <img
                    src={user.avatar}
                    alt={displayName}
                    className="h-full w-full rounded-full border-0 object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center rounded-full border-0 bg-[#97A7D3]/25 text-3xl font-bold text-[#536A9F]">
                    {initial}
                  </div>
                )}
                {user.frames[0]?.frame.image && (
                  <img
                    src={user.frames[0].frame.image}
                    alt={user.frames[0].frame.name}
                    className="pointer-events-none absolute left-1/2 top-1/2 z-10 h-[88px] w-[88px] max-w-none -translate-x-1/2 -translate-y-1/2 object-contain sm:h-[94px] sm:w-[94px]"
                  />
                )}
              </div>

              <a
                href="/settings/profile"
                className="rounded-xl border border-[#97A7D3]/35 bg-white/65 px-4 py-2 text-sm transition hover:border-[#7185B8] hover:bg-[#97A7D3]/15"
              >
                Edit Profile
              </a>
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2"><h1 className="break-words text-xl font-bold font-[Cambria]">{displayName}</h1>{user.titles.map(({ title }) => <span key={title.id} style={{ color: title.color || "#e5cddd", borderColor: title.color ? `${title.color}55` : undefined }} className="rounded-lg border bg-[#97A7D3]/15 px-2.5 py-1 text-[10px] font-semibold">{title.name}</span>)}</div>
              <p className="mt-1 text-sm text-[#7180a0]">@{user.username}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {visibleRoles.length ? visibleRoles.map((role) => (
                  <span key={role} className="rounded-lg border border-[#97A7D3]/40 bg-[#97A7D3]/15 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#536A9F]">
                    {role}
                  </span>
                )) : (
                  <span className="text-xs uppercase tracking-wider text-[#7180a0]">Reader</span>
                )}
              </div>
            </div>

            <p className="mt-4 max-w-2xl border-l-2 border-[#97A7D3]/35 pl-3 text-sm leading-6 text-[#52638E]">
              {user.bio || 'Belum ada bio.'}
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <StatCard label="Coin" value={user.coins.toLocaleString('id-ID')} />
              <StatCard label="Level" value={user.level.toLocaleString('id-ID')} />
              <div className="col-span-2">
                <FollowStats
                  userId={user.id}
                  followersCount={user.followersCount}
                  followingCount={user.followingCount}
                />
              </div>
            </div>

            <div className="mt-3 rounded-xl border border-[#97A7D3]/35 bg-white/65 p-3 backdrop-blur-sm">
              <div className="flex items-center justify-between">
                <span className="text-sm text-[#7180a0]">EXP</span>
                <span className="text-sm font-semibold">{user.exp.toLocaleString('id-ID')} EXP</span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#7185B8]"
                  style={{ width: `${Math.min((user.exp % 1000) / 10, 100)}%` }}
                />
              </div>
            </div>

            <div className="mt-5">
              <a
                href={`/profile/${encodeURIComponent(user.username)}`}
                className="inline-flex items-center rounded-xl border border-[#97A7D3]/40 bg-[#97A7D3]/15 px-4 py-2.5 text-sm font-semibold text-[#34496f] transition hover:bg-[#7185B8]/15"
              >
                Lihat profil & postingan
              </a>
            </div>

            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <a
                href="/bookmark"
                className="group rounded-xl border border-[#97A7D3]/35 bg-[#DFE6E9]/35 p-3.5 transition hover:border-[#97A7D3]/30 hover:bg-[#7185B8]/[0.07]"
              >
                <h2 className="font-[Cambria] text-base font-semibold text-[#34496f] transition group-hover:text-white">Bookmark</h2>
                <p className="mt-1 text-sm text-[#7180a0]">Lihat komik yang kamu simpan.</p>
              </a>

              <a
                href="/history"
                className="rounded-xl border border-[#97A7D3]/35 bg-white/65 p-3.5 transition hover:border-[#97A7D3]/30 hover:bg-[#97A7D3]/15"
              >
                <h2 className="font-[Cambria] text-base font-semibold text-[#34496f] transition group-hover:text-white">Riwayat Membaca</h2>
                <p className="mt-1 text-sm text-[#7180a0]">Lanjutkan komik yang terakhir kamu baca.</p>
              </a>
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[#97A7D3]/35 bg-[#DFE6E9]/45 px-3 py-3 backdrop-blur-sm">
      <p className="text-xs text-[#7180a0]">{label}</p>
      <p className="mt-1 text-lg font-bold">{value}</p>
    </div>
  )
}
