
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
  Shield,
  Palette,
} from 'lucide-react'

import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import ProfileStories from '@/components/profile/ProfileStories'
import StartChatButton from '@/components/profile/StartChatButton'
import FollowButton from '@/components/profile/FollowButton'
import ReportUserButton from '@/components/profile/ReportUserButton'
import BlockUserButton from '@/components/profile/BlockUserButton'

type Props = {
  params: Promise<{ username: string }>
}

const ROLE_META: Record<string, { label: string; Icon: typeof User }> = {
  FOUNDER: { label: 'Founder', Icon: Crown },
  ADMIN: { label: 'Admin', Icon: ShieldCheck },
  MODERATOR: { label: 'Moderator', Icon: Shield },
  CREATOR: { label: 'Creator', Icon: Palette },
  TRANSLATOR: { label: 'Translator', Icon: Languages },
  USER: { label: 'Reader', Icon: BookOpen },
}

export default async function PublicProfilePage({ params }: Props) {
  const { username } = await params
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
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
      exp: true,
      level: true,
      followersCount: true,
      followingCount: true,
      createdAt: true,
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
  const roles = Array.from(new Set([
    user.role,
    ...user.userRoles.map(item => item.role),
  ]))
  const visibleRoles = roles.filter(role => role !== 'USER')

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
    <main className="min-h-screen bg-[#192838] px-4 pb-28 pt-[88px] text-white md:px-6 md:pt-[96px]">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/search"
          className="mb-5 inline-flex items-center gap-2 rounded-xl border border-[#A8C9EE]/10 bg-[#22364B]/70 px-3 py-2 text-sm text-white/65 transition hover:border-[#A8C9EE]/30 hover:text-[#D6E8FA]"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Pencarian
        </Link>

        <section className="overflow-hidden rounded-3xl border border-[#A8C9EE]/15 bg-[#22364B]/85 shadow-xl shadow-black/10 backdrop-blur-xl">
          <div className={`profile-banner relative h-28 overflow-hidden bg-gradient-to-r from-[#A8C9EE]/25 via-[#A8C9EE]/10 to-[#172A3D] md:h-36 ${activeBannerEffect ? `profile-banner--${activeBannerEffect.style}` : ""}`} style={profileCoverImage ? { backgroundImage: `linear-gradient(90deg, rgba(10,20,32,.25), rgba(10,20,32,.08)), url("${profileCoverImage}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}>
            {!profileCoverImage && <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(168,201,238,0.22),transparent_35%)]" />}
          </div>

          <div className="px-5 pb-7 md:px-8">
            <div className="-mt-11 md:-mt-14">
              <div className="relative h-24 w-24 rounded-2xl border border-[#A8C9EE]/25 bg-[#172A3D] p-1 md:h-28 md:w-28">
                {user.avatar ? (
                  <img
                    src={user.avatar}
                    alt={user.username}
                    className="h-full w-full rounded-full border-2 border-[#22364B] bg-[#172A3D] object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center rounded-full border-2 border-[#22364B] bg-[#172A3D] text-3xl font-bold text-[#A8C9EE]">
                    {initial}
                  </div>
                )}
                {user.frames[0]?.frame.image && (
                  <img
                    src={user.frames[0].frame.image}
                    alt={user.frames[0].frame.name}
                    title={user.frames[0].frame.name}
                    className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                  />
                )}
              </div>
            </div>

            <div className="mt-5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold md:text-2xl">{displayName}</h1>
                {visibleRoles.map(role => {
                  const meta = ROLE_META[role] ?? { label: role, Icon: User }
                  const RoleIcon = meta.Icon
                  return (
                    <span
                      key={role}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#A8C9EE]/20 bg-[#A8C9EE]/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#C3DCF7]"
                    >
                      <RoleIcon size={11} />
                      {meta.label}
                    </span>
                  )
                })}
                {user.titles.map(({ title }) => (
                  <span
                    key={title.id}
                    style={{ color: title.color || '#C3DCF7', borderColor: title.color ? `${title.color}55` : undefined }}
                    className="rounded-lg border bg-[#A8C9EE]/10 px-2.5 py-1 text-[10px] font-semibold tracking-wide"
                  >
                    {title.name}
                  </span>
                ))}
              </div>

              <p className="mt-1 text-sm text-white/40">@{user.username}</p>

              {profileBio ? (
                <p className="mt-4 max-w-2xl text-sm leading-6 text-white/65">
                  {profileBio}
                </p>
              ) : (
                <p className="mt-4 text-sm text-white/30">Belum ada bio.</p>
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

              <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-white/40">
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

            <div className="mt-7 grid grid-cols-2 gap-3 md:grid-cols-4">
              <StatCard icon={<User className="h-3.5 w-3.5" />} label="Level" value={user.level.toLocaleString('id-ID')} />
              <StatCard icon={<FileText className="h-3.5 w-3.5" />} label="EXP" value={user.exp.toLocaleString('id-ID')} />
              <StatCard icon={<Users className="h-3.5 w-3.5" />} label="Following" value={user.followingCount.toLocaleString('id-ID')} />
              <StatCard icon={<Users className="h-3.5 w-3.5" />} label="Followers" value={user.followersCount.toLocaleString('id-ID')} />
            </div>

            <div className="mt-4 rounded-2xl border border-[#A8C9EE]/10 bg-[#172A3D]/65 p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-white/45">Level {user.level}</span>
                <span className="text-xs font-semibold text-[#C3DCF7]">
                  {user.exp.toLocaleString('id-ID')} EXP
                </span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#A8C9EE] transition-all"
                  style={{ width: `${expProgress}%` }}
                />
              </div>
            </div>
          </div>
        </section>

        <ProfileStories
          stories={stories.map(story => ({
            ...story,
            createdAt: story.createdAt.toISOString(),
          }))}
          isOwner={isOwner}
        />

        {isOwner && (
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href="/discover/stories/create"
              className="rounded-xl border border-[#A8C9EE]/20 bg-[#22364B]/70 px-3 py-2 text-xs text-[#C3DCF7]"
            >
              Buat Story
            </Link>
            <Link
              href="/settings/story-privacy"
              className="rounded-xl border border-[#A8C9EE]/20 bg-[#22364B]/70 px-3 py-2 text-xs text-[#C3DCF7]"
            >
              Kelola privasi Story
            </Link>
          </div>
        )}

        <section className="mt-8">
          <div className="mb-5 flex items-end justify-between gap-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#A8C9EE]">
                Library
              </p>
              <h2 className="mt-1 text-lg font-bold md:text-xl">
                Karya {displayName}
              </h2>
            </div>
            <span className="shrink-0 text-xs text-white/35">
              {series.length} karya
            </span>
          </div>

          {series.length === 0 ? (
            <div className="rounded-2xl border border-[#A8C9EE]/10 bg-[#22364B]/65 px-5 py-12 text-center">
              <BookOpen className="mx-auto h-7 w-7 text-white/25" />
              <h3 className="mt-4 font-semibold text-white/80">Belum ada karya</h3>
              <p className="mx-auto mt-1 max-w-sm text-sm leading-6 text-white/35">
                User ini belum memiliki karya yang dipublikasikan.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {series.map(item => (
                <Link
                  key={item.id}
                  href={`/series/${item.slug}`}
                  className="group overflow-hidden rounded-2xl border border-[#A8C9EE]/10 bg-[#22364B]/80 transition hover:-translate-y-1 hover:border-[#A8C9EE]/30"
                >
                  <div className="relative aspect-[16/9] overflow-hidden bg-[#172A3D]">
                    {item.cover ? (
                      <img
                        src={item.cover}
                        alt={item.title}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <BookOpen className="h-7 w-7 text-white/20" />
                      </div>
                    )}
                    <span className="absolute left-2 top-2 rounded-md bg-black/70 px-2 py-1 text-[9px] font-semibold uppercase text-white/80">
                      {item.type}
                    </span>
                    {item.is18Plus && (
                      <span className="absolute right-2 top-2 rounded-md bg-red-500/90 px-2 py-1 text-[9px] font-bold text-white">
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
                    <h3 className="line-clamp-2 text-sm font-semibold leading-5 text-white/90 group-hover:text-[#C3DCF7]">
                      {item.title}
                    </h3>
                    <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-white/40">
                      <span>{item.status}</span>
                      <span className="inline-flex items-center gap-1">
                        <Star className="h-3 w-3 fill-current text-yellow-400" />
                        {item.rating.toFixed(1)}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-white/35">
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
        </section>
      </div>
    </main>
  )
}

function StatCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode
  label: string
  value: string
}) {
  return (
    <div className="rounded-2xl border border-[#A8C9EE]/10 bg-[#172A3D]/65 p-4">
      <div className="flex items-center gap-2">
        <span className="text-[#A8C9EE]/80">{icon}</span>
        <p className="text-xs text-white/45">{label}</p>
      </div>
      <p className="mt-2 text-xl font-bold text-white">{value}</p>
    </div>
  )
}
    
