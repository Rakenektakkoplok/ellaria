
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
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

async function getAccess(messageId: string, userId: string, db: import('@prisma/client').PrismaClient) {
  const message = await db.directMessage.findUnique({
    where: { id: messageId },
    select: {
      id: true,
      senderId: true,
      conversationId: true,
      isDeleted: true,
    },
  })

  if (!message) return null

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

async function updateMessageWithAccess(messageId: string, userId: string, data: { content: string; isEdited: boolean } | { content: ''; isDeleted: true }, db: import('@prisma/client').PrismaClient) {
  return db.$transaction(async (tx) => {
    const actor = await tx.user.findUnique({
      where: { id: userId },
      select: { isBanned: true },
    })
    if (!actor || actor.isBanned) throw new Error('MESSAGE_ACCESS_REVOKED')

    const message = await tx.directMessage.findUnique({
      where: { id: messageId },
      select: { id: true, senderId: true, conversationId: true, isDeleted: true },
    })
    if (!message || message.senderId !== userId || message.isDeleted) throw new Error('MESSAGE_ACCESS_REVOKED')

    const participant = await tx.conversationParticipant.findFirst({
      where: { conversationId: message.conversationId, userId },
      select: { id: true },
    })
    if (!participant) throw new Error('MESSAGE_ACCESS_REVOKED')

    const conversation = await tx.conversation.findUnique({
      where: { id: message.conversationId },
      select: { isGroup: true, requestStatus: true },
    })
    if (!conversation || (!conversation.isGroup && conversation.requestStatus !== 'ACCEPTED')) {
      throw new Error('MESSAGE_ACCESS_REVOKED')
    }

    if (!conversation.isGroup) {
      const others = await tx.conversationParticipant.findMany({
        where: { conversationId: message.conversationId, userId: { not: userId } },
        select: { userId: true },
        take: 2,
      })
      if (others.length !== 1) throw new Error('MESSAGE_ACCESS_REVOKED')
      const blocked = await tx.userBlock.findFirst({
        where: {
          OR: [
            { blockerId: userId, blockedId: others[0].userId },
            { blockerId: others[0].userId, blockedId: userId },
          ],
        },
        select: { id: true },
      })
      if (blocked) throw new Error('MESSAGE_ACCESS_REVOKED')
    }

    return tx.directMessage.update({
      where: { id: message.id },
      data,
      include: {
        sender: { select: { id: true, username: true, displayName: true, avatar: true } },
        media: true,
        reactions: true,
      },
    })
  }, { isolationLevel: 'Serializable' })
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
  return withRuntimePrisma(async (db) => {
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
    const message = await getAccess(routeParams.messageId, userId, db)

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

    const updated = await updateMessageWithAccess(routeParams.messageId, userId, {
      content: content.trim(),
      isEdited: true,
    }, db)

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
    if (error instanceof Error && error.message === 'MESSAGE_ACCESS_REVOKED') {
      return jsonResponse({ success: false, message: 'Akses pesan sudah berubah.' }, 403)
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return jsonResponse({ success: false, message: 'Percakapan berubah bersamaan. Muat ulang lalu coba lagi.' }, 409)
    }
    console.error('EDIT_DIRECT_MESSAGE_ERROR:', error)

    return jsonResponse(
      { success: false, message: 'Gagal mengedit pesan' },
      500
    )
  }
  })
}}

export async function DELETE(_req: Request, { params }: Context) {
  const routeParams = await params
  return withRuntimePrisma(async (db) => {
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
    const message = await getAccess(routeParams.messageId, userId, db)

    if (!message || message.senderId !== userId || message.isDeleted) {
      return jsonResponse(
        { success: false, message: 'Pesan tidak ditemukan atau tidak dapat dihapus' },
        404
      )
    }

    const deleted = await updateMessageWithAccess(routeParams.messageId, userId, {
      content: '',
      isDeleted: true,
    }, db)

    // The message is already inaccessible after the soft-delete. Remove its
    // private objects as a best-effort cleanup so deleted attachments do not
    // consume remote storage indefinitely.
    const mediaKeys = Array.isArray(deleted.media)
      ? deleted.media
          .map((media) => media.url)
          .filter((key): key is string => typeof key === 'string' && key.startsWith('dm/'))
      : []
    const cleanupResults = await Promise.allSettled(
      mediaKeys.map(async (key) => {
        const { deleteDirectMessageUpload } = await import('@/lib/storage/DirectMessagesUpload')
        return deleteDirectMessageUpload(key)
      })
    )
    cleanupResults.forEach((result) => {
      if (result.status === 'rejected') {
        console.error('DELETE_DIRECT_MESSAGE_MEDIA_CLEANUP_ERROR:', result.reason)
      }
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
    if (error instanceof Error && error.message === 'MESSAGE_ACCESS_REVOKED') {
      return jsonResponse({ success: false, message: 'Akses pesan sudah berubah.' }, 403)
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return jsonResponse({ success: false, message: 'Percakapan berubah bersamaan. Muat ulang lalu coba lagi.' }, 409)
    }
    console.error('DELETE_DIRECT_MESSAGE_ERROR:', error)

    return jsonResponse(
      { success: false, message: 'Gagal menghapus pesan' },
      500
    )
  }
  })
}}
    
