import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { ArrowLeft, Eye, Users } from 'lucide-react'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'

export const dynamic = 'force-dynamic'

export default async function ProfileVisitorsPage() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) redirect('/login')
  const owner = await prisma.user.findUnique({ where: { id: session.user.id }, select: { username: true, profileViewHistoryEnabled: true } })
  if (!owner) redirect('/login')

  const visits = owner.profileViewHistoryEnabled ? await prisma.profileView.findMany({
    where: { profileId: session.user.id, viewer: { isBanned: false, profileViewHistoryEnabled: true } },
    orderBy: { lastVisitedAt: 'desc' },
    take: 100,
    select: { lastVisitedAt: true, viewer: { select: { id: true, username: true, displayName: true, avatar: true, role: true } } },
  }) : []

  return (
    <main className="min-h-screen bg-[#DFE6E9] px-3 pb-24 pt-20 text-[#263653] sm:px-5">
      <section className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-[#97A7D3]/35 bg-white/75 shadow-lg backdrop-blur">
        <header className="flex items-center gap-3 border-b border-[#97A7D3]/25 p-4 sm:p-5">
          <Link href="/profile" aria-label="Kembali" className="rounded-xl p-2 hover:bg-[#97A7D3]/15"><ArrowLeft className="h-5 w-5" /></Link>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#97A7D3]/20"><Eye className="h-5 w-5" /></div>
          <div><h1 className="font-semibold">Pengunjung Profil</h1><p className="text-xs text-[#52638E]">Akun yang pernah mengunjungi profilmu.</p></div>
          <span className="ml-auto text-sm font-semibold">{visits.length}</span>
        </header>
        {!owner.profileViewHistoryEnabled ? <div className="flex flex-col items-center px-6 py-14 text-center"><Eye className="mb-3 h-9 w-9 text-[#7185B8]" /><p className="font-semibold">Riwayat kunjungan disembunyikan</p><p className="mt-1 text-sm text-[#7180a0]">Aktifkan kembali melalui pengaturan privasi profil jika ingin melihat pengunjung.</p><Link href="/settings/profile-views" className="mt-4 rounded-xl border border-[#97A7D3]/35 px-4 py-2 text-xs font-semibold text-[#52638E] hover:bg-[#97A7D3]/10">Pengaturan Privasi</Link></div> : visits.length ? <ul className="divide-y divide-[#97A7D3]/15">
          {visits.map(({ viewer, lastVisitedAt }) => <li key={viewer.id}>
            <Link href={`/profile/${encodeURIComponent(viewer.username)}`} className="flex items-center gap-3 p-4 transition hover:bg-[#97A7D3]/10">
              {viewer.avatar ? <img src={viewer.avatar} alt="" className="h-11 w-11 rounded-full object-cover" /> : <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#97A7D3]/20 font-bold">{viewer.username[0]?.toUpperCase()}</span>}
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{viewer.displayName || viewer.username}</span><span className="block truncate text-xs text-[#52638E]">@{viewer.username}</span></span>
              <time className="text-right text-[11px] text-[#7180a0]">{new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(lastVisitedAt)}</time>
            </Link>
          </li>)}
        </ul> : <div className="flex flex-col items-center px-6 py-16 text-center"><Users className="mb-3 h-9 w-9 text-[#7185B8]" /><p className="font-semibold">Belum ada pengunjung</p><p className="mt-1 text-sm text-[#7180a0]">Pengunjung yang login akan muncul di sini.</p></div>}
      </section>
    </main>
  )
}
