import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import FollowConnections from '@/components/profile/FollowConnections'
export const dynamic = 'force-dynamic'

export default async function ConnectionsPage({ params, searchParams }: { params: Promise<{ username: string }>; searchParams: Promise<{ tab?: string }> }) {
  return withRuntimePrisma(async (db) => {
 const [{username},query]=await Promise.all([params,searchParams]); const user=await db.user.findUnique({where:{username:decodeURIComponent(username)},select:{id:true,username:true}}); if(!user)notFound()
 return <main className="min-h-screen bg-[#DFE6E9] px-3 pb-24 pt-20 text-[#263653] sm:px-5"><div className="mx-auto max-w-xl"><header className="mb-4 flex items-center gap-3"><Link href={`/profile/${encodeURIComponent(user.username)}`} aria-label="Kembali" className="rounded-xl border border-[#97A7D3]/30 bg-white/75 p-2"><ArrowLeft className="h-5 w-5"/></Link><div><h1 className="font-semibold">Koneksi @{user.username}</h1><p className="text-xs text-[#7180a0]">Pilih tab Following atau Followers.</p></div></header><FollowConnections userId={user.id} initialTab={query.tab==='followers'?'followers':'following'}/></div></main>
  })
}
