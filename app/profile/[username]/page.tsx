
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { Prisma } from '@prisma/client'
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  Eye,
  FileText,
  Star,
  Users,
  User,
  Languages,
  Crown,
  ShieldCheck,
  Settings,
  Coins,
  Shield,
  Palette,
  BadgeCheck,
  Sparkles,
} from 'lucide-react'

import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import ProfileStories from '@/components/profile/ProfileStories'
import StartChatButton from '@/components/profile/StartChatButton'
import FollowButton from '@/components/profile/FollowButton'
import ReportUserButton from '@/components/profile/ReportUserButton'
import BlockUserButton from '@/components/profile/BlockUserButton'
import FollowStats from '@/components/profile/FollowStats'
import ShareProfileButton from '@/components/profile/ShareProfileButton'
import ProfileViewTracker from '@/components/profile/ProfileViewTracker'
import ProfileHighlights from '@/components/profile/ProfileHighlights'
import ProfileVisitorsPanel from '@/components/profile/ProfileVisitorsPanel'

type Props = {
  params: Promise<{ username: string }>
  searchParams: Promise<{ tab?: string; filter?: string }>
}

const ROLE_META: Record<string, { label: string; Icon: typeof User }> = {
  FOUNDER: { label: 'Founder', Icon: Crown },
  ADMIN: { label: 'Admin', Icon: ShieldCheck },
  MODERATOR: { label: 'Moderator', Icon: Shield },
  CREATOR: { label: 'Creator', Icon: Palette },
  TRANSLATOR: { label: 'Translator', Icon: Languages },
  USER: { label: 'Reader', Icon: BookOpen },
}

export default async function PublicProfilePage({ params, searchParams }: Props) {
  const [{ username }, query] = await Promise.all([params, searchParams])
  const decodedUsername = decodeURIComponent(username)
  const session = await getServerSession(authOptions)
  const viewerId = session?.user?.id ?? null

  const user = await prisma.user.findUnique({
    where: { username: decodedUsername },
    select: {
      id: true,
      displayName: true,
      username: true,
      avatar: true,
      coverImage: true,
      bio: true,
      profileNameColor: true,
      profileNameFont: true,
      profileRoleIcon: true,
      profileVerifiedBadgeColor: true,
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
      exp: true,
      level: true,
      coins: true,
      followersCount: true,
      followingCount: true,
      createdAt: true,
      _count: { select: { postLikes: true } },
      badges: { select: { badge: { select: { name: true, category: true } } } },
      creatorProfile: {
        select: { id: true, displayName: true, bio: true },
      },
      translatorProfile: {
        select: { displayName: true, bio: true, languages: true },
      },
      titles: {
        where: { isActive: true },
        select: { title: { select: { id: true, name: true, color: true } } },
        take: 1,
      },
      frames: {
        where: { isActive: true },
        select: { frame: { select: { id: true, image: true, name: true } } },
        take: 1,
      },
      profileBanners: {
        where: { isActive: true },
        select: { banner: { select: { id: true, image: true, name: true } } },
        take: 1,
      },
      bannerEffects: {
        where: { isActive: true },
        select: { effect: { select: { id: true, name: true, style: true } } },
        take: 1,
      },
    },
  })

  if (!user) notFound()

  const isOwner = viewerId === user.id
  const likesReceived = await prisma.postLike.count({ where: { post: { userId: user.id } } })
  const roles = Array.from(new Set([
    user.role,
    ...user.userRoles.map(item => item.role),
  ]))
  const visibleRoles = roles.filter(role => role !== 'USER')
  const isFounder = roles.includes('FOUNDER')
  const isVerified = isFounder || user.badges.some(({ badge }) => badge.category.toLowerCase().includes('verified') || badge.name.toLowerCase().includes('verified'))

  const series = await prisma.series.findMany({
    where: {
      published: true,
      is18Plus: false,
      OR: [
        { ownerId: user.id },
        ...(user.creatorProfile ? [{ creatorId: user.creatorProfile.id }] : []),
      ],
    },
    select: {
      id: true,
      title: true,
      slug: true,
      cover: true,
      type: true,
      status: true,
      rating: true,
      views: true,
      readingCount: true,
      is18Plus: true,
      isPremium: true,
    },
    orderBy: { updatedAt: 'desc' },
    take: 12,
  })

  let canSeeStories = !user.isBanned
  let isFollowing = false
  let hasBlock = false

  if (viewerId && !isOwner) {
    const [follow, block] = await Promise.all([
      prisma.follow.findUnique({
        where: {
          followerId_followingId: {
            followerId: viewerId,
            followingId: user.id,
          },
        },
        select: { id: true },
      }),
      prisma.userBlock.findFirst({
        where: {
          OR: [
            { blockerId: viewerId, blockedId: user.id },
            { blockerId: user.id, blockedId: viewerId },
          ],
        },
        select: { id: true },
      }),
    ])

    isFollowing = Boolean(follow)
    hasBlock = Boolean(block)
    if (block) canSeeStories = false
  }

  // Prisma membutuhkan array mutable, bukan readonly tuple.
  const storyVisibility: Prisma.StoryWhereInput['visibility'] = isOwner
    ? undefined
    : isFollowing
      ? { in: ['PUBLIC', 'FOLLOWERS'] }
      : 'PUBLIC'

  const stories = canSeeStories
    ? await prisma.story.findMany({
        where: {
          userId: user.id,
          isArchived: false,
          expiresAt: { gt: new Date() },
          ...(storyVisibility ? { visibility: storyVisibility } : {}),
        },
        select: {
          id: true,
          mediaUrl: true,
          mediaType: true,
          caption: true,
          visibility: true,
          createdAt: true,
          user: {
            select: {
              username: true,
              displayName: true,
              avatar: true,
            },
          },
          _count: {
            select: { views: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      })
    : []

  const allowedTabs = ['posts', 'series', 'shared', 'liked', 'favorites'] as const
  const allowedFilters = ['all', 'photos', 'text', 'mixed'] as const
  const requestedFilter = query.filter?.toLowerCase() || 'all'
  const activeFilter = allowedFilters.includes(requestedFilter as typeof allowedFilters[number]) ? requestedFilter : 'all'
  const requestedTab = query.tab?.toLowerCase() || 'posts'
  const activeTab = allowedTabs.includes(requestedTab as typeof allowedTabs[number])
    ? requestedTab
    : 'posts'
  const canSeeFavorites = isOwner
  const canSeeProfilePosts = isOwner || !hasBlock
  const postWhere: Prisma.PostWhereInput = activeTab === 'liked'
    ? { likes: { some: { userId: user.id } }, visibility: { in: ['PUBLIC', ...(isOwner ? ['FOLLOWERS', 'PRIVATE'] as const : isFollowing ? ['FOLLOWERS'] as const : [])] } }
    : activeTab === 'favorites' && canSeeFavorites
      ? { bookmarks: { some: { userId: user.id } }, visibility: isOwner ? { in: ['PUBLIC', 'FOLLOWERS', 'PRIVATE'] } : 'PUBLIC' }
      : activeTab === 'shared'
        ? { userId: user.id, sharingGiveaway: { isNot: null }, visibility: { in: ['PUBLIC', ...(isOwner ? ['FOLLOWERS', 'PRIVATE'] as const : isFollowing ? ['FOLLOWERS'] as const : [])] } }
        : { userId: user.id, visibility: { in: ['PUBLIC', ...(isOwner ? ['FOLLOWERS', 'PRIVATE'] as const : isFollowing ? ['FOLLOWERS'] as const : [])] } }
  const profilePosts = !canSeeProfilePosts || activeTab === 'series' || (activeTab === 'favorites' && !canSeeFavorites)
    ? []
    : await prisma.post.findMany({
        where: {
          ...postWhere,
          ...(activeFilter === 'photos' ? { type: 'IMAGE' } : {}),
          ...(activeFilter === 'text' ? { type: 'TEXT' } : {}),
          ...(activeFilter === 'mixed' ? { type: 'MIXED' } : {}),
        },
        select: {
          id: true,
          content: true,
          mediaUrls: true,
          type: true,
          createdAt: true,
          _count: { select: { likes: true, comments: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      })

  const displayName =
    user.displayName?.trim() ||
    user.creatorProfile?.displayName ||
    user.translatorProfile?.displayName ||
    user.username

  const profileBio =
    user.creatorProfile?.bio ||
    user.translatorProfile?.bio ||
    user.bio

  const initial = user.username.charAt(0).toUpperCase()
  const joinedDate = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(user.createdAt)

  const expProgress = Math.min((user.exp % 1000) / 10, 100)
  const activeProfileBanner = user.profileBanners[0]?.banner
  const profileCoverImage = activeProfileBanner?.image || user.coverImage
  const activeBannerEffect = user.bannerEffects[0]?.effect

  return (
    <>
    {viewerId && !isOwner && <ProfileViewTracker username={user.username} />}
    <main className="min-h-screen bg-[#DFE6E9] px-3 pb-24 pt-[76px] text-[#263653] md:px-5 md:pt-[84px]">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/search"
          className="mb-5 inline-flex items-center gap-2 rounded-xl border border-[#97A7D3]/40 bg-white/70 px-3 py-2 text-sm text-[#263653]/65 transition hover:border-[#7185B8] hover:text-[#34496f]"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Pencarian
        </Link>

        <section className="overflow-hidden rounded-2xl border border-[#97A7D3]/45 bg-white/75 shadow-md shadow-black/10 backdrop-blur-md">
          <div className={`profile-banner relative h-40 overflow-hidden bg-gradient-to-r from-[#97A7D3]/25 via-[#97A7D3]/10 to-[#DFE6E9] md:h-52 ${activeBannerEffect ? `profile-banner--${activeBannerEffect.style}` : ""}`} style={profileCoverImage ? { backgroundImage: `linear-gradient(90deg, rgba(223,230,233,.24), rgba(223,230,233,.08)), url("${profileCoverImage}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}>
            {!profileCoverImage && <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(231,169,198,0.20),transparent_35%)]" />}
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent via-[#DFE6E9]/45 to-[#DFE6E9]/95 backdrop-blur-[2px] [mask-image:linear-gradient(to_bottom,transparent,black_35%)]" />
          </div>

          <div className="px-4 pb-5 md:px-6">
            <div className="-mt-11 md:-mt-14">
              <Link href="#profile-stories" aria-label="Lihat Story" className={`inline-block rounded-full ${stories.length ? "bg-gradient-to-tr from-[#F2A65A] via-[#E86B91] to-[#8B7BD6] p-[3px]" : ""}`}><div className="relative h-20 w-20 shrink-0 rounded-full bg-white p-[2px] md:h-24 md:w-24">
                {user.avatar ? (
                  <img
                    src={user.avatar}
                    alt={user.username}
                    className="h-full w-full rounded-full border-0 bg-[#DFE6E9] object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center rounded-full border-0 bg-[#DFE6E9] text-3xl font-bold text-[#97A7D3]">
                    {initial}
                  </div>
                )}
                {user.frames[0]?.frame.image && (
                  <img
                    src={user.frames[0].frame.image}
                    alt={user.frames[0].frame.name}
                    title={user.frames[0].frame.name}
                    className="pointer-events-none absolute left-1/2 top-1/2 z-10 h-[92px] w-[92px] max-w-none -translate-x-1/2 -translate-y-1/2 object-contain md:h-[108px] md:w-[108px]"
                  />
                )}
              </div></Link>
            </div>

            <div className="mt-3">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold md:text-2xl" style={{ color: user.profileNameColor || undefined, fontFamily: user.profileNameFont === 'serif' ? 'Georgia,serif' : user.profileNameFont === 'mono' ? 'monospace' : user.profileNameFont === 'rounded' ? 'ui-rounded,system-ui,sans-serif' : undefined }}>{displayName}</h1>
                {isVerified && <BadgeCheck className="h-5 w-5 fill-[#3B82F6]/10 text-[#3B82F6]" style={isFounder ? { color: '#D6A84F' } : { color: user.profileVerifiedBadgeColor || '#3B82F6' }} aria-label={isFounder ? 'Founder verified' : 'Verified'} /> }
                {visibleRoles.map(role => {
                  const meta = ROLE_META[role] ?? { label: role, Icon: User }
                  const RoleIcon = meta.Icon
                  return (
                    <span
                      key={role}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#97A7D3]/40 bg-[#97A7D3]/15 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#34496f]"
                    >
                      <RoleIcon size={11} />
                      {meta.label}
                    </span>
                  )
                })}
                {!visibleRoles.length && user.titles.map(({ title }) => (
                  <span
                    key={title.id}
                    style={{ color: title.color || '#34496f', borderColor: title.color ? `${title.color}55` : undefined }}
                    className="rounded-lg border bg-[#97A7D3]/15 px-2.5 py-1 text-[10px] font-semibold tracking-wide"
                  >
                    {title.name}
                  </span>
                ))}
              </div>

              <p className="mt-1 text-sm text-[#263653]/40">@{user.username}</p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <ShareProfileButton username={user.username} />
                {isOwner && <Link href="/settings" aria-label="Pengaturan akun" title="Pengaturan akun" className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#97A7D3]/35 bg-white/75 text-[#52638E] transition hover:border-[#7185B8] hover:bg-[#97A7D3]/15"><Settings className="h-4 w-4" /></Link>}
                {isOwner && (
                  <Link href="/settings/profile" className="inline-flex items-center rounded-xl border border-[#97A7D3]/35 bg-white/[0.05] px-3 py-2 text-xs font-semibold text-[#263653]/70 transition hover:border-[#7185B8] hover:text-[#34496f]">
                    Edit Profile
                  </Link>
                )}
              </div>

              {profileBio ? (
                <p className="mt-4 max-w-2xl text-sm leading-6 text-[#263653]/65">
                  {profileBio}
                </p>
              ) : (
                <p className="mt-4 text-sm text-[#263653]/30">Belum ada bio.</p>
              )}

              {!isOwner && viewerId && (
                <div className="mt-5 flex flex-wrap items-start gap-2">
                  {!user.isBanned && !hasBlock && (
                    <>
                      <FollowButton userId={user.id} initialFollowing={isFollowing} />
                      <StartChatButton userId={user.id} />
                    </>
                  )}
                  <ReportUserButton userId={user.id} />
                  <BlockUserButton userId={user.id} />
                </div>
              )}

              <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-[#263653]/40">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="h-3.5 w-3.5" />
                  Bergabung {joinedDate}
                </span>
                {user.translatorProfile?.languages?.length ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Languages className="h-3.5 w-3.5" />
                    {user.translatorProfile.languages.join(', ')}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2">
              <StatCard icon={<Coins className="h-3.5 w-3.5" />} label="Coin" value={isFounder ? 'Unlimited' : user.coins.toLocaleString('id-ID')} founder={isFounder} />
              <StatCard icon={<Crown className="h-3.5 w-3.5" />} label="Level" value={isFounder ? 'Unlimited' : user.level.toLocaleString('id-ID')} founder={isFounder} />
              <StatCard icon={<Sparkles className="h-3.5 w-3.5" />} label="EXP" value={isFounder ? 'Unlimited' : user.exp.toLocaleString('id-ID')} founder={isFounder} />
            </div>
            {!isFounder && <div className="mt-3 rounded-2xl border border-[#97A7D3]/35 bg-[#DFE6E9]/55 p-3">
              <div className="flex items-center justify-between gap-3"><span className="text-xs font-medium text-[#263653]/45">Level {user.level}</span><span className="text-xs font-semibold text-[#34496f]">{user.exp.toLocaleString('id-ID')} EXP</span></div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#97A7D3]/20"><div className="h-full rounded-full bg-[#7185B8] transition-all" style={{ width: `${expProgress}%` }} /></div>
            </div>}
            <div className="mt-3"><FollowStats userId={user.id} followersCount={user.followersCount} followingCount={user.followingCount} likesCount={likesReceived} username={user.username} /></div>
            {isOwner && <ProfileVisitorsPanel username={user.username} />}
          </div>
        </section>

        <ProfileHighlights username={user.username} isOwner={isOwner} />

        <section className="mt-6 overflow-hidden rounded-2xl border border-[#97A7D3]/45 bg-white/75 shadow-sm shadow-black/10">
          <nav aria-label="Konten profil" className="flex gap-1 overflow-x-auto border-b border-[#97A7D3]/35 px-2 [scrollbar-width:none]">
            {[
              ['posts', 'Postingan'],
              ['series', 'Series'],
              ['shared', 'Dibagikan'],
              ['liked', 'Disukai'],
              ...(canSeeFavorites ? [['favorites', 'Favorit']] : []),
            ].map(([tab, label]) => (
              <Link
                key={tab}
                href={`/profile/${encodeURIComponent(user.username)}?tab=${tab}`}
                scroll={false}
                aria-current={activeTab === tab ? 'page' : undefined}
                className={`shrink-0 border-b-2 px-3 py-3 text-xs font-semibold transition sm:px-4 sm:text-sm ${activeTab === tab ? 'border-[#97A7D3] text-[#263653]' : 'border-transparent text-[#263653]/45 hover:text-[#263653]/80'}`}
              >
                {label}
              </Link>
            ))}
          </nav>
          {activeTab === 'series' ? (
            <div className="flex items-center justify-between gap-3 p-4 text-sm text-[#263653]/55">
              <span>Menampilkan karya yang sudah dipublikasikan.</span>
              <a href="#profile-series-library" className="shrink-0 rounded-lg border border-[#97A7D3]/40 px-3 py-2 text-xs font-semibold text-[#34496f] hover:bg-[#97A7D3]/15">Lihat karya</a>
            </div>
          ) : (
            <>
              <div className="flex gap-2 overflow-x-auto border-b border-white/[0.06] px-3 py-2 [scrollbar-width:none]">
                {[
                  ['all', 'Semua'],
                  ['photos', 'Foto'],
                  ['text', 'Teks'],
                  ['mixed', 'Media campuran'],
                ].map(([filter, label]) => (
                  <Link
                    key={filter}
                    href={`/profile/${encodeURIComponent(user.username)}?tab=${activeTab}&filter=${filter}`}
                    scroll={false}
                    aria-current={activeFilter === filter ? 'page' : undefined}
                    className={`shrink-0 rounded-full border px-3 py-1.5 text-[10px] font-semibold transition ${activeFilter === filter ? 'border-[#97A7D3]/50 bg-[#97A7D3]/20 text-[#263653]' : 'border-[#97A7D3]/35 text-[#263653]/45 hover:text-[#263653]/80'}`}
                  >
                    {label}
                  </Link>
                ))}
              </div>
              {profilePosts.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <FileText className="mx-auto h-7 w-7 text-[#263653]/25" />
              <h3 className="mt-3 font-semibold text-[#263653]/75">
                {!canSeeProfilePosts ? 'Konten profil tidak tersedia' : activeTab === 'favorites' ? 'Belum ada postingan favorit' : activeTab === 'liked' ? 'Belum ada postingan yang disukai' : activeTab === 'shared' ? 'Belum ada postingan yang dibagikan' : 'Belum ada postingan'}
              </h3>
              <p className="mt-1 text-xs text-[#263653]/35">{!canSeeProfilePosts ? 'Interaksi blokir membatasi akses ke konten profil.' : 'Konten yang tersedia akan muncul di sini.'}</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 p-2 sm:grid-cols-3 sm:gap-3 sm:p-4">
              {profilePosts.map(post => (
                <Link key={post.id} href={`/discover/posts/${encodeURIComponent(post.id)}`} className="group block min-w-0 overflow-hidden rounded-xl border border-[#97A7D3]/40 bg-[#DFE6E9]/55 transition hover:border-[#7185B8] hover:bg-[#97A7D3]/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#97A7D3]">
                  {post.mediaUrls[0] ? (
                    <div className="aspect-[4/5] overflow-hidden bg-black/20">
                      <img src={post.mediaUrls[0]} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                    </div>
                  ) : (
                    <div className="flex aspect-[4/5] items-center justify-center bg-gradient-to-br from-[#97A7D3]/35 via-[#DFE6E9] to-white p-4">
                      <p className="line-clamp-6 break-words text-center font-[Cambria,Georgia,serif] text-sm leading-6 text-[#34496f]/85">{post.content || "Postingan media"}</p>
                    </div>
                  )}
                  <div className="p-2.5">
                    <p className="line-clamp-3 min-h-10 break-words text-xs leading-5 text-[#263653]/75">{post.content || 'Postingan media'}</p>
                    <div className="mt-2 flex items-center gap-3 text-[10px] text-[#263653]/40">
                      <span className="inline-flex items-center gap-1"><Star className="h-3 w-3" />{post._count.likes}</span>
                      <span className="inline-flex items-center gap-1"><FileText className="h-3 w-3" />{post._count.comments}</span>
                    </div>
                  </div>
                </Link>
              ))}
              </div>
              )}
            </>
          )}
        </section>

        {activeTab === 'posts' && (
          <>
            <div id="profile-stories"><ProfileStories
              stories={stories.map(story => ({
                ...story,
                createdAt: story.createdAt.toISOString(),
              }))}
              isOwner={isOwner}
            /></div>


          </>
        )}

        {activeTab === 'series' && <section id="profile-series-library" className="mt-8">
          <div className="mb-5 flex items-end justify-between gap-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#97A7D3]">
                Library
              </p>
              <h2 className="mt-1 text-lg font-bold md:text-xl">
                Karya {displayName}
              </h2>
            </div>
            <span className="shrink-0 text-xs text-[#263653]/35">
              {series.length} karya
            </span>
          </div>

          {series.length === 0 ? (
            <div className="rounded-2xl border border-[#97A7D3]/40 bg-[#E9EEF2]/65 px-5 py-12 text-center">
              <BookOpen className="mx-auto h-7 w-7 text-[#263653]/25" />
              <h3 className="mt-4 font-semibold text-[#263653]/80">Belum ada karya</h3>
              <p className="mx-auto mt-1 max-w-sm text-sm leading-6 text-[#263653]/35">
                User ini belum memiliki karya yang dipublikasikan.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {series.map(item => (
                <Link
                  key={item.id}
                  href={`/series/${item.slug}`}
                  className="group min-w-0 overflow-hidden rounded-xl border border-[#97A7D3]/40 bg-[#E9EEF2]/75 transition hover:-translate-y-0.5 hover:border-[#7185B8]"
                >
                  <div className="relative aspect-[3/4] overflow-hidden bg-[#DFE6E9]">
                    {item.cover ? (
                      <img
                        src={item.cover}
                        alt={item.title}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <BookOpen className="h-7 w-7 text-[#263653]/20" />
                      </div>
                    )}
                    <span className="absolute left-2 top-2 rounded-md bg-black/70 px-2 py-1 text-[9px] font-semibold uppercase text-[#263653]/80">
                      {item.type}
                    </span>
                    {item.is18Plus && (
                      <span className="absolute right-2 top-2 rounded-md bg-red-500/90 px-2 py-1 text-[9px] font-bold text-[#263653]">
                        18+
                      </span>
                    )}
                    {item.isPremium && (
                      <span className="absolute bottom-2 right-2 rounded-md bg-yellow-400/90 px-2 py-1 text-[9px] font-bold text-black">
                        PREMIUM
                      </span>
                    )}
                  </div>

                  <div className="p-3">
                    <h3 className="line-clamp-2 text-sm font-semibold leading-5 text-[#263653]/90 group-hover:text-[#34496f]">
                      {item.title}
                    </h3>
                    <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-[#263653]/40">
                      <span>{item.status}</span>
                      <span className="inline-flex items-center gap-1">
                        <Star className="h-3 w-3 fill-current text-yellow-400" />
                        {item.rating.toFixed(1)}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[#263653]/35">
                      <span className="inline-flex items-center gap-1">
                        <Eye className="h-3 w-3" />
                        {item.views.toLocaleString('id-ID')}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <BookOpen className="h-3 w-3" />
                        {item.readingCount.toLocaleString('id-ID')}
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>}
      </div>
    </main>
    </>
  )
}

function StatCard({
  icon,
  label,
  value,
  founder = false,
}: {
  icon: React.ReactNode
  label: string
  value: string
  founder?: boolean
}) {
  return (
    <div className={`min-w-0 rounded-2xl border p-3 ${founder ? 'border-[#D6A84F]/45 bg-gradient-to-br from-[#FFF8E8] to-[#EAD7A6]/35 shadow-[inset_0_1px_0_rgba(255,255,255,.9)]' : 'border-[#97A7D3]/35 bg-[#DFE6E9]/65'}`}>
      <div className="flex items-center gap-1.5">
        <span className={founder ? 'text-[#A77B24]' : 'text-[#97A7D3]/80'}>{icon}</span>
        <p className={`text-[10px] ${founder ? 'font-semibold text-[#8A6826]' : 'text-[#263653]/45'}`}>{label}</p>
      </div>
      <p className={`mt-2 truncate text-sm font-bold sm:text-base ${founder ? 'text-[#805D1C]' : 'text-[#263653]'}`}>{value}</p>
    </div>
  )
}
    
