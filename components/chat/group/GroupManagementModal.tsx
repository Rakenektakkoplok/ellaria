'use client'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Loader2, ShieldCheck, UserPlus, UserMinus, Crown, Pencil, LogOut } from 'lucide-react'
import GroupDialogShell from './GroupDialogShell'
import GroupMemberRow from './GroupMemberRow'
import { fetchGroup, updateGroup } from './group-api'
import type { GroupInfo, GroupMember } from './types'

export default function GroupManagementModal({ group, ownId, onClose, onUpdated, onLeave }: {
  group: GroupInfo
  ownId?: string
  onClose: () => void
  onUpdated: (group: GroupInfo) => void
  onLeave: () => void
}) {
  const [name, setName] = useState(group.groupName || '')
  const [usernames, setUsernames] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const me = group.members.find(member => member.id === ownId)
  const isOwner = Boolean(me?.isOwner)
  const isAdmin = isOwner || me?.role === 'ADMIN'
  const members = group.members
  const run = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key); setError(''); setNotice('')
    try { await action(); setNotice('Perubahan berhasil disimpan.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Aksi gagal dilakukan.') }
    finally { setBusy('') }
  }
  const action = async (member: GroupMember, kind: 'promoteAdmin'|'demoteAdmin'|'transferOwnership'|'remove') => {
    if (kind === 'transferOwnership' && !window.confirm(`Pindahkan kepemilikan grup ke @${member.username}? Kamu akan menjadi admin.`)) return
    if (kind === 'remove' && !window.confirm(`Keluarkan @${member.username} dari grup?`)) return
    await run(`${kind}-${member.id}`, async () => {
      if (kind === 'remove') await updateGroup(group.id, 'DELETE', { username: member.username })
      else await updateGroup(group.id, 'PATCH', { action: kind, username: member.username })
      const latest = await fetchGroup(group.id)
      onUpdated(latest)
    })
  }
  const submitName = (event: FormEvent) => {
    event.preventDefault()
    void run('rename', async () => { await updateGroup(group.id, 'PATCH', { name: name.trim() }); const latest = await fetchGroup(group.id); onUpdated(latest) })
  }
  const submitMembers = (event: React.FormEvent) => {
    event.preventDefault()
    const values = usernames.split(',').map(value => value.trim()).filter(Boolean)
    if (!values.length) { setError('Masukkan minimal satu username.'); return }
    void run('add', async () => { await updateGroup(group.id, 'POST', { usernames: values }); const latest = await fetchGroup(group.id); onUpdated(latest); setUsernames('') })
  }
  const leave = () => {
    if (!window.confirm('Yakin ingin keluar dari grup?')) return
    void run('leave', async () => { await updateGroup(group.id, 'DELETE', { leave: true }); onLeave() })
  }
  return <GroupDialogShell title="Kelola grup" subtitle="Atur nama, anggota, dan peran grup" onClose={onClose}>
    {error && <p role="alert" className="mb-3 rounded-xl border border-red-300/15 bg-red-300/[0.06] px-3 py-2 text-xs text-red-200">{error}</p>}
    {notice && <p className="mb-3 rounded-xl border border-emerald-300/15 bg-emerald-300/[0.06] px-3 py-2 text-xs text-emerald-200">{notice}</p>}
    {isOwner && <form onSubmit={submitName} className="mb-4 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3"><label className="mb-2 block text-xs font-semibold text-white/65">Nama grup</label><div className="flex gap-2"><input value={name} onChange={event => setName(event.target.value)} maxLength={60} className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/15 px-3 py-2.5 text-sm text-white outline-none focus:border-rose-200/40"/><button disabled={Boolean(busy)||!name.trim()||name.trim()===group.groupName} className="rounded-xl bg-rose-200 px-3 text-[#241d27] disabled:opacity-40"><Pencil size={16}/></button></div></form>}
    {isAdmin && <form onSubmit={submitMembers} className="mb-4 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3"><label className="mb-2 flex items-center gap-2 text-xs font-semibold text-white/65"><UserPlus size={14}/> Tambah anggota</label><input value={usernames} onChange={event => setUsernames(event.target.value)} placeholder="username1, username2" className="w-full rounded-xl border border-white/10 bg-black/15 px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/30 focus:border-rose-200/40"/><p className="mt-1 text-[10px] text-white/35">Pisahkan username dengan koma. Maksimal 20 anggota total.</p><button disabled={Boolean(busy)||!usernames.trim()||members.length>=20} className="mt-2 w-full rounded-xl bg-rose-200 px-3 py-2.5 text-xs font-semibold text-[#241d27] disabled:opacity-40">{busy==='add'?<Loader2 size={14} className="mx-auto animate-spin"/>:'Tambahkan'}</button></form>}
    <div className="mb-2 flex items-center justify-between px-1"><h3 className="text-xs font-semibold uppercase tracking-wider text-white/55">Anggota grup</h3><span className="text-[11px] text-white/35">{members.length}/20</span></div>
    <div className="space-y-1">{members.map(member => {
      const isSelf = member.id === ownId
      const canManage = isOwner ? !isSelf : isAdmin && !member.isOwner && member.role !== 'ADMIN'
      return <GroupMemberRow key={member.id} member={member} actions={!isSelf && canManage ? <div className="flex gap-1">{isOwner && <button type="button" title={member.role==='ADMIN'?'Cabut admin':'Jadikan admin'} disabled={Boolean(busy)} onClick={() => void action(member, member.role==='ADMIN'?'demoteAdmin':'promoteAdmin')} className="rounded-lg p-2 text-rose-100/70 hover:bg-rose-100/10"><ShieldCheck size={15}/></button>}<button type="button" title="Keluarkan anggota" disabled={Boolean(busy)} onClick={() => void action(member,'remove')} className="rounded-lg p-2 text-red-200/70 hover:bg-red-300/10"><UserMinus size={15}/></button>{isOwner && <button type="button" title="Pindahkan kepemilikan" disabled={Boolean(busy)} onClick={() => void action(member,'transferOwnership')} className="rounded-lg p-2 text-amber-200/70 hover:bg-amber-300/10"><Crown size={15}/></button>}</div> : null}/>
    })}</div>
    <button type="button" disabled={Boolean(busy)||isOwner} onClick={leave} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-red-300/15 bg-red-300/[0.05] px-4 py-3 text-sm font-semibold text-red-200 disabled:opacity-40"><LogOut size={16}/> {isOwner?'Pindahkan kepemilikan sebelum keluar':'Keluar dari grup'}</button>
  </GroupDialogShell>
}
