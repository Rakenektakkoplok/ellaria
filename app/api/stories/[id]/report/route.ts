import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

type Context = {
  params: Promise<{ id: string }>
}

const reportSchema = z.object({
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

export async function POST(req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    const userId = session?.user?.id

    if (!userId) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu.' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(userId, db))) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak dapat mengirim laporan.' },
        { status: 403 }
      )
    }

    const { id: storyId } = await params
    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, message: 'Format data laporan tidak valid.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    const data = reportSchema.parse(body)

    const reportResult = await db.$transaction(async (tx) => {
      const story = await tx.story.findFirst({
        where: {
          id: storyId,
          isArchived: false,
          expiresAt: { gt: new Date() },
          user: { isBanned: false },
        },
        select: { id: true, userId: true, visibility: true },
      })

      if (!story) return { error: 'NOT_FOUND' as const }
      if (story.userId === userId) return { error: 'SELF' as const }

      const blocked = await tx.userBlock.findFirst({
        where: {
          OR: [
            { blockerId: userId, blockedId: story.userId },
            { blockerId: story.userId, blockedId: userId },
          ],
        },
        select: { id: true },
      })

      if (blocked || story.visibility === 'PRIVATE') {
        return { error: 'NOT_AVAILABLE' as const }
      }

      if (story.visibility === 'FOLLOWERS') {
        const follows = await tx.follow.findUnique({
          where: {
            followerId_followingId: {
              followerId: userId,
              followingId: story.userId,
            },
          },
          select: { id: true },
        })

        if (!follows) return { error: 'FORBIDDEN' as const }
      }

      const existing = await tx.report.findFirst({
        where: {
          userId,
          targetId: story.id,
          targetType: 'STORY',
          status: 'PENDING',
        },
        select: { id: true },
      })
      if (existing) return { error: 'DUPLICATE' as const }

      const created = await tx.report.create({
        data: {
          userId,
          targetId: story.id,
          targetType: 'STORY',
          reason: data.details ? `${data.reason}: ${data.details}` : data.reason,
          status: 'PENDING',
        },
        select: { id: true },
      })

      return { report: created }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })

    if ('error' in reportResult) {
      const responses = {
        NOT_FOUND: { message: 'Story tidak ditemukan atau sudah tidak tersedia.', status: 404 },
        SELF: { message: 'Kamu tidak dapat melaporkan Story sendiri.', status: 400 },
        NOT_AVAILABLE: { message: 'Story tidak tersedia.', status: 404 },
        FORBIDDEN: { message: 'Kamu tidak memiliki akses ke Story ini.', status: 403 },
        DUPLICATE: { message: 'Story ini sudah kamu laporkan dan masih ditinjau.', status: 409 },
      } as const
      const response = responses[reportResult.error as keyof typeof responses]
      if (!response) {
        return NextResponse.json(
          { success: false, message: 'Gagal memproses laporan Story.' },
          { status: 500 }
        )
      }
      return NextResponse.json(
        { success: false, message: response.message },
        { status: response.status }
      )
    }

    const report = reportResult.report

    if (!report) {
      return NextResponse.json(
        { success: false, message: 'Story ini sudah kamu laporkan dan masih ditinjau.' },
        { status: 409 }
      )
    }

    return NextResponse.json(
      { success: true, message: 'Laporan Story berhasil dikirim.', reportId: report.id },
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
        { success: false, message: 'Data laporan tidak valid.' },
        { status: 400 }
      )
    }

    console.error('CREATE STORY REPORT ERROR:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal mengirim laporan Story.' },
      { status: 500 }
    )
  }
  })
}
