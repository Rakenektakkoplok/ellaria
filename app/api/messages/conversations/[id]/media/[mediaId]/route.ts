
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { getDirectMessageSignedUrl } from '@/lib/storage/DirectMessagesUpload'

export const dynamic = 'force-dynamic'

type Context = {
  params: Promise<{
    id: string
    mediaId: string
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

export async function GET(
  _req: Request,
  { params }: Context
) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return respond(
        { success: false, message: 'Silakan login terlebih dahulu' },
        401
      )
    }

    const userId = session.user.id

    if (!(await isActiveUser(userId, db))) {
      return respond({ success: false, message: 'Akun Anda dibatasi.' }, 403)
    }
    const conversationId = routeParams.id
    const mediaId = routeParams.mediaId

    if (!conversationId || !mediaId) {
      return respond(
        { success: false, message: 'Media tidak valid' },
        400
      )
    }

    const access = await db.$transaction(
      async (tx) => {
        const currentUser = await tx.user.findUnique({
          where: { id: userId },
          select: { isBanned: true },
        })

        if (!currentUser || currentUser.isBanned) {
          return { allowed: false as const, status: 403, message: 'Akun Anda dibatasi.' }
        }

        const conversation = await tx.conversation.findUnique({
          where: { id: conversationId },
          select: { isGroup: true, requestStatus: true },
        })

        if (!conversation) {
          return { allowed: false as const, status: 404, message: 'Percakapan tidak ditemukan' }
        }

        if (conversation.requestStatus !== 'ACCEPTED') {
          return { allowed: false as const, status: 403, message: 'Media hanya dapat dibuka setelah permintaan pesan diterima.' }
        }

        const participant = await tx.conversationParticipant.findFirst({
          where: { conversationId, userId },
          select: { id: true },
        })

        if (!participant) {
          return { allowed: false as const, status: 403, message: 'Akses percakapan ditolak' }
        }

        if (!conversation.isGroup) {
          const other = await tx.conversationParticipant.findFirst({
            where: { conversationId, userId: { not: userId } },
            select: { userId: true },
          })

          if (!other) {
            return { allowed: false as const, status: 403, message: 'Percakapan tidak valid' }
          }

          const blocked = await tx.userBlock.findFirst({
            where: {
              OR: [
                { blockerId: userId, blockedId: other.userId },
                { blockerId: other.userId, blockedId: userId },
              ],
            },
            select: { id: true },
          })

          if (blocked) {
            return { allowed: false as const, status: 403, message: 'Akses media tidak diizinkan' }
          }
        }

        const media = await tx.directMessageMedia.findFirst({
          where: {
            id: mediaId,
            message: { conversationId, isDeleted: false },
          },
          select: {
            id: true,
            type: true,
            url: true,
            thumbnailUrl: true,
            width: true,
            height: true,
            duration: true,
          },
        })

        if (!media || !media.url.startsWith(`dm/${conversationId}/`)) {
          return { allowed: false as const, status: 404, message: 'Media tidak ditemukan' }
        }

        return { allowed: true as const, media }
      },
      { isolationLevel: 'Serializable' }
    )

    if (!access.allowed) {
      return respond(
        { success: false, message: access.message },
        access.status
      )
    }

    const media = access.media

    const signedUrl = await getDirectMessageSignedUrl(
      media.url,
      300
    )

    return respond({
      success: true,
      data: {
        id: media.id,
        type: media.type,
        url: signedUrl,
        thumbnailUrl: media.thumbnailUrl,
        width: media.width,
        height: media.height,
        duration: media.duration,
        expiresIn: 300,
      },
    })
  } catch (error) {
    if (
      typeof error === 'object' && error !== null &&
      'code' in error && error.code === 'P2034'
    ) {
      return respond(
        { success: false, message: 'Akses percakapan berubah. Muat ulang lalu coba lagi.' },
        409
      )
    }

    console.error('GET_DM_MEDIA_URL_ERROR:', error)

    return respond(
      { success: false, message: 'Gagal membuka media' },
      500
    )
  }
  })
}
    
