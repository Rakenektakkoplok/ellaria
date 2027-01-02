
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import type { PrismaClient } from '@prisma/client'
import { publishConversationEvent } from '@/lib/realtime/ably'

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

async function getConversationAccess(
  conversationId: string,
  userId: string,
  db: PrismaClient
) {
  const [conversation, ownParticipant] = await Promise.all([
    db.conversation.findUnique({
      where: { id: conversationId },
      select: { isGroup: true, requestStatus: true },
    }),
    db.conversationParticipant.findFirst({
      where: { conversationId, userId },
      select: { id: true, userId: true, lastReadAt: true },
    }),
  ])

  if (!conversation || !ownParticipant) return null
  if (!conversation.isGroup && conversation.requestStatus !== 'ACCEPTED') return null
  if (conversation.isGroup) {
    return { ownParticipant, otherParticipant: null }
  }

  const otherParticipant = await db.conversationParticipant.findFirst({
    where: { conversationId, userId: { not: userId } },
    select: { id: true, userId: true, lastReadAt: true },
  })

  if (!otherParticipant) return null

  const blocked = await db.userBlock.findFirst({
    where: {
      OR: [
        { blockerId: userId, blockedId: otherParticipant.userId },
        { blockerId: otherParticipant.userId, blockedId: userId },
      ],
    },
    select: { id: true },
  })

  if (blocked) return null
  return { ownParticipant, otherParticipant }
}

export async function GET(_req: Request, { params }: Context) {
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

    if (!conversationId) {
      return jsonResponse(
        { success: false, message: 'Percakapan tidak valid' },
        400
      )
    }

    const access = await getConversationAccess(
      conversationId,
      session.user.id,
      db
    )

    if (!access) {
      return jsonResponse(
        { success: false, message: 'Akses percakapan ditolak' },
        403
      )
    }

    if (!access.otherParticipant) {
      const participants = await db.conversationParticipant.findMany({
        where: { conversationId, userId: { not: session.user.id } },
        select: { userId: true, lastReadAt: true },
      })

      return jsonResponse({
        success: true,
        data: {
          conversationId,
          otherReadAt: null,
          groupReadAt: Object.fromEntries(
            participants
              .filter((participant) => participant.lastReadAt)
              .map((participant) => [
                participant.userId,
                participant.lastReadAt!.toISOString(),
              ])
          ),
          groupMemberCount: participants.length,
        },
      })
    }

    return jsonResponse({
      success: true,
      data: {
        conversationId,
        otherReadAt:
          access.otherParticipant.lastReadAt?.toISOString() ?? null,
        groupReadAt: null,
      },
    })
  } catch (error) {
    console.error('GET_MESSAGE_READ_STATUS_ERROR:', error)

    return jsonResponse(
      { success: false, message: 'Gagal mengambil status pesan' },
      500
    )
  }
  })
}

export async function POST(_req: Request, { params }: Context) {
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

    const userId = session.user.id
    const conversationId = routeParams.id

    if (!conversationId) {
      return jsonResponse(
        { success: false, message: 'Percakapan tidak valid' },
        400
      )
    }

    const access = await getConversationAccess(
      conversationId,
      userId,
      db
    )

    if (!access) {
      return jsonResponse(
        { success: false, message: 'Akses percakapan ditolak' },
        403
      )
    }

    const readAt = new Date()

    await db.conversationParticipant.update({
      where: {
        id: access.ownParticipant.id,
      },
      data: {
        lastReadAt: readAt,
      },
    })

    let realtimePublished = true

    try {
      await publishConversationEvent(
        conversationId,
        'message:read',
        {
          userId,
          readAt: readAt.toISOString(),
        }
      )
    } catch (error) {
      realtimePublished = false
      console.error('PUBLISH_MESSAGE_READ_ERROR:', error)
    }

    return jsonResponse({
      success: true,
      data: {
        conversationId,
        userId,
        readAt: readAt.toISOString(),
      },
      realtimePublished,
    })
  } catch (error) {
    console.error('MARK_MESSAGES_READ_ERROR:', error)

    return jsonResponse(
      { success: false, message: 'Gagal memperbarui status pesan' },
      500
    )
  }
  })
}
    
