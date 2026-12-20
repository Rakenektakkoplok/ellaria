import type { ReactNode } from 'react'
import GroupRoleBadge from './GroupRoleBadge'
import type { GroupMember } from './types'

export default function GroupMemberRow({ member, actions, isOnline = false }: { member: GroupMember; actions?: ReactNode; isOnline?: boolean }) {
  const title = member.displayName?.trim() || member.username
  return <div className="flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-white/[0.035]">
    <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/10 text-sm font-semibold text-sky-100">{member.avatar ? <img src={member.avatar} alt="" className="h-full w-full object-cover" /> : title.slice(0, 1).toUpperCase()}{isOnline && <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[#101b2b] bg-emerald-400" aria-label="Sedang aktif" />}</div>
    <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-white">{title}</p><p className="truncate text-[11px] text-white/40">{isOnline ? 'Sedang aktif' : `@${member.username}`}</p></div>
    <GroupRoleBadge member={member} />{actions}
  </div>
}
