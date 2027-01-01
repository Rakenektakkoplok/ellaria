import Link from 'next/link'
import { Heart, Users } from 'lucide-react'

export default function FollowStats({ userId, followersCount, followingCount, likesCount = 0, username }: { userId: string; followersCount: number; followingCount: number; likesCount?: number; username?: string }) {
  const base = username ? `/profile/${encodeURIComponent(username)}/connections` : `/profile/connections?userId=${encodeURIComponent(userId)}`
  const rows = [
    { label: 'Following', value: followingCount, href: `${base}?tab=following`, Icon: Users },
    { label: 'Followers', value: followersCount, href: `${base}?tab=followers`, Icon: Users },
    { label: 'Suka dari postingan', value: likesCount, href: username ? `/profile/${encodeURIComponent(username)}?tab=liked` : '#', Icon: Heart },
  ]
  return <div className="grid gap-1.5">{rows.map(({ label, value, href, Icon }) => <Link key={label} href={href} className="flex items-center justify-between rounded-xl border border-[#97A7D3]/25 bg-white/65 px-3.5 py-2.5 transition hover:border-[#97A7D3]/55 hover:bg-[#97A7D3]/10"><span className="flex items-center gap-2 text-xs font-medium text-[#52638E]"><Icon className="h-3.5 w-3.5" />{label}</span><span className="text-sm font-bold text-[#263653]">{value.toLocaleString('id-ID')}</span></Link>)}</div>
}
