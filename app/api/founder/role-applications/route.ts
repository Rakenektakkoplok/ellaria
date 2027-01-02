import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { Role } from '@prisma/client'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

const privateHeaders = { 'Cache-Control': 'private, no-store, max-age=0' }

async function requireFounder(db: import('@prisma/client').PrismaClient) {
  const session = await getServerSession(createAuthOptions(db))
  if (!session?.user?.id) return { ok: false as const, status: 401, message: 'Silakan login.' }
  if (!(await isActiveUser(session.user.id, db))) return { ok: false as const, status: 403, message: 'Akses ditolak.' }
  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, userRoles: { select: { role: true } } },
  })
  if (!user) return { ok: false as const, status: 403, message: 'Akses ditolak.' }
  const roles = new Set([user.role, ...user.userRoles.map((item) => item.role)])
  if (!roles.has(Role.FOUNDER)) return { ok: false as const, status: 403, message: 'Khusus Founder.' }
  return { ok: true as const, userId: session.user.id }
}

export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const auth = await requireFounder(db)
    if (!auth.ok) return NextResponse.json({ success: false, message: auth.message }, { status: auth.status, headers: privateHeaders })
    const params = new URL(req.url).searchParams
    const rawStatus = (params.get('status') || 'PENDING').toUpperCase()
    if (!['PENDING', 'APPROVED', 'REJECTED'].includes(rawStatus)) {
      return NextResponse.json({ success: false, message: 'Filter status tidak valid.' }, { status: 400, headers: privateHeaders })
    }
    const rawRole = (params.get('role') || 'ALL').toUpperCase()
    if (!['ALL', 'CREATOR', 'TRANSLATOR'].includes(rawRole)) {
      return NextResponse.json({ success: false, message: 'Filter role tidak valid.' }, { status: 400, headers: privateHeaders })
    }
    const rawPage = Number(params.get('page') || '1')
    if (!Number.isInteger(rawPage) || rawPage < 1 || rawPage > 100000) {
      return NextResponse.json({ success: false, message: 'Nomor halaman tidak valid.' }, { status: 400, headers: privateHeaders })
    }
    const pageSize = 50
    const where = {
      status: rawStatus as 'PENDING' | 'APPROVED' | 'REJECTED',
      ...(rawRole !== 'ALL' ? { requestedRole: rawRole as Role } : {}),
    }
    const [total, data] = await db.$transaction([
      db.roleApplication.count({ where }),
      db.roleApplication.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        skip: (rawPage - 1) * pageSize,
        take: pageSize,
        include: { user: { select: { id: true, username: true, displayName: true, email: true, avatar: true, isBanned: true } } },
      }),
    ])
    const totalPages = Math.max(1, Math.ceil(total / pageSize))
    if (rawPage > totalPages) {
      return NextResponse.json({ success: false, message: 'Halaman tidak tersedia.', total, page: rawPage, totalPages }, { status: 400, headers: privateHeaders })
    }
    return NextResponse.json({ success: true, data, total, page: rawPage, pageSize, totalPages }, { headers: privateHeaders })
  } catch (error) {
    console.error('FOUNDER_ROLE_APPLICATIONS_GET:', error)
    return NextResponse.json({ success: false, message: 'Gagal memuat pengajuan.' }, { status: 500, headers: privateHeaders })
  }
}

const reviewSchema = z.object({
  applicationId: z.string().trim().min(1),
  decision: z.enum(['APPROVE', 'REJECT']),
  reviewNote: z.string().trim().max(1000).optional().default(''),
  })
})

export async function PATCH(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const auth = await requireFounder(db)
    if (!auth.ok) return NextResponse.json({ success: false, message: auth.message }, { status: auth.status, headers: privateHeaders })
    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format keputusan tidak valid.' }, { status: 400, headers: privateHeaders })
    }
    const parsed = reviewSchema.safeParse(body)
    if (!parsed.success) return NextResponse.json({ success: false, message: parsed.error.issues[0]?.message || 'Data keputusan tidak valid.' }, { status: 400, headers: privateHeaders })
    const { applicationId, decision, reviewNote } = parsed.data

    await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: auth.userId },
        select: { isBanned: true, role: true, userRoles: { select: { role: true } } },
      })
      const actorHasFounder = Boolean(
        actor &&
        !actor.isBanned &&
        (actor.role === Role.FOUNDER || actor.userRoles.some((item) => item.role === Role.FOUNDER))
      )
      if (!actorHasFounder) throw new Error('FOUNDER_ACCESS_REVOKED')

      const application = await tx.roleApplication.findUnique({
        where: { id: applicationId },
        include: { user: { select: { id: true, username: true, displayName: true, isBanned: true } } },
      })
      if (!application) throw new Error('APPLICATION_NOT_FOUND')
      if (application.status !== 'PENDING') throw new Error('APPLICATION_ALREADY_REVIEWED')
      if (application.userId === auth.userId) throw new Error('CANNOT_REVIEW_OWN_APPLICATION')
      if (application.user.isBanned) throw new Error('APPLICANT_BANNED')

      const updated = await tx.roleApplication.updateMany({
        where: { id: applicationId, status: 'PENDING' },
        data: { status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED', reviewerId: auth.userId, reviewedAt: new Date(), reviewNote: reviewNote || null },
      })
      if (updated.count !== 1) throw new Error('APPLICATION_ALREADY_REVIEWED')

      if (decision === 'APPROVE') {
        const role = application.requestedRole
        await tx.userRole.upsert({
          where: { userId_role: { userId: application.userId, role } },
          create: { userId: application.userId, role },
          update: {},
        })
        const current = await tx.user.findUnique({ where: { id: application.userId }, select: { role: true } })
        if (current?.role === Role.USER) await tx.user.update({ where: { id: application.userId }, data: { role } })

        if (role === Role.CREATOR) {
          await tx.creatorProfile.upsert({
            where: { userId: application.userId },
            create: { userId: application.userId, displayName: application.user.displayName || application.user.username, bio: application.experience || null },
            update: {},
          })
        } else if (role === Role.TRANSLATOR) {
          await tx.translatorProfile.upsert({
            where: { userId: application.userId },
            create: { userId: application.userId, displayName: application.user.displayName || application.user.username, bio: application.experience || null, languages: application.languages },
            update: { languages: application.languages },
          })
        }
        await tx.auditLog.create({
          data: { userId: auth.userId, action: 'ROLE_APPLICATION_APPROVED', targetType: 'USER', targetId: application.userId, details: { applicationId, role } },
        })
      } else {
        await tx.auditLog.create({
          data: { userId: auth.userId, action: 'ROLE_APPLICATION_REJECTED', targetType: 'USER', targetId: application.userId, details: { applicationId, role: application.requestedRole, reviewNote: reviewNote || null } },
        })
      }
    })
    return NextResponse.json({ success: true, message: decision === 'APPROVE' ? 'Pengajuan disetujui dan role sudah diberikan.' : 'Pengajuan ditolak.' }, { headers: privateHeaders })
  } catch (error) {
    const code = error instanceof Error ? error.message : ''
    if (code === 'FOUNDER_ACCESS_REVOKED') return NextResponse.json({ success: false, message: 'Izin Founder sudah tidak tersedia.' }, { status: 403, headers: privateHeaders })
    if (code === 'APPLICATION_NOT_FOUND') return NextResponse.json({ success: false, message: 'Pengajuan tidak ditemukan.' }, { status: 404, headers: privateHeaders })
    if (code === 'APPLICATION_ALREADY_REVIEWED') return NextResponse.json({ success: false, message: 'Pengajuan sudah diproses.' }, { status: 409, headers: privateHeaders })
    if (code === 'CANNOT_REVIEW_OWN_APPLICATION') return NextResponse.json({ success: false, message: 'Tidak dapat memproses pengajuan sendiri.' }, { status: 403, headers: privateHeaders })
    if (code === 'APPLICANT_BANNED') return NextResponse.json({ success: false, message: 'Akun pemohon sedang dibatasi.' }, { status: 409, headers: privateHeaders })
    console.error('FOUNDER_ROLE_APPLICATIONS_PATCH:', error)
    return NextResponse.json({ success: false, message: 'Gagal memproses pengajuan.' }, { status: 500, headers: privateHeaders })
  }
  })
}
