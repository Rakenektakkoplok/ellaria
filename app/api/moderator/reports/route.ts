
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Prisma, Role } from '@prisma/client'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

function privateJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers)
  headers.set('Cache-Control', 'private, no-store, max-age=0')
  return NextResponse.json(body, { ...init, headers })
}

const ALLOWED_ROLES: Role[] = [
  Role.MODERATOR,
  Role.ADMIN,
  Role.FOUNDER,
]

const ALLOWED_REPORT_TYPES = [
  'REPORT',
  'COMMENT_REPORT',
] as const

const ALLOWED_TARGET_STATUSES = [
  'REVIEWED',
  'RESOLVED',
  'REJECTED',
] as const

const ALLOWED_COMMENT_ACTIONS = [
  'HIDE_COMMENT',
  'UNHIDE_COMMENT',
] as const

const ALLOWED_STORY_ACTIONS = ['ARCHIVE_STORY', 'RESTORE_STORY'] as const
const ALLOWED_USER_ACTIONS = ['SUSPEND_ACCOUNT', 'RESTORE_ACCOUNT'] as const
const ALLOWED_POST_COMMENT_ACTIONS = ['DELETE_POST_COMMENT'] as const

const FINAL_RESOLUTION_STATUSES = [
  'RESOLVED',
  'REJECTED',
] as const

type ReportTypeInput =
  (typeof ALLOWED_REPORT_TYPES)[number]

type TargetStatusInput =
  (typeof ALLOWED_TARGET_STATUSES)[number]

type CommentActionInput =
  (typeof ALLOWED_COMMENT_ACTIONS)[number]

async function getAuthorizedModerator(db: import('@prisma/client').PrismaClient) {
  const session = await getServerSession(createAuthOptions(db))

  if (!session?.user?.id) {
    return {
      user: null,
      response: privateJson(
        {
          success: false,
          message: 'Silakan login terlebih dahulu',
        },
        { status: 401 }
      ),
    }
  }

  const user = await db.user.findUnique({
    where: {
      id: session.user.id,
    },
    select: {
      id: true,
      role: true,
      isBanned: true,
      userRoles: {
        select: {
          role: true,
        },
      },
    },
  })

  const roles = new Set<Role>([
    ...(user?.userRoles.map((item) => item.role) ?? []),
    ...(user ? [user.role] : []),
  ])

  const active = user ? await isActiveUser(user.id) : false
  const authorized = Boolean(
    user &&
    !user.isBanned &&
    active &&
    ALLOWED_ROLES.some((role) => roles.has(role))
  )

  if (!authorized || !user) {
    return {
      user: null,
      response: privateJson(
        {
          success: false,
          message: 'Tidak memiliki akses moderasi',
        },
        { status: 403 }
      ),
    }
  }

  return {
    user,
    response: null,
  }
}

async function assertModeratorInTransaction(tx: Prisma.TransactionClient, userId: string) {
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: { isBanned: true, role: true, userRoles: { select: { role: true } } },
  })
  const roles = new Set<Role>([
    ...(user ? [user.role] : []),
    ...(user?.userRoles.map((item) => item.role) ?? []),
  ])
  if (!user || user.isBanned || !ALLOWED_ROLES.some((role) => roles.has(role))) {
    throw new Error('MODERATOR_ACCESS_REVOKED')
  }
}

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const access = await getAuthorizedModerator(db)

    if (!access.user) {
      return access.response
    }

    const { searchParams } = new URL(req.url)

    const requestedStatus = (
      searchParams.get('status') || 'PENDING'
    ).toUpperCase()

    if (!['PENDING', 'REVIEWED', 'RESOLVED', 'REJECTED', 'ALL'].includes(requestedStatus)) {
      return privateJson(
        { success: false, message: 'Filter status laporan tidak valid' },
        { status: 400 }
      )
    }

    const status =
      requestedStatus === 'ALL'
        ? undefined
        : requestedStatus

    const parsedLimit = Number.parseInt(
      searchParams.get('limit') || '50',
      10
    )

    const limit = Number.isFinite(parsedLimit)
      ? Math.min(Math.max(parsedLimit, 1), 100)
      : 50

    const parsedPage = Number.parseInt(searchParams.get('page') || '1', 10)
    const page = Number.isFinite(parsedPage) ? Math.min(Math.max(parsedPage, 1), 1000) : 1
    const offset = (page - 1) * limit
    const reportWhere = status ? { status } : undefined

    const [generalReports, commentReports, generalTotal, commentTotal] =
      await Promise.all([
        db.report.findMany({
          where: reportWhere,
          orderBy: {
            createdAt: 'desc',
          },
          take: offset + limit,
          include: {
            user: {
              select: {
                id: true,
                username: true,
                avatar: true,
              },
            },
          },
        }),

        db.commentReport.findMany({
          where: reportWhere,
          orderBy: {
            createdAt: 'desc',
          },
          take: offset + limit,
          include: {
            user: {
              select: {
                id: true,
                username: true,
                avatar: true,
              },
            },
            comment: {
              include: {
                user: {
                  select: {
                    id: true,
                    username: true,
                    avatar: true,
                  },
                },
                series: {
                  select: {
                    id: true,
                    title: true,
                    slug: true,
                  },
                },
                chapter: {
                  select: {
                    id: true,
                    chapterNumber: true,
                    title: true,
                  },
                },
              },
            },
          },
        }),
        db.report.count({ where: reportWhere }),
        db.commentReport.count({ where: reportWhere }),
      ])

    const storyIds = generalReports.filter((report) => report.targetType === 'STORY').map((report) => report.targetId)
    const postIds = generalReports.filter((report) => report.targetType === 'POST').map((report) => report.targetId)
    const postCommentIds = generalReports.filter((report) => report.targetType === 'POST_COMMENT').map((report) => report.targetId)
    const seriesIds = generalReports.filter((report) => report.targetType === 'SERIES').map((report) => report.targetId)

    const reportedUserIds = generalReports
      .filter((report) => report.targetType === 'USER')
      .map((report) => report.targetId)

    const reportedUsers = reportedUserIds.length
      ? await db.user.findMany({
          where: { id: { in: reportedUserIds } },
          select: {
            id: true,
            username: true,
            displayName: true,
            avatar: true,
            role: true,
            isBanned: true,
          },
        })
      : []

    const userById = new Map(
      reportedUsers.map((user) => [user.id, user])
    )

    const reportedStories = storyIds.length
      ? await db.story.findMany({
          where: { id: { in: storyIds } },
          select: {
            id: true,
            caption: true,
            mediaType: true,
            isArchived: true,
            user: {
              select: {
                id: true,
                username: true,
                avatar: true,
              },
            },
          },
        })
      : []

    const storyById = new Map(
      reportedStories.map((story) => [story.id, story])
    )

    const [reportedPosts, reportedPostComments, reportedSeries] = await Promise.all([
      postIds.length ? db.post.findMany({
        where: { id: { in: postIds } },
        select: { id: true, content: true, mediaUrls: true, user: { select: { id: true, username: true, avatar: true } } },
      }) : Promise.resolve([]),
      postCommentIds.length ? db.postComment.findMany({
        where: { id: { in: postCommentIds } },
        select: { id: true, content: true, user: { select: { id: true, username: true, avatar: true } }, post: { select: { id: true } } },
      }) : Promise.resolve([]),
      seriesIds.length ? db.series.findMany({
        where: { id: { in: seriesIds } },
        select: { id: true, title: true, type: true, owner: { select: { id: true, username: true, avatar: true } } },
      }) : Promise.resolve([]),
    ])
    const postById = new Map(reportedPosts.map(item => [item.id, item]))
    const postCommentById = new Map(reportedPostComments.map(item => [item.id, item]))
    const seriesById = new Map(reportedSeries.map(item => [item.id, item]))

    const reports = [
      ...generalReports.map((report) => {
        const story = report.targetType === 'STORY'
          ? storyById.get(report.targetId)
          : null
        const reportedUser = report.targetType === 'USER' ? userById.get(report.targetId) : null
        const post = report.targetType === 'POST' ? postById.get(report.targetId) : null
        const postComment = report.targetType === 'POST_COMMENT' ? postCommentById.get(report.targetId) : null
        const series = report.targetType === 'SERIES' ? seriesById.get(report.targetId) : null

        return ({
        id: report.id,
        reportType: 'REPORT' as const,
        targetType: report.targetType,
        targetId: report.targetId,
        reason: report.reason,
        details: report.details,
        status: report.status,
        createdAt: report.createdAt,
        resolvedBy: report.resolvedBy,
        resolvedAt: report.resolvedAt,
        reporter: report.user,
        target: story
          ? {
              id: story.id,
              content: story.caption || `Story ${story.mediaType.toLowerCase()}`,
              isHidden: story.isArchived,
              author: story.user,
              series: null,
              chapter: null,
            }
          : reportedUser
            ? { id: reportedUser.id, content: `Akun @${reportedUser.username}${reportedUser.displayName ? ` · ${reportedUser.displayName}` : ''} · Role ${reportedUser.role}`, isHidden: reportedUser.isBanned, author: reportedUser, series: null, chapter: null }
            : post
              ? { id: post.id, content: post.content || `Postingan dengan ${post.mediaUrls.length} media`, isHidden: false, author: post.user, series: null, chapter: null }
              : postComment
                ? { id: postComment.id, content: postComment.content, isHidden: false, author: postComment.user, series: null, chapter: null }
                : series
                  ? { id: series.id, content: `Karya: ${series.title} · ${series.type}`, isHidden: false, author: series.owner, series: null, chapter: null }
                  : null,
      })
      }),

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
      .sort(
        (a, b) =>
          b.createdAt.getTime() -
          a.createdAt.getTime()
      )
      .slice(offset, offset + limit)

    const total = generalTotal + commentTotal

    return privateJson({
      success: true,
      reports,
      total,
      page,
      hasMore: offset + reports.length < total,
      filters: {
        status: status || 'ALL',
        limit,
        page,
      },
    })
  } catch (error) {
    console.error(
      'MODERATOR REPORTS GET ERROR:',
      error
    )

    return privateJson(
      {
        success: false,
        message: 'Gagal mengambil daftar laporan',
      },
      { status: 500 }
    )
  }
  })
}

export async function PATCH(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const access = await getAuthorizedModerator(db)

    if (!access.user) {
      return access.response
    }

    const currentUser = access.user

    let body: unknown

    try {
      body = await req.json()
    } catch {
      return privateJson(
        {
          success: false,
          message: 'Format JSON tidak valid',
        },
        { status: 400 }
      )
    }

    const payload =
      body && typeof body === 'object'
        ? (body as Record<string, unknown>)
        : null

    const id =
      typeof payload?.id === 'string'
        ? payload.id.trim()
        : ''

    const rawReportType =
      typeof payload?.reportType === 'string'
        ? payload.reportType.trim().toUpperCase()
        : ''

    const rawAction =
      typeof payload?.action === 'string'
        ? payload.action.trim().toUpperCase()
        : ''

    if (!id) {
      return privateJson(
        {
          success: false,
          message: 'ID laporan diperlukan',
        },
        { status: 400 }
      )
    }

    if (
      !ALLOWED_REPORT_TYPES.includes(
        rawReportType as ReportTypeInput
      )
    ) {
      return privateJson(
        {
          success: false,
          message: 'Jenis laporan tidak valid',
        },
        { status: 400 }
      )
    }

    const reportType =
      rawReportType as ReportTypeInput

    // MODERASI AKUN: BATASI / PULIHKAN AKSES
    if (rawAction && ALLOWED_USER_ACTIONS.includes(rawAction as (typeof ALLOWED_USER_ACTIONS)[number])) {
      if (reportType !== 'REPORT') {
        return privateJson({ success: false, message: 'Tindakan ini hanya berlaku untuk laporan akun' }, { status: 400 })
      }
      const result = await db.$transaction(async (tx) => {
        await assertModeratorInTransaction(tx, currentUser.id)
        const report = await tx.report.findUnique({
          where: { id },
          select: { id: true, targetId: true, targetType: true, reason: true, status: true },
        })
        if (!report || report.targetType !== 'USER') return { notFound: true as const }
        if (report.status !== 'PENDING' && report.status !== 'REVIEWED') return { conflict: true as const }
        if (report.targetId === currentUser.id) return { protected: true as const }
        const target = await tx.user.findUnique({
          where: { id: report.targetId },
          select: { id: true, role: true, isBanned: true, userRoles: { select: { role: true } } },
        })
        if (!target) return { notFound: true as const }
        const targetRoles = new Set<Role>([target.role, ...target.userRoles.map(item => item.role)])
        if (targetRoles.has(Role.FOUNDER) || targetRoles.has(Role.ADMIN) || targetRoles.has(Role.MODERATOR)) return { protected: true as const }
        const shouldSuspend = rawAction === 'SUSPEND_ACCOUNT'
        if (target.isBanned === shouldSuspend) {
          const finalized = await tx.report.updateMany({
            where: { id: report.id, status: { in: ['PENDING', 'REVIEWED'] } },
            data: { status: 'RESOLVED', resolvedBy: currentUser.id, resolvedAt: new Date() },
          })
          if (finalized.count !== 1) throw new Error('REPORT_ALREADY_FINALIZED')
          return { notFound: false as const, unchanged: true as const, isBanned: target.isBanned }
        }
        const updated = await tx.user.update({
          where: { id: target.id },
          data: { isBanned: shouldSuspend },
          select: { id: true, isBanned: true },
        })
        await tx.auditLog.create({
          data: {
            userId: currentUser.id,
            action: rawAction,
            targetId: target.id,
            targetType: 'USER',
            details: { reportId: report.id, reason: report.reason, previousIsBanned: target.isBanned, newIsBanned: updated.isBanned },
          },
        })
        const finalized = await tx.report.updateMany({
            where: { id: report.id, status: { in: ['PENDING', 'REVIEWED'] } },
            data: { status: 'RESOLVED', resolvedBy: currentUser.id, resolvedAt: new Date() },
          })
          if (finalized.count !== 1) throw new Error('REPORT_ALREADY_FINALIZED')
        return { notFound: false as const, unchanged: false as const, isBanned: updated.isBanned }
      })
      if ('protected' in result) return privateJson({ success: false, message: 'Akun ini dilindungi dan tidak dapat dibatasi melalui panel Moderator.' }, { status: 403 })
      if (result.notFound) return privateJson({ success: false, message: 'Laporan atau akun tidak ditemukan' }, { status: 404 })
      if ('conflict' in result) return privateJson({ success: false, message: 'Laporan sudah diproses oleh moderator lain. Muat ulang daftar laporan.' }, { status: 409 })
      return privateJson({
        success: true,
        unchanged: result.unchanged,
        isHidden: result.isBanned,
        message: result.unchanged ? 'Status akun sudah sesuai' : result.isBanned ? 'Akun berhasil dibatasi' : 'Akses akun berhasil dipulihkan',
      })
    }

    // MODERASI STORY: ARSIPKAN / PULIHKAN
    if (rawAction && ALLOWED_STORY_ACTIONS.includes(rawAction as (typeof ALLOWED_STORY_ACTIONS)[number])) {
      if (reportType !== 'REPORT') {
        return privateJson({ success: false, message: 'Tindakan ini hanya berlaku untuk laporan Story' }, { status: 400 })
      }
      const result = await db.$transaction(async (tx) => {
        await assertModeratorInTransaction(tx, currentUser.id)
        const report = await tx.report.findUnique({
          where: { id },
          select: { id: true, targetId: true, targetType: true, reason: true, status: true },
        })
        if (!report || report.targetType !== 'STORY') return { notFound: true as const }
        if (report.status !== 'PENDING' && report.status !== 'REVIEWED') return { conflict: true as const }
        const story = await tx.story.findUnique({
          where: { id: report.targetId },
          select: { id: true, isArchived: true },
        })
        if (!story) return { notFound: true as const }
        const shouldArchive = rawAction === 'ARCHIVE_STORY'
        if (story.isArchived === shouldArchive) {
          const finalized = await tx.report.updateMany({
            where: { id: report.id, status: { in: ['PENDING', 'REVIEWED'] } },
            data: { status: 'RESOLVED', resolvedBy: currentUser.id, resolvedAt: new Date() },
          })
          if (finalized.count !== 1) throw new Error('REPORT_ALREADY_FINALIZED')
          return { notFound: false as const, unchanged: true as const, isArchived: story.isArchived }
        }
        const updated = await tx.story.update({
          where: { id: story.id },
          data: { isArchived: shouldArchive },
          select: { id: true, isArchived: true },
        })
        await tx.auditLog.create({
          data: {
            userId: currentUser.id,
            action: rawAction,
            targetId: story.id,
            targetType: 'STORY',
            details: { reportId: report.id, reason: report.reason, previousIsArchived: story.isArchived, newIsArchived: updated.isArchived },
          },
        })
        const finalized = await tx.report.updateMany({
            where: { id: report.id, status: { in: ['PENDING', 'REVIEWED'] } },
            data: { status: 'RESOLVED', resolvedBy: currentUser.id, resolvedAt: new Date() },
          })
          if (finalized.count !== 1) throw new Error('REPORT_ALREADY_FINALIZED')
        return { notFound: false as const, unchanged: false as const, isArchived: updated.isArchived }
      })
      if (result.notFound) return privateJson({ success: false, message: 'Laporan atau Story tidak ditemukan' }, { status: 404 })
      if ('conflict' in result) return privateJson({ success: false, message: 'Laporan sudah diproses oleh moderator lain. Muat ulang daftar laporan.' }, { status: 409 })
      return privateJson({
        success: true,
        unchanged: result.unchanged,
        isHidden: result.isArchived,
        message: result.unchanged ? 'Status Story sudah sesuai' : result.isArchived ? 'Story berhasil diarsipkan' : 'Story berhasil dipulihkan',
      })
    }

    // MODERASI KOMENTAR POSTINGAN: HAPUS DENGAN AUDIT LOG
    if (rawAction && ALLOWED_POST_COMMENT_ACTIONS.includes(rawAction as (typeof ALLOWED_POST_COMMENT_ACTIONS)[number])) {
      if (reportType !== 'REPORT') {
        return privateJson({ success: false, message: 'Tindakan ini hanya berlaku untuk laporan komentar postingan' }, { status: 400 })
      }
      const result = await db.$transaction(async (tx) => {
        await assertModeratorInTransaction(tx, currentUser.id)
        const report = await tx.report.findUnique({
          where: { id },
          select: { id: true, targetId: true, targetType: true, reason: true, status: true },
        })
        if (!report || report.targetType !== 'POST_COMMENT') return { notFound: true as const }
        if (report.status !== 'PENDING' && report.status !== 'REVIEWED') return { conflict: true as const }
        const comment = await tx.postComment.findUnique({
          where: { id: report.targetId },
          select: { id: true },
        })
        if (!comment) return { notFound: true as const }
        await tx.postComment.delete({ where: { id: comment.id } })
        const finalized = await tx.report.updateMany({
            where: { id: report.id, status: { in: ['PENDING', 'REVIEWED'] } },
            data: { status: 'RESOLVED', resolvedBy: currentUser.id, resolvedAt: new Date() },
          })
          if (finalized.count !== 1) throw new Error('REPORT_ALREADY_FINALIZED')
        await tx.auditLog.create({
          data: {
            userId: currentUser.id,
            action: 'DELETE_POST_COMMENT',
            targetId: comment.id,
            targetType: 'POST_COMMENT',
            details: { reportId: report.id, reason: report.reason },
          },
        })
        return { notFound: false as const }
      })
      if (result.notFound) return privateJson({ success: false, message: 'Laporan atau komentar postingan tidak ditemukan' }, { status: 404 })
      if ('conflict' in result) return privateJson({ success: false, message: 'Laporan sudah diproses oleh moderator lain. Muat ulang daftar laporan.' }, { status: 409 })
      return privateJson({ success: true, message: 'Komentar postingan dihapus dan tindakan tercatat di audit log.' })
    }

    // MODERASI KOMENTAR: SEMBUNYIKAN / TAMPILKAN
    if (rawAction) {
      if (
        !ALLOWED_COMMENT_ACTIONS.includes(
          rawAction as CommentActionInput
        )
      ) {
        return privateJson(
          {
            success: false,
            message: 'Tindakan moderasi tidak valid',
          },
          { status: 400 }
        )
      }

      if (reportType !== 'COMMENT_REPORT') {
        return privateJson(
          {
            success: false,
            message:
              'Tindakan ini hanya berlaku untuk laporan komentar',
          },
          { status: 400 }
        )
      }

      const action =
        rawAction as CommentActionInput

      const result = await db.$transaction(
        async (tx) => {
          await assertModeratorInTransaction(tx, currentUser.id)
          const report =
            await tx.commentReport.findUnique({
              where: {
                id,
              },
              select: {
                id: true,
                commentId: true,
                reason: true,
                status: true,
              },
            })

          if (!report) {
            return { notFound: true as const }
          }
          if (report.status !== 'PENDING' && report.status !== 'REVIEWED') return { conflict: true as const }

          const comment =
            await tx.comment.findUnique({
              where: {
                id: report.commentId,
              },
              select: {
                id: true,
                isHidden: true,
              },
            })

          if (!comment) {
            return {
              commentNotFound: true as const,
            }
          }

          const shouldHide =
            action === 'HIDE_COMMENT'

          if (comment.isHidden === shouldHide) {
            const finalized = await tx.commentReport.updateMany({
              where: { id: report.id, status: { in: ['PENDING', 'REVIEWED'] } },
              data: { status: 'RESOLVED' },
            })
            if (finalized.count !== 1) throw new Error('REPORT_ALREADY_FINALIZED')
            return {
              notFound: false as const,
              unchanged: true as const,
              isHidden: comment.isHidden,
            }
          }

          const updatedComment =
            await tx.comment.update({
              where: {
                id: comment.id,
              },
              data: {
                isHidden: shouldHide,
              },
              select: {
                id: true,
                isHidden: true,
              },
            })

          await tx.auditLog.create({
            data: {
              userId: currentUser.id,
              action,
              targetId: comment.id,
              targetType: 'COMMENT',
              details: {
                reportId: report.id,
                reportType: 'COMMENT_REPORT',
                previousIsHidden: comment.isHidden,
                newIsHidden: updatedComment.isHidden,
                reason: report.reason,
              },
            },
          })
          const finalized = await tx.commentReport.updateMany({
              where: { id: report.id, status: { in: ['PENDING', 'REVIEWED'] } },
              data: { status: 'RESOLVED' },
            })
            if (finalized.count !== 1) throw new Error('REPORT_ALREADY_FINALIZED')

          return {
            notFound: false as const,
            unchanged: false as const,
            isHidden: updatedComment.isHidden,
          }
        }
      )

      if (result.notFound) {
        return privateJson(
          {
            success: false,
            message: 'Laporan tidak ditemukan',
          },
          { status: 404 }
        )
      }

      if ('commentNotFound' in result) {
        return privateJson(
          {
            success: false,
            message: 'Komentar tidak ditemukan',
          },
          { status: 404 }
        )
      }
      if ('conflict' in result) {
        return privateJson({ success: false, message: 'Laporan sudah diproses oleh moderator lain. Muat ulang daftar laporan.' }, { status: 409 })
      }

      return privateJson({
        success: true,
        unchanged: result.unchanged,
        isHidden: result.isHidden,
        message: result.unchanged
          ? 'Status komentar sudah sesuai'
          : result.isHidden
            ? 'Komentar berhasil disembunyikan'
            : 'Komentar berhasil ditampilkan kembali',
      })
    }

    // PEMBARUAN STATUS LAPORAN
    const rawStatus =
      typeof payload?.status === 'string'
        ? payload.status.trim().toUpperCase()
        : ''

    if (
      !ALLOWED_TARGET_STATUSES.includes(
        rawStatus as TargetStatusInput
      )
    ) {
      return privateJson(
        {
          success: false,
          message:
            'Status harus REVIEWED, RESOLVED, atau REJECTED',
        },
        { status: 400 }
      )
    }

    const status =
      rawStatus as TargetStatusInput

    const now = new Date()

    const isFinalStatus =
      FINAL_RESOLUTION_STATUSES.includes(
        status as (typeof FINAL_RESOLUTION_STATUSES)[number]
      )

    const result = await db.$transaction(
      async (tx) => {
        await assertModeratorInTransaction(tx, currentUser.id)
        if (reportType === 'REPORT') {
          const existingReport =
            await tx.report.findUnique({
              where: {
                id,
              },
              select: {
                id: true,
                status: true,
                targetId: true,
                targetType: true,
                reason: true,
              },
            })

          if (!existingReport) {
            return { notFound: true as const }
          }

          if (existingReport.status === 'RESOLVED' || existingReport.status === 'REJECTED') {
            return { conflict: true as const }
          }
          if (existingReport.status === status) {
            return { conflict: true as const }
          }
          if (existingReport.status === 'PENDING' && status === 'REVIEWED' || existingReport.status === 'REVIEWED' && (status === 'RESOLVED' || status === 'REJECTED') || existingReport.status === 'PENDING' && (status === 'RESOLVED' || status === 'REJECTED')) {
            // Allowed forward-only transition.
          } else {
            return { conflict: true as const }
          }

          const changed = await tx.report.updateMany({
            where: { id, status: existingReport.status },
            data: {
              status,
              resolvedBy: isFinalStatus ? currentUser.id : null,
              resolvedAt: isFinalStatus ? now : null,
            },
          })
          if (changed.count !== 1) return { conflict: true as const }
          const updatedReport = await tx.report.findUniqueOrThrow({ where: { id } })

          await tx.auditLog.create({
            data: {
              userId: currentUser.id,
              action: `MODERATE_REPORT_${status}`,
              targetId: existingReport.targetId,
              targetType: existingReport.targetType,
              details: {
                reportId: existingReport.id,
                reportType: 'REPORT',
                previousStatus: existingReport.status,
                newStatus: status,
                reason: existingReport.reason,
              },
            },
          })

          return {
            notFound: false as const,
            report: {
              id: updatedReport.id,
              reportType: 'REPORT' as const,
              status: updatedReport.status,
              resolvedBy: updatedReport.resolvedBy,
              resolvedAt: updatedReport.resolvedAt,
              targetId: updatedReport.targetId,
              targetType: updatedReport.targetType,
            },
          }
        }

        const existingCommentReport =
          await tx.commentReport.findUnique({
            where: {
              id,
            },
            select: {
              id: true,
              commentId: true,
              status: true,
              reason: true,
            },
          })

        if (!existingCommentReport) {
          return {
            notFound: true as const,
          }
        }

        if (existingCommentReport.status === 'RESOLVED' || existingCommentReport.status === 'REJECTED' || existingCommentReport.status === status) {
          return { conflict: true as const }
        }
        const allowedTransition =
          existingCommentReport.status === 'PENDING' &&
            (status === 'REVIEWED' || status === 'RESOLVED' || status === 'REJECTED') ||
          existingCommentReport.status === 'REVIEWED' &&
            (status === 'RESOLVED' || status === 'REJECTED')
        if (!allowedTransition) return { conflict: true as const }

        const changed = await tx.commentReport.updateMany({
          where: { id, status: existingCommentReport.status },
          data: { status },
        })
        if (changed.count !== 1) return { conflict: true as const }
        const updatedCommentReport = await tx.commentReport.findUniqueOrThrow({ where: { id } })

        await tx.auditLog.create({
          data: {
            userId: currentUser.id,
            action: `MODERATE_COMMENT_REPORT_${status}`,
            targetId: existingCommentReport.commentId,
            targetType: 'COMMENT',
            details: {
              reportId: existingCommentReport.id,
              reportType: 'COMMENT_REPORT',
              previousStatus:
                existingCommentReport.status,
              newStatus: status,
              reason: existingCommentReport.reason,
            },
          },
        })

        return {
          notFound: false as const,
          report: {
            id: updatedCommentReport.id,
            reportType: 'COMMENT_REPORT' as const,
            status: updatedCommentReport.status,
            resolvedBy: null,
            resolvedAt: null,
            targetId:
              existingCommentReport.commentId,
            targetType: 'COMMENT',
          },
        }
      }
    )

    if (result.notFound) {
      return privateJson({ success: false, message: 'Laporan tidak ditemukan' }, { status: 404 })
    }
    if ('conflict' in result) {
      return privateJson({ success: false, message: 'Status laporan sudah berubah atau sudah final. Muat ulang daftar laporan.' }, { status: 409 })
    }

    return privateJson({
      success: true,
      message: 'Status laporan berhasil diperbarui',
      report: result.report,
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'MODERATOR_ACCESS_REVOKED') {
      return privateJson({ success: false, message: 'Izin moderasi sudah tidak tersedia.' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'REPORT_ALREADY_FINALIZED') {
      return privateJson({ success: false, message: 'Laporan sudah diproses oleh moderator lain. Muat ulang daftar laporan.' }, { status: 409 })
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return privateJson({ success: false, message: 'Data laporan berubah bersamaan. Muat ulang lalu coba lagi.' }, { status: 409 })
    }
    console.error(
      'MODERATOR REPORTS PATCH ERROR:',
      error
    )

    return privateJson(
      {
        success: false,
        message: 'Gagal memproses tindakan moderasi',
      },
      { status: 500 }
    )
  }
  })
}
