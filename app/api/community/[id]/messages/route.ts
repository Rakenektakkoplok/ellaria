
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'
import { z } from 'zod'

const stickerIds = [
  'hello',
  'thanks',
  'sorry',
  'love',
  'laugh',
  'wow',
  'sad',
  'congrats',
] as const

const messageSchema = z.object({
  content: z.string().max(3000).optional(),
  stickerId: z.enum(stickerIds).optional(),
  replyToId: z.string().optional(),
}).refine(
  data => Boolean(data.content?.trim()) !== Boolean(data.stickerId),
  { message: 'Pesan harus berupa teks atau satu sticker.' }
)

type Params = {
  params: Promise<{
    id: string
  }>
}

const messageUserSelect = {
  id: true,
  displayName: true,
  username: true,
  avatar: true,
  frames: { where: { isActive: true }, select: { frame: { select: { image: true, name: true } } }, take: 1 },
  chatBubbles: { where: { isActive: true }, select: { bubble: { select: { style: true } } }, take: 1 },
  role: true,
  level: true,
}

export async function GET(req: Request, { params }: Params) {
  const routeParams = await params

  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu' },
        { status: 401 }
      )
    }

    const account = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isBanned: true },
    })
    if (!account || account.isBanned) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak tersedia atau dibatasi.' },
        { status: 403 }
      )
    }

    const membership = await prisma.communityMember.findUnique({
      where: {
        communityId_userId: {
          communityId: routeParams.id,
          userId: session.user.id,
        },
      },
    })

    if (!membership) {
      return NextResponse.json(
        { success: false, message: 'Kamu belum bergabung ke komunitas ini' },
        { status: 403 }
      )
    }

    const { searchParams } = new URL(req.url)
    const limit = Math.min(
      Math.max(Number(searchParams.get('limit')) || 50, 1),
      100
    )

    const latestMessages = await prisma.chatMessage.findMany({
      where: { communityId: routeParams.id },
      include: {
        user: { select: messageUserSelect },
        replyTo: {
          include: {
            user: {
              select: {
                id: true,
                displayName: true,
                username: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    })

    const messages = latestMessages.reverse()

    return NextResponse.json({ success: true, messages })
  } catch (error) {
    console.error('GET COMMUNITY MESSAGES ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal mengambil pesan' },
      { status: 500 }
    )
  }
}

export async function POST(req: Request, { params }: Params) {
  const routeParams = await params

  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Silakan login terlebih dahulu' },
        { status: 401 }
      )
    }

    const account = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isBanned: true },
    })
    if (!account || account.isBanned) {
      return NextResponse.json(
        { success: false, message: 'Akun tidak tersedia atau dibatasi.' },
        { status: 403 }
      )
    }

    const membership = await prisma.communityMember.findUnique({
      where: {
        communityId_userId: {
          communityId: routeParams.id,
          userId: session.user.id,
        },
      },
    })

    if (!membership) {
      return NextResponse.json(
        { success: false, message: 'Kamu belum bergabung ke komunitas ini' },
        { status: 403 }
      )
    }

    const body = await req.json()
    const data = messageSchema.parse(body)

    if (data.replyToId) {
      const parent = await prisma.chatMessage.findFirst({
        where: {
          id: data.replyToId,
          communityId: routeParams.id,
        },
      })

      if (!parent) {
        return NextResponse.json(
          { success: false, message: 'Pesan yang dibalas tidak ditemukan' },
          { status: 404 }
        )
      }
    }

    const messageContent = data.stickerId
      ? `[sticker:${data.stickerId}]`
      : data.content!.trim()

    const message = await prisma.chatMessage.create({
      data: {
        communityId: routeParams.id,
        userId: session.user.id,
        content: messageContent,
        replyToId: data.replyToId,
      },
      include: {
        user: { select: messageUserSelect },
      },
    })

    try {
      const members = await prisma.communityMember.findMany({
        where: {
          communityId: routeParams.id,
          userId: { not: session.user.id },
        },
        select: { userId: true },
      })

      const eligibleMembers = await Promise.all(
        members.map(async member => {
          const allowed = await shouldSendNotification(
            member.userId,
            'COMMUNITY_MESSAGE'
          )

          return allowed ? member.userId : null
        })
      )

      const recipientIds = eligibleMembers.filter(
        (userId): userId is string => userId !== null
      )

      if (recipientIds.length > 0) {
        await prisma.notification.createMany({
          data: recipientIds.map(userId => ({
            userId,
            type: 'COMMUNITY_MESSAGE',
            title: 'Pesan baru di komunitas',
            message: `${session.user.username ?? 'Seseorang'} mengirim pesan baru`,
            data: {
              communityId: routeParams.id,
              messageId: message.id,
            },
          })),
        })
      }
    } catch (notificationError) {
      console.error('COMMUNITY MESSAGE NOTIFICATION ERROR:', notificationError)
    }

    return NextResponse.json(
      { success: true, message },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, message: 'Isi pesan atau sticker tidak valid' },
        { status: 400 }
      )
    }

    console.error('SEND COMMUNITY MESSAGE ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal mengirim pesan' },
      { status: 500 }
    )
  }
}
    
