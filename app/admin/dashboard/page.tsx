
import { StorageCleanupPanel } from './StorageCleanupPanel'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { prisma } from '@/lib/db/prisma'
import { StatsCards } from '@/components/admin/StatsCards'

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
  }

  return labels[action] || action.replace(/_/g, ' ')
}

export default async function AdminDashboard() {
  const session = await getServerSession(authOptions)

  const roles = session?.user?.roles?.length
    ? session.user.roles
    : session?.user?.role
      ? [session.user.role]
      : []

  if (
    !session?.user ||
    !roles.some((role) =>
      ['ADMIN', 'MODERATOR', 'FOUNDER'].includes(role)
    )
  ) {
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
    prisma.user.count(),

    prisma.user.count({
      where: {
        lastActiveAt: {
          gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
        },
      },
    }),

    prisma.series.count({
      where: { published: true },
    }),

    prisma.chapter.count({
      where: { isPublished: true },
    }),

    prisma.series.aggregate({
      _sum: { views: true },
    }),

    isAdminOrFounder
      ? prisma.payment.count({
          where: { status: 'PENDING' },
        })
      : Promise.resolve(null),

    prisma.request.count({
      where: { status: 'PENDING' },
    }),

    canAccessReports
      ? prisma.commentReport.count({
          where: { status: 'PENDING' },
        })
      : Promise.resolve(0),

    canAccessReports
      ? prisma.report.count({
          where: { status: 'PENDING' },
        })
      : Promise.resolve(0),

    prisma.auditLog.findMany({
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
    <div className="container mx-auto px-4 py-8">
      <div className="mb-8 flex items-center justify-between">
        <h1 className="text-3xl font-bold">Admin Dashboard</h1>
        <p className="text-sm text-gray-400">
          Welcome, {session.user.username}
        </p>
      </div>

            <StatsCards stats={stats} />

      {isAdminOrFounder && <StorageCleanupPanel />}

      <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="glass-card p-6">
          <h2 className="mb-4 text-lg font-medium">
            Quick Actions
          </h2>

          <div className="space-y-2">
            <a
              href="/admin/series"
              className="block w-full rounded-lg px-4 py-2 text-left transition-colors hover:bg-white/10"
            >
              Manage Series
            </a>

            <a
              href="/admin/users"
              className="block w-full rounded-lg px-4 py-2 text-left transition-colors hover:bg-white/10"
            >
              Manage Users
            </a>

            {canAccessReports && (
              <a
                href="/admin/reports"
                className="block w-full rounded-lg px-4 py-2 text-left transition-colors hover:bg-white/10"
              >
                Pusat Laporan
              </a>
            )}

            {isAdminOrFounder && (
              <>
                <a
                  href="/admin/payments"
                  className="block w-full rounded-lg px-4 py-2 text-left transition-colors hover:bg-white/10"
                >
                  Review Payments
                </a>

                <a
                  href="/admin/coins/packages"
                  className="block w-full rounded-lg px-4 py-2 text-left transition-colors hover:bg-white/10"
                >
                  Kelola Paket Coin
                </a>

                <a
                  href="/admin/vouchers"
                  className="block w-full rounded-lg px-4 py-2 text-left transition-colors hover:bg-white/10"
                >
                  Kelola Redeem Code
                </a>

                <a
                  href="/admin/settings"
                  className="block w-full rounded-lg px-4 py-2 text-left transition-colors hover:bg-white/10"
                >
                  System Settings
                </a>
              </>
            )}

            {isFounder && (
              <>
                <a
                  href="/admin/moderator-applications"
                  className="block w-full rounded-lg px-4 py-2 text-left transition-colors hover:bg-white/10"
                >
                  Review Moderator Applications
                </a>

                <Link
                  href="/founder/role-applications"
                  className="block w-full rounded-lg border border-sky-300/15 bg-sky-400/[0.07] px-4 py-2 text-left text-sky-100 transition-colors hover:bg-sky-400/[0.13]"
                >
                  Review Creator & Translator Applications
                </Link>

                <Link
                  href="/founder"
                  className="block w-full rounded-lg border border-violet-300/15 bg-violet-400/[0.07] px-4 py-2 text-left text-violet-200 transition-colors hover:bg-violet-400/[0.13]"
                >
                  Founder Control — Reading Maintenance
                </Link>
              </>
            )}
          </div>
        </div>

        <div className="glass-card p-6">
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
}
    
