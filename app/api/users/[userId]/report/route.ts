import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

type Context = { params: Promise<{ userId: string }> }

const schema = z.object({
  reason: z.enum(['IMPERSONATION', 'HARASSMENT', 'SCAM', 'SPAM', 'INAPPROPRIATE', 'OTHER']),
  details: z.string().trim().max(1000).optional(),
})

export async function POST(req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    const reporterId = session?.user?.id

    if (!reporterId) {
      return NextResponse.json({ success: false, message: 'Silakan login terlebih dahulu.' }, { status: 401 })
    }

    if (!(await isActiveUser(reporterId))) {
      return NextResponse.json({ success: false, message: 'Akun tidak dapat mengirim laporan.' }, { status: 403 })
    }

    const { userId: targetId } = await params
    if (!targetId || targetId === reporterId) {
      return NextResponse.json({ success: false, message: 'Akun tidak valid untuk dilaporkan.' }, { status: 400 })
    }

    let payload: unknown
    try {
      payload = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format data laporan tidak valid.' },
        { status: 400 }
      )
    }

    const data = schema.parse(payload)
    const target = await db.user.findUnique({
      where: { id: targetId },
      select: { id: true },
    })

    if (!target) {
      return NextResponse.json({ success: false, message: 'Akun tidak ditemukan.' }, { status: 404 })
    }

    const reportResult = await db.$transaction(async (tx) => {
      const currentTarget = await tx.user.findUnique({
        where: { id: targetId },
        select: { id: true },
      })
      if (!currentTarget) return { missing: true as const }

      const existing = await tx.report.findFirst({
        where: {
          userId: reporterId,
          targetId: currentTarget.id,
          targetType: 'USER',
          status: 'PENDING',
        },
        select: { id: true },
      })

      if (existing) return { duplicate: true as const }

      const created = await tx.report.create({
        data: {
          userId: reporterId,
          targetId,
          targetType: 'USER',
          reason: data.reason,
          details: data.details || null,
          status: 'PENDING',
        },
        select: { id: true },
      })
      return { report: created }
    }, {
      isolationLevel: 'Serializable',
    })

    if ('missing' in reportResult) {
      return NextResponse.json({ success: false, message: 'Akun tidak ditemukan.' }, { status: 404 })
    }
    if ('duplicate' in reportResult) {
      return NextResponse.json({ success: false, message: 'Laporan akun ini masih dalam peninjauan.' }, { status: 409 })
    }

    return NextResponse.json({ success: true, message: 'Laporan akun berhasil dikirim.', reportId: reportResult.report.id }, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ success: false, message: 'Data laporan tidak valid.' }, { status: 400 })
    }

    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return NextResponse.json({ success: false, message: 'Laporan akun ini sedang diproses. Periksa kembali daftar laporan sebelum mencoba lagi.' }, { status: 409 })
    }

    console.error('CREATE USER REPORT ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal mengirim laporan akun.' }, { status: 500 })
  }
  })
}
