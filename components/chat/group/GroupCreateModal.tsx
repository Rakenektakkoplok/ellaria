'use client'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Loader2, Users } from 'lucide-react'
import GroupDialogShell from './GroupDialogShell'
import { createGroup } from './group-api'

export default function GroupCreateModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const [name,setName]=useState('')
  const [usernames,setUsernames]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  if(!open) return null
  const submit=async(event:FormEvent)=>{event.preventDefault();setBusy(true);setError('');try{const values=usernames.split(',').map(v=>v.trim()).filter(Boolean);const result=await createGroup(name.trim(),values);onCreated(result.id)}catch(cause){setError(cause instanceof Error?cause.message:'Grup gagal dibuat.')}finally{setBusy(false)}}
  return <GroupDialogShell title="Buat grup baru" subtitle="Ajak teman memulai percakapan bersama" onClose={onClose}>
    <form onSubmit={submit} className="space-y-4">
      <div className="flex items-center gap-3 rounded-2xl border border-slate-100/10 bg-slate-100/[0.05] p-4"><span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100/10 text-slate-100"><Users size={20}/></span><p className="text-xs leading-5 text-white/55">Grup dapat berisi maksimal 20 anggota, termasuk kamu.</p></div>
      <label className="block text-xs font-medium text-white/65">Nama grup<input required maxLength={60} value={name} onChange={e=>setName(e.target.value)} placeholder="Contoh: Tim Ellaria" className="mt-2 w-full rounded-xl border border-white/10 bg-black/15 px-3 py-3 text-sm text-white outline-none placeholder:text-white/30 focus:border-sky-200/40"/></label>
      <label className="block text-xs font-medium text-white/65">Username anggota<input required value={usernames} onChange={e=>setUsernames(e.target.value)} placeholder="username1, username2" className="mt-2 w-full rounded-xl border border-white/10 bg-black/15 px-3 py-3 text-sm text-white outline-none placeholder:text-white/30 focus:border-sky-200/40"/><span className="mt-1 block text-[10px] text-white/35">Minimal 2 username, pisahkan dengan koma.</span></label>
      {error&&<p role="alert" className="rounded-xl border border-red-300/15 bg-red-300/[0.06] px-3 py-2 text-xs text-red-200">{error}</p>}
      <button disabled={busy||!name.trim()||!usernames.trim()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-200 px-4 py-3 text-sm font-semibold text-[#241d27] disabled:opacity-40">{busy?<Loader2 size={16} className="animate-spin"/>:'Buat grup'}</button>
    </form>
  </GroupDialogShell>
}
