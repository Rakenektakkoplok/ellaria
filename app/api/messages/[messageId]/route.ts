
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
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

async function getAccess(messageId: string, userId: string) {
  const message = await prisma.directMessage.findUnique({
    where: { id: messageId },
    select: {
      id: true,
      senderId: true,
      conversationId: true,
      isDeleted: true,
    },
  })

  if (!message) return null

  const participant = await prisma.conversationParticipant.findFirst({
    where: {
      conversationId: message.conversationId,
      userId,
    },
    select: { id: true },
  })

  if (!participant) return null

  const conversation = await prisma.conversation.findUnique({
    where: { id: message.conversationId },
    select: { isGroup: true, requestStatus: true },
  })

  if (!conversation) return null

  if (!conversation.isGroup && conversation.requestStatus !== 'ACCEPTED') return null

  if (!conversation.isGroup) {
    const others = await prisma.conversationParticipant.findMany({
      where: {
        conversationId: message.conversationId,
        userId: { not: userId },
      },
      select: { userId: true },
      take: 2,
    })

    if (others.length !== 1) return null

    const blocked = await prisma.userBlock.findFirst({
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

async function publishUpdate(
  conversationId: string,
  message: Record<string, unknown>,
  action: 'updated' | 'deleted'
) {
  try {
    await publishConversationEvent(
      conversationId,
      'message:updated',
      { action, message }
    )
  } catch (error) {
    console.error('PUBLISH_MESSAGE_UPDATE_ERROR:', error)
  }
}

export async function PATCH(req: Request, { params }: Context) {
  const routeParams = await params

  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return jsonResponse(
        { success: false, message: 'Silakan login terlebih dahulu' },
        401
      )
    }

    if (!(await isActiveUser(session.user.id))) {
      return jsonResponse(
        { success: false, message: 'Akun Anda dibatasi dan tidak dapat menggunakan pesan pribadi' },
        403
      )
    }

    const userId = session.user.id
    const message = await getAccess(routeParams.messageId, userId)

    if (!message || message.senderId !== userId || message.isDeleted) {
      return jsonResponse(
        { success: false, message: 'Pesan tidak ditemukan atau tidak dapat diedit' },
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
        { success: false, message: 'Data pesan tidak valid' },
        400
      )
    }

    const content = (body as Record<string, unknown>).content

    if (
      typeof content !== 'string' ||
      !content.trim() ||
      content.trim().length > 5000
    ) {
      return jsonResponse(
        { success: false, message: 'Pesan wajib diisi dan maksimal 5.000 karakter' },
        400
      )
    }

    const updated = await prisma.directMessage.update({
      where: { id: message.id },
      data: {
        content: content.trim(),
        isEdited: true,
      },
      include: {
        sender: {
          select: {
            id: true,
            username: true,
            displayName: true,
            avatar: true,
          },
        },
        media: true,
        reactions: true,
      },
    })

    await publishUpdate(
      message.conversationId,
      updated,
      'updated'
    )

    return jsonResponse({
      success: true,
      data: updated,
    })
  } catch (error) {
    console.error('EDIT_DIRECT_MESSAGE_ERROR:', error)

    return jsonResponse(
      { success: false, message: 'Gagal mengedit pesan' },
      500
    )
  }
}

export async function DELETE(_req: Request, { params }: Context) {
  const routeParams = await params

  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return jsonResponse(
        { success: false, message: 'Silakan login terlebih dahulu' },
        401
      )
    }

    if (!(await isActiveUser(session.user.id))) {
      return jsonResponse(
        { success: false, message: 'Akun Anda dibatasi dan tidak dapat menggunakan pesan pribadi' },
        403
      )
    }

    const userId = session.user.id
    const message = await getAccess(routeParams.messageId, userId)

    if (!message || message.senderId !== userId || message.isDeleted) {
      return jsonResponse(
        { success: false, message: 'Pesan tidak ditemukan atau tidak dapat dihapus' },
        404
      )
    }

    const deleted = await prisma.directMessage.update({
      where: { id: message.id },
      data: {
        content: '',
        isDeleted: true,
      },
      select: {
        id: true,
        conversationId: true,
        senderId: true,
        isDeleted: true,
        updatedAt: true,
      },
    })

    await publishUpdate(
      message.conversationId,
      deleted,
      'deleted'
    )

    return jsonResponse({
      success: true,
      data: deleted,
    })
  } catch (error) {
    console.error('DELETE_DIRECT_MESSAGE_ERROR:', error)

    return jsonResponse(
      { success: false, message: 'Gagal menghapus pesan' },
      500
    )
  }
}
    
