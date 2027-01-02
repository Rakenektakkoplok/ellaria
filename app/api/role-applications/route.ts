import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { Role } from '@prisma/client'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

const schema = z.object({
  requestedRole: z.enum(['CREATOR', 'TRANSLATOR']),
  motivation: z.string().trim().min(40).max(3000),
  experience: z.string().trim().max(3000).optional().default(''),
  portfolioUrl: z.string().trim().url().max(2048).optional().or(z.literal('')),
  languages: z.array(z.string().trim().min(2).max(60)).max(12).optional().default([]),
})

const privateHeaders = { 'Cache-Control': 'private, no-store, max-age=0' }

async function currentRoles(userId: string, db: import('@prisma/client').PrismaClient) {
  if (!(await isActiveUser(userId, db))) return null
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { role: true, userRoles: { select: { role: true } } },
  })
  if (!user) return null
  return new Set([user.role, ...user.userRoles.map((item) => item.role)])
}

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json({ success: false, message: 'Akun tidak tersedia atau dibatasi.' }, { status: 403, headers: privateHeaders })
    }

    const applications = await db.roleApplication.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, requestedRole: true, motivation: true, experience: true, portfolioUrl: true, languages: true, status: true, reviewNote: true, reviewedAt: true, createdAt: true },
    })
    return NextResponse.json({ success: true, data: applications }, { headers: privateHeaders })
  } catch (error) {
    console.error('ROLE_APPLICATION_GET:', error)
    return NextResponse.json({ success: false, message: 'Gagal memuat riwayat pengajuan.' }, { status: 500, headers: privateHeaders })
  }
  })
}

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    const roles = await currentRoles(session.user.id, db)
    if (!roles) return NextResponse.json({ success: false, message: 'Akun tidak tersedia atau dibatasi.' }, { status: 403 })

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format pengajuan tidak valid.' }, { status: 400 })
    }
    const parsed = schema.safeParse(body)
    if (!parsed.success) return NextResponse.json({ success: false, message: parsed.error.issues[0]?.message || 'Data pengajuan tidak valid.' }, { status: 400 })
    const data = parsed.data
    const requestedRole = data.requestedRole as Role

    if (roles.has(requestedRole)) return NextResponse.json({ success: false, message: 'Kamu sudah memiliki role tersebut.' }, { status: 409 })
    if (roles.has('ADMIN') || roles.has('FOUNDER')) return NextResponse.json({ success: false, message: 'Akun staf tidak perlu mengajukan role ini.' }, { status: 409 })
    if (requestedRole === 'TRANSLATOR' && data.languages.length === 0) return NextResponse.json({ success: false, message: 'Pilih minimal satu bahasa yang kamu kuasai.' }, { status: 400 })

    const pending = await db.roleApplication.findFirst({
      where: { userId: session.user.id, requestedRole, status: 'PENDING' },
      select: { id: true },
    })
    if (pending) return NextResponse.json({ success: false, message: 'Pengajuan role ini masih sedang diperiksa.' }, { status: 409 })

    const application = await db.roleApplication.create({
      data: {
        userId: session.user.id,
        requestedRole,
        motivation: data.motivation,
        experience: data.experience || null,
        portfolioUrl: data.portfolioUrl || null,
        languages: requestedRole === 'TRANSLATOR' ? data.languages : [],
      },
      select: { id: true, requestedRole: true, status: true, createdAt: true },
    })
    return NextResponse.json({ success: true, message: 'Pengajuan berhasil dikirim ke Founder.', data: application }, { status: 201 })
  } catch (error) {
    console.error('ROLE_APPLICATION_POST:', error)
    return NextResponse.json({ success: false, message: 'Gagal mengirim pengajuan.' }, { status: 500 })
  }
  })
}
