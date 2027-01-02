
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { publishConversationEvent } from '@/lib/realtime/ably'
import { deleteDirectMessageUpload, verifyDirectMessageUpload } from '@/lib/storage/DirectMessagesUpload'

export const dynamic = 'force-dynamic'

type Context = {
  params: Promise<{
    id: string
  }>
}

const noStore = {
  'Cache-Control': 'no-store, max-age=0',
}

function respond(
  body: Record<string, unknown>,
  status = 200
) {
  return NextResponse.json(body, {
    status,
    headers: noStore,
  })
}

const mediaLimits: Record<string, number> = {
  'image/jpeg': 10 * 1024 * 1024,
  'image/png': 10 * 1024 * 1024,
  'image/webp': 10 * 1024 * 1024,
  'image/gif': 10 * 1024 * 1024,
  'video/mp4': 50 * 1024 * 1024,
  'video/webm': 50 * 1024 * 1024,
}

export async function POST(
  req: Request,
  { params }: Context
) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params
  let pendingStorageKey: string | null = null

  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return respond(
        { success: false, message: 'Silakan login terlebih dahulu' },
        401
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return respond({ success: false, message: 'Akun Anda dibatasi.' }, 403)
    }

    const userId = session.user.id
    const conversationId = routeParams.id

    const requestState = await db.conversation.findUnique({
      where: { id: conversationId },
      select: { requestStatus: true, isGroup: true },
    })

    if (!requestState || requestState.requestStatus !== 'ACCEPTED') {
      return respond(
        { success: false, message: 'Media baru bisa dikirim setelah permintaan pesan diterima.' },
        403
      )
    }

    if (!conversationId) {
      return respond(
        { success: false, message: 'Percakapan tidak valid' },
        400
      )
    }

    const participant =
      await db.conversationParticipant.findFirst({
        where: { conversationId, userId },
        select: { id: true },
      })

    if (!participant) {
      return respond(
        { success: false, message: 'Akses percakapan ditolak' },
        403
      )
    }

    const others =
      await db.conversationParticipant.findMany({
        where: {
          conversationId,
          userId: { not: userId },
        },
        select: { userId: true },
        take: 2,
      })

    if (!requestState.isGroup && others.length !== 1) {
      return respond(
        { success: false, message: 'Percakapan tidak valid' },
        403
      )
    }

    const blocked = requestState.isGroup ? null : await db.userBlock.findFirst({
      where: {
        OR: [
          {
            blockerId: userId,
            blockedId: others[0].userId,
          },
          {
            blockerId: others[0].userId,
            blockedId: userId,
          },
        ],
      },
      select: { id: true },
    })

    if (blocked) {
      return respond(
        { success: false, message: 'Pengiriman media tidak diizinkan' },
        403
      )
    }

    let body: unknown

    try {
      body = await req.json()
    } catch {
      return respond(
        { success: false, message: 'Format JSON tidak valid' },
        400
      )
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return respond(
        { success: false, message: 'Data pesan tidak valid' },
        400
      )
    }

    const payload = body as Record<string, unknown>
    const storageKey =
      typeof payload.storageKey === 'string'
        ? payload.storageKey.trim()
        : ''
    const mimeType =
      typeof payload.mimeType === 'string'
        ? payload.mimeType.trim()
        : ''
    const content =
      typeof payload.content === 'string'
        ? payload.content.trim()
        : ''
    const replyToId =
      typeof payload.replyToId === 'string'
        ? payload.replyToId.trim()
        : null

    if (
      !storageKey ||
      !mimeType ||
      !Object.prototype.hasOwnProperty.call(mediaLimits, mimeType)
    ) {
      return respond(
        { success: false, message: 'Data media tidak valid' },
        400
      )
    }

    const expectedPrefix = `dm/${conversationId}/${userId}/`

    if (
      !storageKey.startsWith(expectedPrefix) ||
      storageKey.length > 512
    ) {
      return respond(
        { success: false, message: 'Lokasi media tidak valid' },
        400
      )
    }

    if (content.length > 5000) {
      return respond(
        { success: false, message: 'Pesan maksimal 5.000 karakter' },
        400
      )
    }

    if (replyToId && replyToId.length > 128) {
      return respond(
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
        try {
          await deleteDirectMessageUpload(storageKey)
        } catch (cleanupError) {
          console.error('CLEANUP_FAILED_DM_MEDIA_UPLOAD:', cleanupError)
        }
        return respond(
          { success: false, message: 'Pesan yang dibalas tidak ditemukan' },
          404
        )
      }
    }

    // From this point onward, any failure must clean up the uploaded object.
    pendingStorageKey = storageKey

    const verified = await verifyDirectMessageUpload(
      storageKey,
      mimeType,
      mediaLimits[mimeType]
    )

    const message = await db.$transaction(async (tx) => {
      const currentUser = await tx.user.findUnique({
        where: { id: userId },
        select: { isBanned: true },
      })
      if (!currentUser || currentUser.isBanned) throw new Error('DM_MEDIA_ACCESS_REVOKED')

      const [currentConversation, currentParticipant] = await Promise.all([
        tx.conversation.findUnique({
          where: { id: conversationId },
          select: { requestStatus: true, isGroup: true },
        }),
        tx.conversationParticipant.findFirst({
          where: { conversationId, userId },
          select: { id: true },
        }),
      ])

      if (!currentConversation || currentConversation.requestStatus !== 'ACCEPTED' || !currentParticipant) {
        throw new Error('DM_MEDIA_ACCESS_REVOKED')
      }

      if (!currentConversation.isGroup) {
        const currentOther = await tx.conversationParticipant.findFirst({
          where: { conversationId, userId: { not: userId } },
          select: { userId: true },
        })
        if (!currentOther) throw new Error('DM_MEDIA_ACCESS_REVOKED')

        const currentBlock = await tx.userBlock.findFirst({
          where: {
            OR: [
              { blockerId: userId, blockedId: currentOther.userId },
              { blockerId: currentOther.userId, blockedId: userId },
            ],
          },
          select: { id: true },
        })
        if (currentBlock) throw new Error('DM_MEDIA_ACCESS_REVOKED')
      }

      const created = await tx.directMessage.create({
        data: {
          conversationId,
          senderId: userId,
          content,
          messageType: 'MEDIA',
          ...(replyToId ? { replyToId } : {}),
          media: {
            create: {
              type: verified.type,
              url: storageKey,
            },
          },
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
    }, { isolationLevel: 'Serializable' })

    pendingStorageKey = null

    let realtimePublished = true

    try {
      await publishConversationEvent(
        conversationId,
        'message:new',
        { message }
      )
    } catch (error) {
      realtimePublished = false
      console.error('PUBLISH_DM_MEDIA_ERROR:', error)
    }

    return respond(
      {
        success: true,
        data: message,
        realtimePublished,
      },
      201
    )
  } catch (error) {
    if (pendingStorageKey) {
      try {
        await deleteDirectMessageUpload(pendingStorageKey)
      } catch (cleanupError) {
        console.error('CLEANUP_FAILED_DM_MEDIA_UPLOAD:', cleanupError)
      }
    }

    if (
      typeof error === 'object' && error !== null &&
      'code' in error && error.code === 'P2034'
    ) {
      return respond(
        { success: false, message: 'Akses percakapan berubah. Muat ulang lalu coba lagi.' },
        409
      )
    }

    if (error instanceof Error && error.message === 'DM_MEDIA_ACCESS_REVOKED') {
      return respond(
        { success: false, message: 'Akses percakapan sudah tidak tersedia.' },
        403
      )
    }

    console.error('SEND_DM_MEDIA_ERROR:', error)

    return respond(
      { success: false, message: 'Gagal mengirim media' },
      500
    )
  }
  })
}
    
