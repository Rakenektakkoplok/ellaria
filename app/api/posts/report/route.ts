
import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActivePostUser } from '@/lib/posts/ensure-active-user'

const reportSchema = z.object({
  targetType: z.enum(['POST', 'POST_COMMENT']),
  targetId: z.string().cuid(),
  reason: z.enum([
    'SPAM',
    'HARASSMENT',
    'HATE',
    'INAPPROPRIATE',
    'COPYRIGHT',
    'MISINFORMATION',
    'OTHER',
  ]),
  details: z.string().trim().max(1000).optional(),
})

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu' },
        { status: 401 }
      )
    }

    if (!(await isActivePostUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat mengirim laporan.' },
        { status: 403 }
      )
    }

    let body: unknown

    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format laporan tidak valid' },
        { status: 400 }
      )
    }

    const data = reportSchema.parse(body)

    const reportResult = await db.$transaction(async (tx) => {
      const targetExists = data.targetType === 'POST'
        ? await tx.post.findUnique({ where: { id: data.targetId }, select: { id: true, userId: true } })
        : await tx.postComment.findUnique({ where: { id: data.targetId }, select: { id: true, userId: true } })

      if (!targetExists) return { missing: true as const }
      if (targetExists.userId === session.user.id) return { self: true as const }

      const existing = await tx.report.findFirst({
        where: {
          userId: session.user.id,
          targetId: data.targetId,
          targetType: data.targetType,
          status: 'PENDING',
        },
        select: { id: true },
      })

      if (existing) return { duplicate: true as const }

      const created = await tx.report.create({
        data: {
          userId: session.user.id,
          targetId: data.targetId,
          targetType: data.targetType,
          reason: data.reason,
          details: data.details?.trim() || null,
          status: 'PENDING',
        },
      })
      return { report: created }
    }, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    })

    if ('missing' in reportResult) {
      return NextResponse.json(
        { success: false, message: data.targetType === 'POST' ? 'Postingan tidak ditemukan' : 'Komentar tidak ditemukan' },
        { status: 404 }
      )
    }

    if ('self' in reportResult) {
      return NextResponse.json(
        { success: false, message: 'Kamu tidak dapat melaporkan konten milik sendiri.' },
        { status: 400 }
      )
    }

    if ('duplicate' in reportResult) {
      return NextResponse.json(
        { success: false, message: 'Kamu sudah melaporkan konten ini' },
        { status: 409 }
      )
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Laporan berhasil dikirim',
        reportId: reportResult.report.id,
      },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      return NextResponse.json(
        { success: false, message: 'Laporan sedang diproses. Periksa kembali sebelum mencoba lagi.' },
        { status: 409 }
      )
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, message: 'Data laporan tidak valid' },
        { status: 400 }
      )
    }

    console.error('CREATE POST REPORT ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal mengirim laporan' },
      { status: 500 }
    )
  }
  })
}
