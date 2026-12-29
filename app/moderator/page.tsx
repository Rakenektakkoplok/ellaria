import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { Role } from '@prisma/client'
import { AlertTriangle, ArrowLeft, ClipboardList, ShieldCheck } from 'lucide-react'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { isActiveUser } from '@/lib/users/is-active-user'

export default async function ModeratorDashboardPage() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) redirect('/login')
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
  })
  const roles = new Set<Role>([...(user ? [user.role] : []), ...(user?.userRoles.map(item => item.role) ?? [])])
  const active = user ? await isActiveUser(session.user.id) : false
  if (!user || user.isBanned || !active || ![Role.MODERATOR, Role.ADMIN, Role.FOUNDER].some(role => roles.has(role))) redirect('/')

  const [pendingAccounts, pendingContent, pendingComments, pendingPostComments, reviewedReports, reviewedCommentReports] = await Promise.all([
    prisma.report.count({ where: { status: 'PENDING', targetType: 'USER' } }),
    prisma.report.count({ where: { status: 'PENDING', targetType: { in: ['STORY', 'POST', 'SERIES'] } } }),
    prisma.commentReport.count({ where: { status: 'PENDING' } }),
    prisma.report.count({ where: { status: 'PENDING', targetType: 'POST_COMMENT' } }),
    prisma.report.count({ where: { status: { in: ['REVIEWED', 'RESOLVED', 'REJECTED'] } } }),
    prisma.commentReport.count({ where: { status: { in: ['REVIEWED', 'RESOLVED', 'REJECTED'] } } }),
  ])

  return (
    <main className="min-h-screen bg-[#101b2b] px-3 pb-24 pt-4 text-white sm:px-5 sm:pt-6">
      <div className="mx-auto max-w-5xl">
        <Link href="/admin/dashboard" className="mb-4 inline-flex items-center gap-2 text-sm text-[#DCE9F7]"><ArrowLeft size={16}/> Dashboard</Link>
        <header className="mb-5">
          <div className="flex items-center gap-2 text-[#DCE9F7]"><ShieldCheck size={19}/><span className="text-xs font-semibold uppercase tracking-[0.2em]">Ellaria Trust & Safety</span></div>
          <h1 className="mt-1 font-[Cambria,Georgia,serif] text-2xl font-bold">Moderator Panel</h1>
          <p className="mt-2 text-sm text-white/55">Pusat kerja moderator untuk meninjau laporan pengguna dan menjaga keamanan komunitas.</p>
        </header>
        <section className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-amber-200/15 bg-amber-200/[0.06] p-3"><p className="text-xs text-white/55">Laporan akun menunggu</p><p className="mt-1 font-[Cambria,Georgia,serif] text-2xl font-bold">{pendingAccounts}</p></div>
          <div className="rounded-xl border border-amber-200/15 bg-amber-200/[0.06] p-3"><p className="text-xs text-white/55">Laporan konten menunggu</p><p className="mt-1 font-[Cambria,Georgia,serif] text-2xl font-bold">{pendingContent}</p></div>
          <div className="rounded-xl border border-[#9FB8D4]/15 bg-[#9FB8D4]/[0.06] p-3"><p className="text-xs text-white/55">Laporan komentar menunggu</p><p className="mt-1 font-[Cambria,Georgia,serif] text-2xl font-bold">{pendingComments + pendingPostComments}</p></div><div className="rounded-xl border border-[#9FB8D4]/15 bg-[#9FB8D4]/[0.06] p-3"><p className="text-xs text-white/55">Laporan selesai / ditinjau</p><p className="mt-1 font-[Cambria,Georgia,serif] text-2xl font-bold">{reviewedReports + reviewedCommentReports}</p></div>
        </section>
        <section className="mt-5 grid gap-3 md:grid-cols-2">
          <Link href="/admin/reports" className="group rounded-2xl border border-white/10 bg-white/[0.04] p-5 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.06]">
            <div className="flex items-center justify-between"><AlertTriangle className="text-[#DCE9F7]" size={22}/><span className="text-xs text-[#DCE9F7]">Buka pusat laporan →</span></div>
            <h2 className="mt-4 font-semibold">Pusat Laporan</h2><p className="mt-1 text-sm leading-6 text-white/50">Tinjau laporan akun, postingan, Story, karya, dan komentar. Batasi akun, arsipkan Story, sembunyikan komentar, lalu selesaikan atau tolak laporan.</p>
          </Link>
          <Link href="/admin/dashboard" className="group rounded-2xl border border-white/10 bg-white/[0.04] p-5 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.06]">
            <div className="flex items-center justify-between"><ClipboardList className="text-[#DCE9F7]" size={22}/><span className="text-xs text-[#DCE9F7]">Buka dashboard →</span></div>
            <h2 className="mt-4 font-semibold">Ringkasan Operasional</h2><p className="mt-1 text-sm leading-6 text-white/50">Lihat ringkasan aktivitas dan antrean yang memang tersedia untuk role moderator.</p>
          </Link>
        </section>
        <p className="mt-6 rounded-xl border border-white/10 bg-white/[0.025] p-4 text-xs leading-5 text-white/45">Akses tindakan dibatasi di server berdasarkan role. Panel ini tidak memberikan akses pengelolaan pembayaran, Coins, atau pengaturan Founder.</p>
      </div>
    </main>
  )
}
