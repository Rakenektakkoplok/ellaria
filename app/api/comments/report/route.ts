import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { isActiveUser } from '@/lib/users/is-active-user'
import { z } from 'zod'
import { findAccessibleComment } from '@/lib/comments/access'

const schema = z.object({
  commentId: z.string().min(1),
  reason: z.string().min(3).max(500),
})

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        {
          success: false,
          message: 'Silakan login terlebih dahulu',
        },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id))) {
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
      [session.user.role, ...(session.user.roles ?? [])]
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

    const existingReport = await prisma.commentReport.findFirst({
      where: {
        commentId: data.commentId,
        userId: session.user.id,
        status: 'PENDING',
      },
    })

    if (existingReport) {
      return NextResponse.json(
        {
          success: false,
          message: 'Kamu sudah melaporkan komentar ini',
        },
        { status: 409 }
      )
    }

    const report = await prisma.commentReport.create({
      data: {
        commentId: data.commentId,
        userId: session.user.id,
        reason: data.reason,
        status: 'PENDING',
      },
    })

    return NextResponse.json(
      {
        success: true,
        message: 'Komentar berhasil dilaporkan',
        reportId: report.id,
      },
      { status: 201 }
    )
  } catch (error) {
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
}
