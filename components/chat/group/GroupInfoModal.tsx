import { Users } from 'lucide-react'
import GroupDialogShell from './GroupDialogShell'
import GroupMemberRow from './GroupMemberRow'
import type { GroupInfo } from './types'

export default function GroupInfoModal({ group, loading, onlineUserIds = [], onClose, onManage }: {
  group: GroupInfo | null
  loading: boolean
  onlineUserIds?: string[]
  onClose: () => void
  onManage: () => void
}) {
  return <GroupDialogShell title="Info grup" subtitle={group ? `${group.memberCount} anggota` : 'Memuat informasi grup'} onClose={onClose} footer={<button type="button" onClick={onManage} disabled={loading || !group} className="w-full rounded-xl border border-slate-100/20 bg-slate-100/[0.08] px-4 py-3 text-sm font-semibold text-slate-100 hover:bg-slate-100/[0.13] disabled:opacity-40">Kelola grup</button>}>
    <div className="mb-4 rounded-2xl border border-slate-100/10 bg-slate-100/[0.05] p-4 text-center"><div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-slate-100/20 bg-slate-100/10 text-slate-100"><Users size={24}/></div><p className="mt-3 text-sm font-semibold text-white">{group?.groupName || 'Grup Ellaria'}</p><p className="mt-1 text-xs text-white/45">Percakapan grup Ellaria</p></div>
    {loading ? <p className="py-8 text-center text-xs text-white/45">Memuat anggota...</p> : <><div className="mb-2 flex items-center justify-between px-1"><h3 className="text-xs font-semibold uppercase tracking-wider text-white/55">Anggota</h3><span className="text-[11px] text-white/35">{group?.memberCount ?? 0}/20</span></div><div className="space-y-1">{group?.members.map(member => <GroupMemberRow key={member.id} member={member} isOnline={onlineUserIds.includes(member.id)} />)}</div></>}
  </GroupDialogShell>
}
