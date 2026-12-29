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
    <main className="min-h-screen bg-[#211923] px-3 pb-28 pt-4 text-[#fff7fa] sm:px-5 sm:pt-6">
      <div className="mx-auto max-w-4xl">
        <div className="overflow-hidden rounded-2xl border border-rose-200/15 bg-[rgba(75,48,66,0.72)] shadow-xl shadow-black/20 backdrop-blur-sm">
          <div className={`profile-banner relative h-24 overflow-hidden sm:h-28 bg-gradient-to-r from-[#e7a9c6]/70 via-[#e7a9c6]/25 to-[#211923] ${activeBannerEffect ? `profile-banner--${activeBannerEffect.style}` : ""}`} style={profileCoverImage ? { backgroundImage: `linear-gradient(90deg, rgba(48,35,49,.24), rgba(48,35,49,.08)), url("${profileCoverImage}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined} />

          <div className="px-4 pb-5 sm:px-5 sm:pb-6">
            <div className="relative -mt-9 mb-3 flex items-end justify-between sm:-mt-10">
              <div className="relative h-[76px] w-[76px] shrink-0 sm:h-20 sm:w-20">
                {user.avatar ? (
                  <img
                    src={user.avatar}
                    alt={displayName}
                    className="h-full w-full rounded-full border-4 border-[#211923] object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center rounded-full border-4 border-[#211923] bg-[#493344] text-3xl font-bold text-[#e7a9c6]">
                    {initial}
                  </div>
                )}
                {user.frames[0]?.frame.image && (
                  <img
                    src={user.frames[0].frame.image}
                    alt={user.frames[0].frame.name}
                    className="pointer-events-none absolute -inset-2 z-10 h-[calc(100%+1rem)] w-[calc(100%+1rem)] max-w-none object-contain"
                  />
                )}
              </div>

              <a
                href="/settings/profile"
                className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm transition hover:border-[#e7a9c6]/40 hover:bg-[#e7a9c6]/10"
              >
                Edit Profile
              </a>
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2"><h1 className="break-words text-xl font-bold font-[Cambria]">{displayName}</h1>{user.titles.map(({ title }) => <span key={title.id} style={{ color: title.color || "#e5cddd", borderColor: title.color ? `${title.color}55` : undefined }} className="rounded-lg border bg-[#e7a9c6]/10 px-2.5 py-1 text-[10px] font-semibold">{title.name}</span>)}</div>
              <p className="mt-1 text-sm text-white/50">@{user.username}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {visibleRoles.length ? visibleRoles.map((role) => (
                  <span key={role} className="rounded-lg border border-[#e7a9c6]/20 bg-[#e7a9c6]/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#e7a9c6]">
                    {role}
                  </span>
                )) : (
                  <span className="text-xs uppercase tracking-wider text-white/40">Reader</span>
                )}
              </div>
            </div>

            <p className="mt-4 max-w-2xl border-l-2 border-[#e7a9c6]/35 pl-3 text-sm leading-6 text-white/70">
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

            <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.045] p-3 backdrop-blur-sm">
              <div className="flex items-center justify-between">
                <span className="text-sm text-white/50">EXP</span>
                <span className="text-sm font-semibold">{user.exp.toLocaleString('id-ID')} EXP</span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#e7a9c6]"
                  style={{ width: `${Math.min((user.exp % 1000) / 10, 100)}%` }}
                />
              </div>
            </div>

            <div className="mt-5">
              <a
                href={`/profile/${encodeURIComponent(user.username)}`}
                className="inline-flex items-center rounded-xl border border-[#e7a9c6]/25 bg-[#e7a9c6]/10 px-4 py-2.5 text-sm font-semibold text-[#f6d9e7] transition hover:bg-[#e7a9c6]/15"
              >
                Lihat profil & postingan
              </a>
            </div>

            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <a
                href="/bookmark"
                className="group rounded-xl border border-white/10 bg-[#211923]/35 p-3.5 transition hover:border-[#e7a9c6]/30 hover:bg-[#e7a9c6]/[0.07]"
              >
                <h2 className="font-[Cambria] text-base font-semibold text-[#f6d9e7] transition group-hover:text-white">Bookmark</h2>
                <p className="mt-1 text-sm text-white/50">Lihat komik yang kamu simpan.</p>
              </a>

              <a
                href="/history"
                className="rounded-xl border border-white/10 bg-white/[0.045] p-3.5 transition hover:border-[#e7a9c6]/30 hover:bg-[#e7a9c6]/10"
              >
                <h2 className="font-[Cambria] text-base font-semibold text-[#f6d9e7] transition group-hover:text-white">Riwayat Membaca</h2>
                <p className="mt-1 text-sm text-white/50">Lanjutkan komik yang terakhir kamu baca.</p>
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
    <div className="rounded-xl border border-white/10 bg-[#211923]/45 px-3 py-3 backdrop-blur-sm">
      <p className="text-xs text-white/40">{label}</p>
      <p className="mt-1 text-lg font-bold">{value}</p>
    </div>
  )
}
