
import { StorageCleanupPanel } from './StorageCleanupPanel'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { StatsCards } from '@/components/admin/StatsCards'
import { isActiveUser } from '@/lib/users/is-active-user'

type IconLiteral =
  | 'User'
  | 'Users'
  | 'Book'
  | 'FileText'
  | 'Eye'
  | 'CreditCard'
  | 'Inbox'
  | 'AlertTriangle'

function activityLabel(action: string, targetType: string | null) {
  const labels: Record<string, string> = {
    USER_CREATED: 'Pengguna baru dibuat',
    USER_UPDATED: 'Data pengguna diperbarui',
    USER_BANNED: 'Pengguna dibatasi',
    USER_UNBANNED: 'Pembatasan pengguna dibuka',
    COMMENT_HIDDEN: 'Komentar disembunyikan',
    COMMENT_UNHIDDEN: 'Komentar ditampilkan kembali',
    REPORT_RESOLVED: 'Laporan diselesaikan',
    REPORT_REJECTED: 'Laporan ditolak',
    SERIES_CREATED: 'Komik baru dibuat',
    CHAPTER_CREATED: 'Bab baru dibuat',
    PAYMENT_APPROVED: 'Pembayaran disetujui',
    PAYMENT_REJECTED: 'Pembayaran ditolak',
    READING_MAINTENANCE_ENABLED: 'Maintenance pembacaan diaktifkan',
    READING_MAINTENANCE_UPDATED: 'Pengaturan maintenance diperbarui',
    ROLE_APPLICATION_APPROVED: 'Pengajuan role disetujui',
    ROLE_APPLICATION_REJECTED: 'Pengajuan role ditolak',
    TRANSLATION_APPROVED: 'Terjemahan disetujui Creator',
    TRANSLATION_REVISION_REQUESTED: 'Terjemahan diminta revisi',
    MODERATE_REPORT_REVIEWED: 'Laporan ditinjau moderator',
    MODERATE_REPORT_RESOLVED: 'Laporan diselesaikan moderator',
    MODERATE_REPORT_REJECTED: 'Laporan ditolak moderator',
    MODERATE_COMMENT_REPORT_REVIEWED: 'Laporan komentar ditinjau',
    MODERATE_COMMENT_REPORT_RESOLVED: 'Laporan komentar diselesaikan',
    MODERATE_COMMENT_REPORT_REJECTED: 'Laporan komentar ditolak',
    SUSPEND_ACCOUNT: 'Akun dibatasi moderator',
    RESTORE_ACCOUNT: 'Akses akun dipulihkan moderator',
    ARCHIVE_STORY: 'Story diarsipkan moderator',
    RESTORE_STORY: 'Story dipulihkan moderator',
    HIDE_COMMENT: 'Komentar disembunyikan moderator',
    UNHIDE_COMMENT: 'Komentar ditampilkan kembali moderator',
    SERIES_DELETED: 'Karya dihapus dari Ellaria',
    CHAPTER_UPDATED: 'Data chapter diperbarui',
    CHAPTER_DELETED: 'Chapter dihapus',
    SERIES_UPDATED: 'Data karya diperbarui',
    BANNER_CREATED: 'Banner dibuat',
    BANNER_UPDATED: 'Banner diperbarui',
    BANNER_DELETED: 'Banner dihapus',
    SITE_SETTINGS_UPDATED: 'Pengaturan sistem diperbarui',
    COIN_PACKAGE_CREATED: 'Paket Coins dibuat',
    COIN_PACKAGE_UPDATED: 'Paket Coins diperbarui',
    VOUCHER_CREATED: 'Voucher dibuat',
    VOUCHER_ENABLED: 'Voucher diaktifkan',
    VOUCHER_DISABLED: 'Voucher dinonaktifkan',
    MISSION_CREATED: 'Misi dibuat',
    MISSION_UPDATED: 'Misi diperbarui',
    DAILY_REWARD_UPDATED: 'Daily Reward diperbarui',
    COSMETIC_UPDATED: 'Kosmetik diperbarui',
    COSMETIC_ARCHIVED: 'Kosmetik diarsipkan',
    INVENTORY_ITEM_CREATED: 'Item hadiah dibuat',
    INVENTORY_ITEM_UPDATED: 'Item hadiah diperbarui',
  }

  return labels[action] || action.replace(/_/g, ' ')
}

export const dynamic = 'force-dynamic'

export default async function AdminDashboard() {
  return withRuntimePrisma(async (db) => {
  const session = await getServerSession(createAuthOptions(db))

  if (!session?.user?.id) redirect('/login')

  const currentUser = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
    },
  })
  const active = currentUser ? await isActiveUser(session.user.id, db) : false
  const roles = currentUser
    ? Array.from(new Set([currentUser.role, ...currentUser.userRoles.map((item) => item.role)]))
    : []

  if (!currentUser || currentUser.isBanned || !active || !roles.some((role) =>
    ['ADMIN', 'MODERATOR', 'FOUNDER'].includes(role)
  )) {
    redirect('/login')
  }

  const isAdminOrFounder = roles.some((role) =>
    ['ADMIN', 'FOUNDER'].includes(role)
  )

  const canAccessReports = roles.some((role) =>
    ['MODERATOR', 'ADMIN', 'FOUNDER'].includes(role)
  )

  const isFounder = roles.includes('FOUNDER')

  const [
    totalUsers,
    activeUsers,
    totalSeries,
    totalChapters,
    totalViews,
    pendingPayments,
    pendingRequests,
    pendingCommentReports,
    pendingGeneralReports,
    recentActivities,
  ] = await Promise.all([
    db.user.count(),

    db.user.count({
      where: {
        lastActiveAt: {
          gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
        },
      },
    }),

    db.series.count({
      where: { published: true },
    }),

    db.chapter.count({
      where: { isPublished: true },
    }),

    db.series.aggregate({
      _sum: { views: true },
    }),

    isAdminOrFounder
      ? db.payment.count({
          where: { status: 'PENDING' },
        })
      : Promise.resolve(null),

    db.request.count({
      where: { status: 'PENDING' },
    }),

    canAccessReports
      ? db.commentReport.count({
          where: { status: 'PENDING' },
        })
      : Promise.resolve(0),

    canAccessReports
      ? db.report.count({
          where: { status: 'PENDING' },
        })
      : Promise.resolve(0),

    db.auditLog.findMany({
      take: 8,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        action: true,
        targetType: true,
        createdAt: true,
        user: {
          select: {
            username: true,
          },
        },
      },
    }),
  ])

  const stats: {
    label: string
    value: number
    icon: IconLiteral
  }[] = [
    { label: 'Total Users', value: totalUsers, icon: 'Users' },
    { label: 'Active Users', value: activeUsers, icon: 'User' },
    { label: 'Total Series', value: totalSeries, icon: 'Book' },
    { label: 'Total Chapters', value: totalChapters, icon: 'FileText' },
    {
      label: 'Total Views',
      value: totalViews._sum.views || 0,
      icon: 'Eye',
    },
    ...(isAdminOrFounder
      ? [
          {
            label: 'Pending Payments',
            value: pendingPayments ?? 0,
            icon: 'CreditCard' as const,
          },
        ]
      : []),
    {
      label: 'Pending Requests',
      value: pendingRequests,
      icon: 'Inbox',
    },
    ...(canAccessReports
      ? [
          {
            label: 'Pending Reports',
            value: pendingCommentReports + pendingGeneralReports,
            icon: 'AlertTriangle' as const,
          },
        ]
      : []),
  ]

  return (
    <div className="mx-auto w-full max-w-7xl px-3 pb-24 pt-4 sm:px-5 sm:pt-5">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <h1 className="font-[Cambria] text-2xl font-bold text-white">Admin Dashboard</h1>
        <p className="text-xs text-white/45 sm:text-sm">
          Welcome, {session.user.username}
        </p>
      </div>

            <StatsCards stats={stats} />

      {isAdminOrFounder && <StorageCleanupPanel />}

      <div className="mt-4 grid grid-cols-1 gap-3 xl:grid-cols-[1.15fr_0.85fr]">
        <div className="glass-card min-w-0 p-3 sm:p-4">
          <h2 className="mb-4 text-lg font-medium">
            Quick Actions
          </h2>

          <div className="space-y-3">
            <section>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-white/40">Konten & komunitas</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Link href="/admin/series" className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-xs text-white/80 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.07]">Kelola Series</Link>
                <Link href="/admin/chapters" className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.07]">Kelola Chapter</Link>
                {isAdminOrFounder && <>
                  <Link href="/admin/banners" className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.07]">Kelola Banner Home</Link>
                  <Link href="/admin/community" className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.07]">Kelola Komunitas</Link>
                  <Link href="/admin/notifications" className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.07]">Notifikasi Admin</Link>
                  <Link href="/admin/announcements" className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.07]">Pengumuman Berjalan</Link>
                </>}
              </div>
            </section>

            <section>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-white/40">Pengguna & operasional</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Link href="/admin/users" className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.07]">Kelola Pengguna</Link>
                {canAccessReports && <>
                  <Link href="/admin/reports" className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.07]">Pusat Laporan</Link>
                  <Link href="/moderator" className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.07]">Moderator Panel</Link>
                </>}
                {isAdminOrFounder && <>
                  <Link href="/admin/payments" className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.07]">Verifikasi Pembayaran</Link>
                  <Link href="/admin/coins/packages" className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.07]">Paket Coins</Link>
                  <Link href="/admin/coins/transactions" className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.07]">Riwayat Coins</Link>
                  <Link href="/admin/vouchers" className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.07]">Redeem Code</Link>
                  <Link href="/admin/settings" className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.07]">Pengaturan Sistem</Link>
                </>}
              </div>
            </section>

            {isFounder && <section>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-white/40">Founder control</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Link href="/admin/moderator-applications" className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.07]">Pengajuan Moderator</Link>
                <Link href="/founder/role-applications" className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.07]">Pengajuan Creator & Translator</Link>
                <Link href="/founder/rewards" className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.07]">Misi & Daily Reward</Link>
                <Link href="/founder/cosmetics" className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.07]">Shop & Kosmetik</Link>
                <Link href="/founder/audit" className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white/80 transition hover:border-[#9FB8D4]/30 hover:bg-[#9FB8D4]/[0.07]">Audit Log Founder</Link>
                <Link href="/founder" className="rounded-xl border border-[#9FB8D4]/20 bg-[#9FB8D4]/[0.07] px-4 py-3 text-sm font-medium text-[#E5EDF4] transition hover:bg-[#9FB8D4]/[0.12]">Reading Maintenance</Link>
              </div>
            </section>}
          </div>
        </div>

        <div className="glass-card p-4">
          <h2 className="mb-4 text-lg font-medium">
            Recent Activity
          </h2>

          {recentActivities.length === 0 ? (
            <p className="py-5 text-sm text-gray-400">
              Belum ada aktivitas yang tercatat.
            </p>
          ) : (
            <div className="space-y-4">
              {recentActivities.map((activity) => (
                <div
                  key={activity.id}
                  className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0"
                >
                  <div className="min-w-0">
                    <p className="break-words text-sm text-white/80">
                      {activityLabel(
                        activity.action,
                        activity.targetType
                      )}
                    </p>
                    <p className="mt-1 text-xs text-gray-500">
                      Oleh @{activity.user.username}
                      {activity.targetType
                        ? ` · ${activity.targetType}`
                        : ''}
                    </p>
                  </div>

                  <time className="shrink-0 text-xs text-gray-500">
                    {new Date(activity.createdAt).toLocaleString(
                      'id-ID',
                      {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      }
                    )}
                  </time>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
  })
}
    
