import Link from 'next/link'
import { Heart, Users } from 'lucide-react'

export default function FollowStats({ userId, followersCount, followingCount, likesCount = 0, username }: { userId: string; followersCount: number; followingCount: number; likesCount?: number; username?: string }) {
  const base = username ? `/profile/${encodeURIComponent(username)}/connections` : `/profile/connections`
  const query = username ? '' : `?userId=${encodeURIComponent(userId)}`
  const items = [
    { label: 'Following', value: followingCount, href: `${base}${query}${username ? '?tab=following' : '&tab=following'}`, Icon: Users },
    { label: 'Followers', value: followersCount, href: `${base}${query}${username ? '?tab=followers' : '&tab=followers'}`, Icon: Users },
    { label: 'Suka', value: likesCount, href: username ? `/profile/${encodeURIComponent(username)}?tab=liked` : '#', Icon: Heart },
  ]
  return (
    <div className="grid grid-cols-3 gap-2">
      {items.map(({ label, value, href, Icon }) => (
        <Link key={label} href={href} className="flex min-w-0 items-center justify-between gap-1.5 rounded-xl border border-[#97A7D3]/25 bg-white/65 px-2.5 py-3 transition hover:border-[#97A7D3]/55 hover:bg-[#97A7D3]/10 sm:px-3.5">
          <span className="flex min-w-0 items-center gap-1.5 text-[10px] font-medium text-[#52638E] sm:text-xs"><Icon className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{label}</span></span>
          <span className="shrink-0 text-xs font-bold text-[#263653] sm:text-sm">{value.toLocaleString('id-ID')}</span>
        </Link>
      ))}
    </div>
  )
}
