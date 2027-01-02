import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { z } from 'zod'

const schema = z.object({
  seriesId: z.string().min(1),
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
        { success: false, message: 'Akun tidak dapat mengirim laporan.' },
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

    const series = await db.series.findFirst({
      where: {
        id: data.seriesId,
        published: true,
      },
      select: {
        id: true,
      },
    })

    if (!series) {
      return NextResponse.json(
        {
          success: false,
          message: 'Karya tidak ditemukan',
        },
        { status: 404 }
      )
    }

    const reportResult = await db.$transaction(async (tx) => {
      const currentSeries = await tx.series.findFirst({
        where: { id: data.seriesId, published: true },
        select: { id: true, ownerId: true, creator: { select: { userId: true } } },
      })
      if (!currentSeries) return { missing: true as const }
      if (
        currentSeries.ownerId === session.user.id ||
        currentSeries.creator?.userId === session.user.id
      ) return { self: true as const }

      const existingReport = await tx.report.findFirst({
        where: {
          targetId: currentSeries.id,
          targetType: 'SERIES',
          userId: session.user.id,
          status: 'PENDING',
        },
        select: { id: true },
      })
      if (existingReport) return { duplicate: true as const }
      const created = await tx.report.create({
        data: {
          userId: session.user.id,
          targetId: currentSeries.id,
          targetType: 'SERIES',
          reason: data.reason,
          status: 'PENDING',
        },
      })
      return { report: created }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })

    if ('missing' in reportResult) {
      return NextResponse.json({ success: false, message: 'Karya tidak ditemukan' }, { status: 404 })
    }
    if ('self' in reportResult) {
      return NextResponse.json(
        { success: false, message: 'Kamu tidak dapat melaporkan karya milik sendiri.' },
        { status: 400 }
      )
    }
    if ('duplicate' in reportResult) {
      return NextResponse.json(
        { success: false, message: 'Kamu sudah melaporkan karya ini' },
        { status: 409 }
      )
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Karya berhasil dilaporkan',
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
        {
          success: false,
          message: 'Data laporan tidak valid',
        },
        { status: 400 }
      )
    }

    console.error('SERIES REPORT ERROR:', error)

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
