
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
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
      return jsonResponse({ success: false, message: 'Akun Anda dibatasi.' }, 403)
    }

    const userId = session.user.id
    const conversationId = routeParams.id

    const participant = await db.conversationParticipant.findFirst({
      where: {
        conversationId,
        userId,
      },
      select: {
        id: true,
      },
    })

    if (!participant) {
      return jsonResponse(
        { success: false, message: 'Akses percakapan ditolak' },
        403
      )
    }

    const otherParticipants =
      await db.conversationParticipant.findMany({
        where: {
          conversationId,
          userId: { not: userId },
        },
        select: {
          userId: true,
        },
        take: 2,
      })

    const conversation = await db.conversation.findUnique({
      where: { id: conversationId },
      select: { isGroup: true },
    })

    if (!conversation || (!conversation.isGroup && otherParticipants.length !== 1)) {
      return jsonResponse(
        { success: false, message: 'Percakapan tidak valid' },
        403
      )
    }

    const blocked = conversation.isGroup ? null : await db.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: userId, blockedId: otherParticipants[0].userId },
          { blockerId: otherParticipants[0].userId, blockedId: userId },
        ],
      },
      select: { id: true },
    })

    if (blocked) {
      return jsonResponse(
        { success: false, message: 'Akses percakapan ditolak' },
        403
      )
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

    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      typeof (body as Record<string, unknown>).isTyping !== 'boolean'
    ) {
      return jsonResponse(
        { success: false, message: 'Status mengetik tidak valid' },
        400
      )
    }

    const isTyping = (body as Record<string, boolean>).isTyping
    const typingUser = await db.user.findUnique({
      where: { id: userId },
      select: { username: true, displayName: true },
    })

    await publishConversationEvent(
      conversationId,
      'typing:update',
      {
        userId,
        username: typingUser?.username ?? null,
        displayName: typingUser?.displayName ?? null,
        isTyping,
        updatedAt: new Date().toISOString(),
      }
    )

    return jsonResponse({
      success: true,
      data: { conversationId, userId, isTyping },
    })
  } catch (error) {
    console.error('UPDATE_TYPING_STATUS_ERROR:', error)

    return jsonResponse(
      { success: false, message: 'Gagal memperbarui status mengetik' },
      500
    )
  }
  })
}
    
