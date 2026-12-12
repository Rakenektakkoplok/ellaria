import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Role } from '@prisma/client'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'

const ALLOWED_ROLES: Role[] = [Role.MODERATOR, Role.ADMIN, Role.FOUNDER]

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu' },
        { status: 401 }
      )
    }

    const currentUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        role: true,
        isBanned: true,
        userRoles: { select: { role: true } },
      },
    })

    const roles = new Set<Role>([
      ...(currentUser?.userRoles.map((item) => item.role) ?? []),
      ...(currentUser ? [currentUser.role] : []),
    ])

    const authorized = Boolean(
      currentUser &&
      !currentUser.isBanned &&
      ALLOWED_ROLES.some((role) => roles.has(role))
    )

    if (!authorized) {
      return NextResponse.json(
        { success: false, message: 'Tidak memiliki akses ke pusat laporan' },
        { status: 403 }
      )
    }

    const { searchParams } = new URL(req.url)
    const requestedStatus = (searchParams.get('status') || 'PENDING').toUpperCase()
    const status = requestedStatus === 'ALL' ? undefined : requestedStatus
    const parsedLimit = Number.parseInt(searchParams.get('limit') || '50', 10)
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(Math.max(parsedLimit, 1), 100)
      : 50

    const reportWhere = status ? { status } : undefined
    const [generalReports, commentReports] = await Promise.all([
      prisma.report.findMany({
        where: reportWhere,
        orderBy: { createdAt: 'desc' },
        take: limit,
        include: {
          user: {
            select: { id: true, username: true, avatar: true },
          },
        },
      }),
      prisma.commentReport.findMany({
        where: reportWhere,
        orderBy: { createdAt: 'desc' },
        take: limit,
        include: {
          user: {
            select: { id: true, username: true, avatar: true },
          },
          comment: {
            include: {
              user: {
                select: { id: true, username: true, avatar: true },
              },
              series: {
                select: { id: true, title: true, slug: true },
              },
              chapter: {
                select: { id: true, chapterNumber: true, title: true },
              },
            },
          },
        },
      }),
    ])

    const reports = [
      ...generalReports.map((report) => ({
        id: report.id,
        reportType: 'REPORT' as const,
        targetType: report.targetType,
        targetId: report.targetId,
        reason: report.reason,
        status: report.status,
        createdAt: report.createdAt,
        resolvedBy: report.resolvedBy,
        resolvedAt: report.resolvedAt,
        reporter: report.user,
        target: null,
      })),
      ...commentReports.map((report) => ({
        id: report.id,
        reportType: 'COMMENT_REPORT' as const,
        targetType: 'COMMENT',
        targetId: report.commentId,
        reason: report.reason,
        status: report.status,
        createdAt: report.createdAt,
        resolvedBy: null,
        resolvedAt: null,
        reporter: report.user,
        target: {
          id: report.comment.id,
          content: report.comment.content,
          isHidden: report.comment.isHidden,
          author: report.comment.user,
          series: report.comment.series,
          chapter: report.comment.chapter,
        },
      })),
    ]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit)

    return NextResponse.json({
      success: true,
      reports,
      total: reports.length,
      filters: { status: status || 'ALL', limit },
    })
  } catch (error) {
    console.error('MODERATOR REPORTS GET ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal mengambil daftar laporan' },
      { status: 500 }
    )
  }
}
