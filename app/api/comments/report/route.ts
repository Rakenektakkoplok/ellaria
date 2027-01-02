import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { z } from 'zod'
import { findAccessibleComment } from '@/lib/comments/access'

const schema = z.object({
  commentId: z.string().min(1),
  reason: z.string().min(3).max(500),
})

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        {
          success: false,
          message: 'Silakan login terlebih dahulu',
        },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat melakukan tindakan ini.' },
        { status: 403 }
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format laporan tidak valid.' }, { status: 400 })
    }
    const data = schema.parse(body)

    const comment = await findAccessibleComment(
      data.commentId,
      session.user.id,
      [session.user.role, ...(session.user.roles ?? [])],
      db,
    )

    if (!comment) {
      return NextResponse.json(
        {
          success: false,
          message: 'Komentar tidak ditemukan',
        },
        { status: 404 }
      )
    }

    if (comment.userId === session.user.id) {
      return NextResponse.json(
        { success: false, message: 'Kamu tidak dapat melaporkan komentar milik sendiri.' },
        { status: 400 }
      )
    }

    const report = await db.$transaction(async (tx) => {
      const existingReport = await tx.commentReport.findFirst({
        where: {
          commentId: data.commentId,
          userId: session.user.id,
          status: 'PENDING',
        },
        select: { id: true },
      })

      if (existingReport) return null

      return tx.commentReport.create({
        data: {
          commentId: data.commentId,
          userId: session.user.id,
          reason: data.reason,
          status: 'PENDING',
        },
      })
    }, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    })

    if (!report) {
      return NextResponse.json(
        { success: false, message: 'Kamu sudah melaporkan komentar ini' },
        { status: 409 }
      )
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Komentar berhasil dilaporkan',
        reportId: report.id,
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
        {
          success: false,
          message: 'Data laporan tidak valid',
        },
        { status: 400 }
      )
    }

    console.error('COMMENT REPORT ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengirim laporan',
      },
      { status: 500 }
    )
  }
  })
}
