'use client'
import {useEffect,useState} from 'react'
import {X,ChevronLeft,ChevronRight} from 'lucide-react'
type Story={id:string;mediaUrl:string;mediaType:'IMAGE'|'VIDEO';caption:string|null;createdAt:string}
type Highlight={id:string;title:string;items:{story:Story}[]}
export default function ProfileHighlights({username,isOwner}:{username:string;isOwner:boolean}){
 const [items,setItems]=useState<Highlight[]>([])
 const [active,setActive]=useState<{group:number;index:number}|null>(null)
 useEffect(()=>{let live=true;fetch('/api/profile/highlights/'+encodeURIComponent(username),{cache:'no-store'}).then(r=>r.json()).then(d=>{if(live&&d.success)setItems(d.highlights||[])}).catch(()=>{});return()=>{live=false}},[username])
 if(!items.length&&!isOwner)return null
 const story=active?items[active.group]?.items[active.index]?.story:null
 function move(delta:number){if(!active)return;const next=active.index+delta;if(next<0||next>=items[active.group].items.length){setActive(null);return}setActive({...active,index:next})}
 return <section className="mx-auto mt-4 max-w-4xl rounded-2xl border border-[#97A7D3]/30 bg-white/65 p-4">
  <div className="mb-3"><h2 className="text-sm font-semibold text-[#263653]">Highlight</h2><p className="text-[11px] text-[#7180a0]">Kumpulan Story pilihan</p></div>
  {items.length?<div className="flex gap-4 overflow-x-auto pb-1">{items.map((group,index)=><button key={group.id} onClick={()=>setActive({group:index,index:0})} className="flex w-[72px] shrink-0 flex-col items-center gap-1.5"><span className="h-16 w-16 overflow-hidden rounded-full border-2 border-[#97A7D3] p-1">{group.items[0]?.story.mediaType==='VIDEO'?<video src={group.items[0].story.mediaUrl} muted playsInline className="h-full w-full rounded-full object-cover"/>:<img src={group.items[0]?.story.mediaUrl} alt="" className="h-full w-full rounded-full object-cover"/>}</span><span className="max-w-full truncate text-[11px] text-[#52638E]">{group.title}</span></button>)}</div>:<p className="py-4 text-xs text-[#7180a0]">Belum ada Highlight. Tambahkan Story dari halaman Arsip Story.</p>}
  {story&&<div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-3" role="dialog" aria-modal="true" aria-label={items[active!.group].title}><button onClick={()=>setActive(null)} aria-label="Tutup" className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white"><X className="h-5 w-5"/></button><button onClick={()=>move(-1)} aria-label="Sebelumnya" className="absolute left-3 rounded-full bg-white/15 p-2 text-white"><ChevronLeft/></button><div className="flex max-h-[85vh] max-w-[min(90vw,520px)] flex-col items-center gap-3"><p className="text-sm font-semibold text-white">{items[active!.group].title}</p>{story.mediaType==='VIDEO'?<video src={story.mediaUrl} controls autoPlay playsInline className="max-h-[72vh] max-w-full rounded-xl"/>:<img src={story.mediaUrl} alt={story.caption||'Story highlight'} className="max-h-[72vh] max-w-full rounded-xl object-contain"/>}{story.caption&&<p className="text-center text-sm text-white">{story.caption}</p>}<span className="text-xs text-white/60">{active!.index+1} / {items[active!.group].items.length}</span></div><button onClick={()=>move(1)} aria-label="Berikutnya" className="absolute right-3 rounded-full bg-white/15 p-2 text-white"><ChevronRight/></button></div>}
 </section>
}
