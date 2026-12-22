import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { Role } from '@prisma/client'

export const dynamic = 'force-dynamic'

async function requireFounder() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return { ok: false as const, status: 401, message: 'Silakan login.' }
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, isBanned: true, userRoles: { select: { role: true } } },
  })
  if (!user || user.isBanned) return { ok: false as const, status: 403, message: 'Akses ditolak.' }
  const roles = new Set([user.role, ...user.userRoles.map((item) => item.role)])
  if (!roles.has(Role.FOUNDER)) return { ok: false as const, status: 403, message: 'Khusus Founder.' }
  return { ok: true as const, userId: session.user.id }
}

export async function GET(req: Request) {
  try {
    const auth = await requireFounder()
    if (!auth.ok) return NextResponse.json({ success: false, message: auth.message }, { status: auth.status })
    const params = new URL(req.url).searchParams
    const status = ['PENDING', 'APPROVED', 'REJECTED'].includes((params.get('status') || 'PENDING').toUpperCase())
      ? (params.get('status') || 'PENDING').toUpperCase()
      : 'PENDING'
    const role = params.get('role')
    const where = {
      status,
      ...(role === 'CREATOR' || role === 'TRANSLATOR' ? { requestedRole: role as Role } : {}),
    }
    const data = await prisma.roleApplication.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      take: 100,
      include: { user: { select: { id: true, username: true, displayName: true, email: true, avatar: true, isBanned: true } } },
    })
    return NextResponse.json({ success: true, data }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('FOUNDER_ROLE_APPLICATIONS_GET:', error)
    return NextResponse.json({ success: false, message: 'Gagal memuat pengajuan.' }, { status: 500 })
  }
}

const reviewSchema = z.object({
  applicationId: z.string().min(1),
  decision: z.enum(['APPROVE', 'REJECT']),
  reviewNote: z.string().trim().max(1000).optional().default(''),
})

export async function PATCH(req: Request) {
  try {
    const auth = await requireFounder()
    if (!auth.ok) return NextResponse.json({ success: false, message: auth.message }, { status: auth.status })
    const parsed = reviewSchema.safeParse(await req.json())
    if (!parsed.success) return NextResponse.json({ success: false, message: 'Data keputusan tidak valid.' }, { status: 400 })
    const { applicationId, decision, reviewNote } = parsed.data

    await prisma.$transaction(async (tx) => {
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
        if (current?.role === Role.USER) {
          await tx.user.update({ where: { id: application.userId }, data: { role } })
        }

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

    return NextResponse.json({ success: true, message: decision === 'APPROVE' ? 'Pengajuan disetujui dan role sudah diberikan.' : 'Pengajuan ditolak.' })
  } catch (error) {
    const code = error instanceof Error ? error.message : ''
    if (code === 'APPLICATION_NOT_FOUND') return NextResponse.json({ success: false, message: 'Pengajuan tidak ditemukan.' }, { status: 404 })
    if (code === 'APPLICATION_ALREADY_REVIEWED') return NextResponse.json({ success: false, message: 'Pengajuan sudah diproses.' }, { status: 409 })
    if (code === 'CANNOT_REVIEW_OWN_APPLICATION') return NextResponse.json({ success: false, message: 'Tidak dapat memproses pengajuan sendiri.' }, { status: 403 })
    if (code === 'APPLICANT_BANNED') return NextResponse.json({ success: false, message: 'Akun pemohon sedang dibatasi.' }, { status: 409 })
    console.error('FOUNDER_ROLE_APPLICATIONS_PATCH:', error)
    return NextResponse.json({ success: false, message: 'Gagal memproses pengajuan.' }, { status: 500 })
  }
}
