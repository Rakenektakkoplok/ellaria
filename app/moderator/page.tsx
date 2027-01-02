import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { Role } from '@prisma/client'
import { AlertTriangle, ArrowLeft, ClipboardList, ShieldCheck, Users, MessageSquare, BookOpenCheck } from 'lucide-react'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

export default async function ModeratorDashboardPage() {
  return withRuntimePrisma(async (db) => {
  const session = await getServerSession(createAuthOptions(db))
  if (!session?.user?.id) redirect('/login')

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
  })
  const roles = new Set<Role>([
    ...(user ? [user.role] : []),
    ...(user?.userRoles.map((item) => item.role) ?? []),
  ])
  const active = user ? await isActiveUser(session.user.id, db) : false
  if (!user || user.isBanned || !active || ![Role.MODERATOR, Role.ADMIN, Role.FOUNDER].some((role) => roles.has(role))) redirect('/')

  const [
    pendingAccounts,
    pendingContent,
    pendingComments,
    pendingPostComments,
    reviewedReports,
    reviewedCommentReports,
  ] = await Promise.all([
    db.report.count({ where: { status: 'PENDING', targetType: 'USER' } }),
    db.report.count({ where: { status: 'PENDING', targetType: { in: ['STORY', 'POST', 'SERIES'] } } }),
    db.commentReport.count({ where: { status: 'PENDING' } }),
    db.report.count({ where: { status: 'PENDING', targetType: 'POST_COMMENT' } }),
    db.report.count({ where: { status: { in: ['REVIEWED', 'RESOLVED', 'REJECTED'] } } }),
    db.commentReport.count({ where: { status: { in: ['REVIEWED', 'RESOLVED', 'REJECTED'] } } }),
  ])

  const pendingTotal = pendingAccounts + pendingContent + pendingComments + pendingPostComments
  const reviewedTotal = reviewedReports + reviewedCommentReports

  const stats = [
    { label: 'Laporan akun', value: pendingAccounts, hint: 'Perlu peninjauan akun', icon: Users, tone: 'amber' },
    { label: 'Laporan konten', value: pendingContent, hint: 'Story, postingan, dan karya', icon: BookOpenCheck, tone: 'amber' },
    { label: 'Laporan komentar', value: pendingComments + pendingPostComments, hint: 'Komentar karya dan komunitas', icon: MessageSquare, tone: 'blue' },
    { label: 'Sudah ditangani', value: reviewedTotal, hint: 'Ditinjau, selesai, atau ditolak', icon: ClipboardList, tone: 'green' },
  ] as const

  return (
    <main className="min-h-screen bg-[#172536] px-3 pb-24 pt-4 text-white sm:px-5 sm:pt-6">
      <div className="mx-auto max-w-5xl">
        <Link href="/admin/dashboard" className="mb-4 inline-flex items-center gap-2 text-sm text-[#DCE7F2]/65 transition hover:text-white">
          <ArrowLeft size={16} /> Dashboard
        </Link>

        <header className="mb-5 rounded-2xl border border-[#B8CDE2]/15 bg-gradient-to-br from-[#314963]/65 via-[#22374E]/55 to-[#172536] p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-[#DCE7F2]">
                <ShieldCheck size={19} />
                <span className="text-xs font-semibold uppercase tracking-[0.2em]">Ellaria Trust & Safety</span>
              </div>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight">Moderator Panel</h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-white/55">
                Pusat kerja moderasi untuk meninjau laporan, melindungi pengguna, dan menjaga komunitas Ellaria.
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/10 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-white/40">Antrean aktif</p>
              <p className="mt-1 text-2xl font-semibold text-white">{pendingTotal.toLocaleString('id-ID')}</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/admin/reports" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#B8CDE2] px-4 py-2 text-sm font-semibold text-[#172536] transition hover:bg-[#DCE7F2]">
              <AlertTriangle size={16} /> Buka antrean laporan
            </Link>
            <Link href="/admin/dashboard" className="inline-flex min-h-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-white/75 transition hover:bg-white/[0.08]">
              Ringkasan operasional
            </Link>
          </div>
        </header>

        <section aria-label="Ringkasan laporan" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((stat) => {
            const Icon = stat.icon
            const tone = stat.tone === 'amber'
              ? 'border-amber-200/15 bg-amber-200/[0.045] text-amber-100'
              : stat.tone === 'green'
                ? 'border-emerald-200/15 bg-emerald-200/[0.045] text-emerald-100'
                : 'border-[#B8CDE2]/15 bg-[#B8CDE2]/[0.045] text-[#DCE7F2]'
            return (
              <article key={stat.label} className={`rounded-2xl border p-4 ${tone}`}>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-white/55">{stat.label}</p>
                  <Icon size={17} className="opacity-80" />
                </div>
                <p className="mt-2 text-2xl font-semibold text-white">{stat.value.toLocaleString('id-ID')}</p>
                <p className="mt-1 text-[11px] text-white/40">{stat.hint}</p>
              </article>
            )
          })}
        </section>

        <section className="mt-5 grid gap-3 md:grid-cols-2">
          <Link href="/admin/reports" className="group rounded-2xl border border-white/10 bg-white/[0.035] p-4 transition hover:border-[#B8CDE2]/30 hover:bg-[#B8CDE2]/[0.055] sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#B8CDE2]/15 bg-[#B8CDE2]/10 text-[#DCE7F2]"><AlertTriangle size={20} /></span>
              <span className="text-xs text-[#DCE7F2]">Buka laporan →</span>
            </div>
            <h2 className="mt-4 text-base font-semibold">Pusat Laporan</h2>
            <p className="mt-1 text-sm leading-6 text-white/50">Tinjau laporan akun, postingan, Story, karya, dan komentar. Gunakan tindakan moderasi yang tersedia lalu catat keputusan laporan.</p>
            <p className="mt-3 text-xs font-medium text-[#DCE7F2]">{pendingTotal.toLocaleString('id-ID')} laporan menunggu</p>
          </Link>

          <Link href="/admin/dashboard" className="group rounded-2xl border border-white/10 bg-white/[0.035] p-4 transition hover:border-[#B8CDE2]/30 hover:bg-[#B8CDE2]/[0.055] sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#B8CDE2]/15 bg-[#B8CDE2]/10 text-[#DCE7F2]"><ClipboardList size={20} /></span>
              <span className="text-xs text-[#DCE7F2]">Buka dashboard →</span>
            </div>
            <h2 className="mt-4 text-base font-semibold">Ringkasan Operasional</h2>
            <p className="mt-1 text-sm leading-6 text-white/50">Pantau aktivitas terbaru dan antrean umum. Akses pengelolaan pembayaran, Coins, dan konfigurasi Founder tetap dibatasi sesuai role.</p>
            <p className="mt-3 text-xs font-medium text-[#DCE7F2]">Riwayat penanganan: {reviewedTotal.toLocaleString('id-ID')}</p>
          </Link>
        </section>

        <p className="mt-5 rounded-xl border border-white/10 bg-white/[0.025] p-4 text-xs leading-5 text-white/45">
          Tindakan moderasi diperiksa kembali di server berdasarkan role dan status akun. Moderator tidak memperoleh akses ke pembayaran, Coins, pengaturan sistem, atau kontrol Founder.
        </p>
      </div>
    </main>
  )
  })
}
