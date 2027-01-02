import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

async function requireFounder(db: import('@prisma/client').PrismaClient) {
  const session = await getServerSession(createAuthOptions(db))

  if (!session?.user?.id) {
    return { ok: false as const, status: 401, message: 'Silakan login terlebih dahulu.' }
  }

  if (!(await isActiveUser(session.user.id, db))) {
    return { ok: false as const, status: 403, message: 'Akses ditolak.' }
  }

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      role: true,
      isBanned: true,
      userRoles: { select: { role: true } },
    },
  })

  if (!user || user.isBanned) {
    return { ok: false as const, status: 403, message: 'Akses ditolak.' }
  }

  const roles = new Set([user.role, ...user.userRoles.map((item) => item.role)])
  if (!roles.has('FOUNDER')) {
    return { ok: false as const, status: 403, message: 'Khusus Founder.' }
  }

  return { ok: true as const, userId: session.user.id }
}

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const auth = await requireFounder(db)
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, message: auth.message },
        { status: auth.status },
      )
    }

    const { searchParams } = new URL(req.url)
    const requestedStatus = (searchParams.get('status') || 'PENDING').toUpperCase()
    const allowedStatuses = ['PENDING', 'APPROVED', 'REJECTED']
    const status = allowedStatuses.includes(requestedStatus) ? requestedStatus : 'PENDING'

    const applications = await db.$queryRaw<
      Array<{
        id: string
        userId: string
        username: string
        email: string
        avatar: string | null
        motivation: string
        experience: string | null
        availability: string
        status: string
        reviewerId: string | null
        reviewedAt: Date | null
        reviewNote: string | null
        createdAt: Date
      }>
    >`
      SELECT
        a."id",
        a."userId",
        u."username",
        u."email",
        u."avatar",
        a."motivation",
        a."experience",
        a."availability",
        a."status",
        a."reviewerId",
        a."reviewedAt",
        a."reviewNote",
        a."createdAt"
      FROM "ModeratorApplication" a
      INNER JOIN "User" u ON u."id" = a."userId"
      WHERE a."status" = ${status}
      ORDER BY a."createdAt" ASC
      LIMIT 100
    `

    return NextResponse.json({ success: true, data: applications }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('FOUNDER_MODERATOR_APPLICATIONS_GET_ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal mengambil daftar pengajuan.' },
      { status: 500 },
    )
  }
  })
}

const reviewSchema = z.object({
  applicationId: z.string().trim().min(1),
  decision: z.enum(['APPROVE', 'REJECT']),
  reviewNote: z.string().trim().max(1000).optional().default(''),
})

export async function PATCH(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const auth = await requireFounder(db)
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, message: auth.message },
        { status: auth.status },
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }
    const parsed = reviewSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, message: parsed.error.issues[0]?.message ?? 'Data tidak valid.' },
        { status: 400 },
      )
    }

    const { applicationId, decision, reviewNote } = parsed.data

    await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: auth.userId },
        select: { isBanned: true, role: true, userRoles: { select: { role: true } } },
      })
      const actorHasFounder = Boolean(
        actor &&
        !actor.isBanned &&
        (actor.role === 'FOUNDER' || actor.userRoles.some((item) => item.role === 'FOUNDER'))
      )
      if (!actorHasFounder) throw new Error('FOUNDER_ACCESS_REVOKED')

      const rows = await tx.$queryRaw<
        Array<{ id: string; userId: string; status: string }>
      >`
        SELECT "id", "userId", "status"
        FROM "ModeratorApplication"
        WHERE "id" = ${applicationId}
        FOR UPDATE
      `

      const application = rows[0]
      if (!application) throw new Error('APPLICATION_NOT_FOUND')
      if (application.status !== 'PENDING') throw new Error('APPLICATION_ALREADY_REVIEWED')
      if (application.userId === auth.userId) throw new Error('CANNOT_REVIEW_OWN_APPLICATION')

      if (decision === 'APPROVE') {
        const targetRows = await tx.$queryRaw<
          Array<{ id: string; role: string; isBanned: boolean }>
        >`
          SELECT "id", "role"::text AS "role", "isBanned"
          FROM "User"
          WHERE "id" = ${application.userId}
          FOR UPDATE
        `

        const target = targetRows[0]
        if (!target) throw new Error('APPLICANT_NOT_FOUND')
        if (target.isBanned) throw new Error('APPLICANT_BANNED')

        await tx.$executeRaw`
          INSERT INTO "UserRole" ("id", "userId", "role", "createdAt")
          VALUES (${crypto.randomUUID()}, ${application.userId}, 'MODERATOR'::"Role", CURRENT_TIMESTAMP)
          ON CONFLICT ("userId", "role") DO NOTHING
        `

        if (target.role === 'USER') {
          await tx.$executeRaw`
            UPDATE "User"
            SET "role" = 'MODERATOR'::"Role", "updatedAt" = CURRENT_TIMESTAMP
            WHERE "id" = ${application.userId}
          `
        }
      }

      await tx.$executeRaw`
        UPDATE "ModeratorApplication"
        SET
          "status" = ${decision === 'APPROVE' ? 'APPROVED' : 'REJECTED'},
          "reviewerId" = ${auth.userId},
          "reviewedAt" = CURRENT_TIMESTAMP,
          "reviewNote" = ${reviewNote || null},
          "updatedAt" = CURRENT_TIMESTAMP
        WHERE "id" = ${applicationId}
          AND "status" = 'PENDING'
      `

      await tx.auditLog.create({
        data: {
          userId: auth.userId,
          action: decision === 'APPROVE'
            ? 'MODERATOR_APPLICATION_APPROVED'
            : 'MODERATOR_APPLICATION_REJECTED',
          targetType: 'USER',
          targetId: application.userId,
          details: {
            applicationId,
            role: 'MODERATOR',
            reviewNote: reviewNote || null,
          },
        },
      })
    }, { isolationLevel: 'Serializable' })

    return NextResponse.json({
      success: true,
      message: decision === 'APPROVE'
        ? 'Pengajuan disetujui. Role Moderator sudah diberikan.'
        : 'Pengajuan ditolak.',
    })
  } catch (error) {
    const code = error instanceof Error ? error.message : ''
    if (code === 'FOUNDER_ACCESS_REVOKED') {
      return NextResponse.json({ success: false, message: 'Izin Founder sudah tidak tersedia.' }, { status: 403 })
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return NextResponse.json({ success: false, message: 'Data pengajuan berubah. Muat ulang lalu coba lagi.' }, { status: 409 })
    }

    if (code === 'APPLICATION_NOT_FOUND' || code === 'APPLICANT_NOT_FOUND') {
      return NextResponse.json({ success: false, message: 'Pengajuan atau akun pemohon tidak ditemukan.' }, { status: 404 })
    }
    if (code === 'APPLICATION_ALREADY_REVIEWED') {
      return NextResponse.json({ success: false, message: 'Pengajuan ini sudah pernah diproses.' }, { status: 409 })
    }
    if (code === 'CANNOT_REVIEW_OWN_APPLICATION') {
      return NextResponse.json({ success: false, message: 'Founder tidak dapat memproses pengajuan miliknya sendiri.' }, { status: 403 })
    }
    if (code === 'APPLICANT_BANNED') {
      return NextResponse.json({ success: false, message: 'Akun pemohon sedang diblokir.' }, { status: 409 })
    }

    console.error('FOUNDER_MODERATOR_APPLICATIONS_PATCH_ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal memproses pengajuan.' },
      { status: 500 },
    )
  }
  })
}
