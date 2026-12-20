import type { ReactNode } from 'react'
import GroupRoleBadge from './GroupRoleBadge'
import type { GroupMember } from './types'

export default function GroupMemberRow({ member, actions }: { member: GroupMember; actions?: ReactNode }) {
  const title = member.displayName?.trim() || member.username
  return <div className="flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-white/[0.035]">
    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/10 text-sm font-semibold text-sky-100">{member.avatar ? <img src={member.avatar} alt="" className="h-full w-full object-cover" /> : title.slice(0, 1).toUpperCase()}</div>
    <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-white">{title}</p><p className="truncate text-[11px] text-white/40">@{member.username}</p></div>
    <GroupRoleBadge member={member} />{actions}
  </div>
}
