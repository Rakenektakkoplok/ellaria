
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Prisma } from '@prisma/client'
import type { PrismaClient } from '@prisma/client'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { publishConversationEvent } from '@/lib/realtime/ably'

export const dynamic = 'force-dynamic'

type Context = {
  params: Promise<{
    messageId: string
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

async function getMessageAccess(messageId: string, userId: string, db: PrismaClient) {
  const message = await db.directMessage.findUnique({
    where: { id: messageId },
    select: {
      id: true,
      conversationId: true,
      isDeleted: true,
    },
  })

  if (!message || message.isDeleted) return null

  const participant = await db.conversationParticipant.findFirst({
    where: {
      conversationId: message.conversationId,
      userId,
    },
    select: { id: true },
  })

  if (!participant) return null

  const conversation = await db.conversation.findUnique({
    where: { id: message.conversationId },
    select: { isGroup: true, requestStatus: true },
  })

  if (!conversation) return null

  if (!conversation.isGroup && conversation.requestStatus !== 'ACCEPTED') return null

  if (!conversation.isGroup) {
    const others = await db.conversationParticipant.findMany({
      where: {
        conversationId: message.conversationId,
        userId: { not: userId },
      },
      select: { userId: true },
      take: 2,
    })

    if (others.length !== 1) return null

    const blocked = await db.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: userId, blockedId: others[0].userId },
          { blockerId: others[0].userId, blockedId: userId },
        ],
      },
      select: { id: true },
    })

    if (blocked) return null
  }

  return message
}

async function publishReaction(
  conversationId: string,
  reaction: Record<string, unknown>,
  action: 'added' | 'removed'
) {
  try {
    await publishConversationEvent(
      conversationId,
      'message:reaction',
      { action, reaction }
    )
  } catch (error) {
    console.error('PUBLISH_MESSAGE_REACTION_ERROR:', error)
  }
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

    const userId = session.user.id
    const message = await getMessageAccess(routeParams.messageId, userId, db)

    if (!message) {
      return jsonResponse(
        { success: false, message: 'Pesan tidak ditemukan atau akses ditolak' },
        404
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

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResponse(
        { success: false, message: 'Data reaksi tidak valid' },
        400
      )
    }

    const reaction = (body as Record<string, unknown>).reaction

    if (
      typeof reaction !== 'string' ||
      !reaction.trim() ||
      reaction.trim().length > 32
    ) {
      return jsonResponse(
        { success: false, message: 'Reaksi tidak valid' },
        400
      )
    }

    const normalizedReaction = reaction.trim()

    let savedReaction

    try {
      savedReaction = await db.directMessageReaction.create({
        data: {
          messageId: message.id,
          userId,
          reaction: normalizedReaction,
        },
        include: {
          user: {
            select: {
              id: true,
              username: true,
            },
          },
        },
      })
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        savedReaction = await db.directMessageReaction.findUnique({
          where: {
            messageId_userId_reaction: {
              messageId: message.id,
              userId,
              reaction: normalizedReaction,
            },
          },
          include: {
            user: {
              select: {
                id: true,
                username: true,
              },
            },
          },
        })
      } else {
        throw error
      }
    }

    if (!savedReaction) {
      return jsonResponse(
        { success: false, message: 'Gagal menyimpan reaksi' },
        500
      )
    }

    await publishReaction(
      message.conversationId,
      savedReaction,
      'added'
    )

    return jsonResponse({
      success: true,
      data: savedReaction,
    }, 201)
  } catch (error) {
    console.error('ADD_MESSAGE_REACTION_ERROR:', error)

    return jsonResponse(
      { success: false, message: 'Gagal menambahkan reaksi' },
      500
    )
  }
  })
}

export async function DELETE(req: Request, { params }: Context) {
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
    const message = await getMessageAccess(routeParams.messageId, userId, db)

    if (!message) {
      return jsonResponse(
        { success: false, message: 'Pesan tidak ditemukan atau akses ditolak' },
        404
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

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResponse(
        { success: false, message: 'Data reaksi tidak valid' },
        400
      )
    }

    const reaction = (body as Record<string, unknown>).reaction

    if (
      typeof reaction !== 'string' ||
      !reaction.trim() ||
      reaction.trim().length > 32
    ) {
      return jsonResponse(
        { success: false, message: 'Reaksi tidak valid' },
        400
      )
    }

    const normalizedReaction = reaction.trim()

    const existing = await db.directMessageReaction.findUnique({
      where: {
        messageId_userId_reaction: {
          messageId: message.id,
          userId,
          reaction: normalizedReaction,
        },
      },
    })

    if (!existing) {
      return jsonResponse({
        success: true,
        data: { removed: false },
      })
    }

    await db.directMessageReaction.delete({
      where: {
        id: existing.id,
      },
    })

    await publishReaction(
      message.conversationId,
      {
        id: existing.id,
        messageId: message.id,
        userId,
        reaction: normalizedReaction,
      },
      'removed'
    )

    return jsonResponse({
      success: true,
      data: { removed: true },
    })
  } catch (error) {
    console.error('REMOVE_MESSAGE_REACTION_ERROR:', error)

    return jsonResponse(
      { success: false, message: 'Gagal menghapus reaksi' },
      500
    )
  }
  })
}
    
