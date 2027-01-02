
import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { publishConversationEvent } from '@/lib/realtime/ably'
import { updateConversationStreak } from '@/lib/messages/streak'

export const dynamic = 'force-dynamic'

type Context = {
  params: Promise<{
    id: string
  }>
}

const noStore = {
  'Cache-Control': 'no-store, max-age=0',
}

function jsonResponse(
  body: Record<string, unknown>,
  status = 200
) {
  return NextResponse.json(body, {
    status,
    headers: noStore,
  })
}

async function getAccess(conversationId: string, userId: string, db: import('@prisma/client').PrismaClient) {
  const participant = await db.conversationParticipant.findFirst({
    where: {
      conversationId,
      userId,
    },
    select: {
      id: true,
      lastReadAt: true,
    },
  })

  if (!participant) return null

  const conversationState = await db.conversation.findUnique({
    where: { id: conversationId },
    select: { requestStatus: true, isGroup: true },
  })
  if (!conversationState || conversationState.requestStatus === 'DECLINED') return null

  if (conversationState.isGroup) return participant

  const otherParticipants =
    await db.conversationParticipant.findMany({
      where: {
        conversationId,
        userId: { not: userId },
      },
      select: { userId: true },
      take: 2,
    })

  if (otherParticipants.length !== 1) return null

  const blocked = await db.userBlock.findFirst({
    where: {
      OR: [
        {
          blockerId: userId,
          blockedId: otherParticipants[0].userId,
        },
        {
          blockerId: otherParticipants[0].userId,
          blockedId: userId,
        },
      ],
    },
    select: { id: true },
  })

  if (blocked) return null

  return participant
}

export async function GET(req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return jsonResponse(
        { success: false, message: 'Silakan login terlebih dahulu' },
        401
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return jsonResponse(
        { success: false, message: 'Akun Anda dibatasi dan tidak dapat menggunakan pesan pribadi' },
        403
      )
    }

    const conversationId = routeParams.id
    const userId = session.user.id

    if (!conversationId) {
      return jsonResponse(
        { success: false, message: 'Percakapan tidak valid' },
        400
      )
    }

    const access = await getAccess(conversationId, userId, db)

    if (!access) {
      return jsonResponse(
        { success: false, message: 'Akses percakapan ditolak' },
        403
      )
    }

    const { searchParams } = new URL(req.url)
    const limitParam = searchParams.get('limit')
    const cursor = searchParams.get('cursor')?.trim()

    const limit = limitParam === null ? 30 : Number(limitParam)

    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      return jsonResponse(
        { success: false, message: 'Limit harus antara 1 dan 50' },
        400
      )
    }

    if (cursor) {
      const cursorMessage = await db.directMessage.findFirst({
        where: {
          id: cursor,
          conversationId,
        },
        select: { id: true },
      })

      if (!cursorMessage) {
        return jsonResponse(
          { success: false, message: 'Cursor pesan tidak valid' },
          400
        )
      }
    }

    const messages = await db.directMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: limit + 1,
      ...(cursor
        ? {
            cursor: { id: cursor },
            skip: 1,
          }
        : {}),
      include: {
        sender: {
          select: {
            id: true,
            username: true,
            displayName: true,
            avatar: true,
            frames: { where: { isActive: true }, select: { frame: { select: { image: true, name: true } } }, take: 1 },
            chatBubbles: { where: { isActive: true }, select: { bubble: { select: { style: true } } }, take: 1 },
          },
        },
        media: true,
        reactions: {
          include: {
            user: {
              select: {
                id: true,
                username: true,
              },
            },
          },
        },
      },
    })

    const hasMore = messages.length > limit
    const items = messages.slice(0, limit)

    return jsonResponse({
      success: true,
      data: items.reverse().map((message) =>
        message.isDeleted
          ? {
              ...message,
              content: '',
              media: [],
              reactions: [],
            }
          : message
      ),
      pagination: {
        limit,
        hasMore,
        nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null,
      },
    })
  } catch (error) {
    console.error('GET_DIRECT_MESSAGES_ERROR:', error)

    return jsonResponse(
      { success: false, message: 'Gagal mengambil pesan' },
      500
    )
  }
  })
}

export async function POST(req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return jsonResponse(
        { success: false, message: 'Silakan login terlebih dahulu' },
        401
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return jsonResponse(
        { success: false, message: 'Akun Anda dibatasi dan tidak dapat menggunakan pesan pribadi' },
        403
      )
    }

    const conversationId = routeParams.id
    const userId = session.user.id

    if (!conversationId) {
      return jsonResponse(
        { success: false, message: 'Percakapan tidak valid' },
        400
      )
    }

    const access = await getAccess(conversationId, userId, db)

    if (!access) {
      return jsonResponse(
        {
          success: false,
          message: 'Anda tidak dapat mengirim pesan ke percakapan ini',
        },
        403
      )
    }

    const requestState = await db.conversation.findUnique({
      where: { id: conversationId },
      select: { requestStatus: true, requesterId: true, isGroup: true, _count: { select: { messages: true } } },
    })

    if (!requestState || requestState.requestStatus === 'DECLINED') {
      return jsonResponse({ success: false, message: 'Permintaan pesan ini tidak tersedia.' }, 403)
    }

    if (!requestState.isGroup && requestState.requestStatus === 'PENDING' &&
      (requestState.requesterId !== userId || requestState._count.messages > 0)) {
      return jsonResponse({ success: false, message: 'Tunggu sampai penerima menerima permintaan pesan sebelum mengirim pesan lagi.' }, 403)
    }

    let body: unknown

    try {
      body = await req.json()
    } catch {
      return jsonResponse(
        { success: false, message: 'Format JSON tidak valid' },
        400
      )
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResponse(
        { success: false, message: 'Data pesan tidak valid' },
        400
      )
    }

    const payload = body as Record<string, unknown>

    const content =
      typeof payload.content === 'string'
        ? payload.content.trim()
        : ''

    const replyToId =
      typeof payload.replyToId === 'string'
        ? payload.replyToId.trim()
        : null

    if (!content || content.length > 5000) {
      return jsonResponse(
        {
          success: false,
          message: 'Pesan wajib diisi dan maksimal 5.000 karakter',
        },
        400
      )
    }

    if (replyToId && replyToId.length > 128) {
      return jsonResponse(
        { success: false, message: 'Balasan tidak valid' },
        400
      )
    }

    if (replyToId) {
      const repliedMessage = await db.directMessage.findFirst({
        where: {
          id: replyToId,
          conversationId,
          isDeleted: false,
        },
        select: { id: true },
      })

      if (!repliedMessage) {
        return jsonResponse(
          { success: false, message: 'Pesan yang dibalas tidak ditemukan' },
          404
        )
      }
    }

    const message = await db.$transaction(async (tx) => {
      const [currentConversation, currentParticipant] = await Promise.all([
        tx.conversation.findUnique({
          where: { id: conversationId },
          select: { requestStatus: true, requesterId: true, isGroup: true, _count: { select: { messages: true } } },
        }),
        tx.conversationParticipant.findFirst({
          where: { conversationId, userId },
          select: { id: true },
        }),
      ])

      if (!currentConversation || !currentParticipant || currentConversation.requestStatus === 'DECLINED') {
        throw new Error('DM_REQUEST_UNAVAILABLE')
      }

      if (!currentConversation.isGroup && currentConversation.requestStatus === 'PENDING' &&
        (currentConversation.requesterId !== userId || currentConversation._count.messages > 0)) {
        throw new Error('DM_REQUEST_ALREADY_SENT')
      }

      if (!currentConversation.isGroup) {
        const currentOther = await tx.conversationParticipant.findFirst({
          where: { conversationId, userId: { not: userId } },
          select: { userId: true },
        })
        if (!currentOther) throw new Error('DM_REQUEST_UNAVAILABLE')

        const currentBlock = await tx.userBlock.findFirst({
          where: {
            OR: [
              { blockerId: userId, blockedId: currentOther.userId },
              { blockerId: currentOther.userId, blockedId: userId },
            ],
          },
          select: { id: true },
        })
        if (currentBlock) throw new Error('DM_REQUEST_UNAVAILABLE')
      }

      const created = await tx.directMessage.create({
        data: {
          conversationId,
          senderId: userId,
          content,
          messageType: 'TEXT',
          ...(replyToId ? { replyToId } : {}),
        },
        include: {
          sender: {
            select: {
              id: true,
              username: true,
              displayName: true,
              avatar: true,
              frames: { where: { isActive: true }, select: { frame: { select: { image: true, name: true } } }, take: 1 },
              chatBubbles: { where: { isActive: true }, select: { bubble: { select: { style: true } } }, take: 1 },
            },
          },
          media: true,
          reactions: true,
          replyTo: {
            select: {
              id: true,
              content: true,
              senderId: true,
              isDeleted: true,
            },
          },
        },
      })

      await tx.conversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: created.createdAt },
      })

      return created
    }, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    })

    let streak: Record<string, unknown> = {
      qualified: false,
      reason: 'not_processed',
    }

    try {
      if (!requestState.isGroup) streak = await updateConversationStreak({
        conversationId,
        senderId: userId,
        messageId: message.id,
      }, db)

      if (streak.streakUpdated) {
        await publishConversationEvent(
          conversationId,
          'streak:updated',
          { streak }
        )
      }
    } catch (error) {
      console.error('PROCESS_DIRECT_MESSAGE_STREAK_ERROR:', error)
      streak = {
        qualified: false,
        reason: 'processing_failed',
      }
    }

    let realtimePublished = true

    try {
      await publishConversationEvent(
        conversationId,
        'message:new',
        { message }
      )
    } catch (error) {
      realtimePublished = false
      console.error('PUBLISH_DIRECT_MESSAGE_ERROR:', error)
    }

    return jsonResponse(
      {
        success: true,
        data: message,
        streak,
        realtimePublished,
      },
      201
    )
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      return jsonResponse(
        { success: false, message: 'Percakapan berubah bersamaan. Muat ulang lalu coba kirim lagi.' },
        409
      )
    }
    if (error instanceof Error && error.message === 'DM_REQUEST_ALREADY_SENT') {
      return jsonResponse({ success: false, message: 'Pesan pembuka sudah terkirim. Tunggu sampai penerima menerima permintaan pesan.' }, 403)
    }
    if (error instanceof Error && error.message === 'DM_REQUEST_UNAVAILABLE') {
      return jsonResponse({ success: false, message: 'Permintaan pesan ini tidak tersedia.' }, 403)
    }

    console.error('SEND_DIRECT_MESSAGE_ERROR:', error)

    return jsonResponse(
      { success: false, message: 'Gagal mengirim pesan' },
      500
    )
  }
  })
}
    
