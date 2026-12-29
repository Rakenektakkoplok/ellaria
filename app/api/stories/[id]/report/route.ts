import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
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
  try {
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id

    if (!userId) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu.' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(userId))) {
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

    const story = await prisma.story.findFirst({
      where: {
        id: storyId,
        isArchived: false,
        expiresAt: { gt: new Date() },
        user: { isBanned: false },
      },
      select: { id: true, userId: true, visibility: true },
    })

    if (!story) {
      return NextResponse.json(
        { success: false, message: 'Story tidak ditemukan atau sudah tidak tersedia.' },
        { status: 404 }
      )
    }

    if (story.userId === userId) {
      return NextResponse.json(
        { success: false, message: 'Kamu tidak dapat melaporkan Story sendiri.' },
        { status: 400 }
      )
    }

    const blocked = await prisma.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: userId, blockedId: story.userId },
          { blockerId: story.userId, blockedId: userId },
        ],
      },
      select: { id: true },
    })

    if (blocked || story.visibility === 'PRIVATE') {
      return NextResponse.json(
        { success: false, message: 'Story tidak tersedia.' },
        { status: 404 }
      )
    }

    if (story.visibility === 'FOLLOWERS') {
      const follows = await prisma.follow.findUnique({
        where: {
          followerId_followingId: {
            followerId: userId,
            followingId: story.userId,
          },
        },
        select: { id: true },
      })

      if (!follows) {
        return NextResponse.json(
          { success: false, message: 'Kamu tidak memiliki akses ke Story ini.' },
          { status: 403 }
        )
      }
    }

    const report = await prisma.$transaction(async (tx) => {
      const existing = await tx.report.findFirst({
        where: {
          userId,
          targetId: story.id,
          targetType: 'STORY',
          status: 'PENDING',
        },
        select: { id: true },
      })
      if (existing) return null
      return tx.report.create({
        data: {
          userId,
          targetId: story.id,
          targetType: 'STORY',
          reason: data.details ? `${data.reason}: ${data.details}` : data.reason,
          status: 'PENDING',
        },
        select: { id: true },
      })
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })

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
}
