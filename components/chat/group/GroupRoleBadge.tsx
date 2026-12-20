export default function GroupRoleBadge({ member }: { member: { isOwner?: boolean; role?: string } }) {
  if (!member.isOwner && member.role !== 'ADMIN') return null
  return <span className="shrink-0 rounded-full border border-sky-100/15 bg-sky-100/[0.07] px-2.5 py-1 text-[10px] font-medium text-sky-100">{member.isOwner ? 'Pemilik' : 'Admin'}</span>
}
