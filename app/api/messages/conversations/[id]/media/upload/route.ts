
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { createDirectMessageUploadUrl } from '@/lib/storage/DirectMessagesUpload'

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

    if (!conversationId) {
      return respond(
        { success: false, message: 'Percakapan tidak valid' },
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
          return { allowed: false as const, reason: 'USER' }
        }

        const conversation = await tx.conversation.findUnique({
          where: { id: conversationId },
          select: { requestStatus: true, isGroup: true },
        })

        if (!conversation || conversation.requestStatus !== 'ACCEPTED') {
          return { allowed: false as const, reason: 'REQUEST' }
        }

        const participant = await tx.conversationParticipant.findFirst({
          where: { conversationId, userId },
          select: { id: true },
        })

        if (!participant) {
          return { allowed: false as const, reason: 'MEMBERSHIP' }
        }

        if (!conversation.isGroup) {
          const others = await tx.conversationParticipant.findMany({
            where: { conversationId, userId: { not: userId } },
            select: { userId: true },
            take: 2,
          })

          if (others.length !== 1) {
            return { allowed: false as const, reason: 'MEMBERSHIP' }
          }

          const blocked = await tx.userBlock.findFirst({
            where: {
              OR: [
                { blockerId: userId, blockedId: others[0].userId },
                { blockerId: others[0].userId, blockedId: userId },
              ],
            },
            select: { id: true },
          })

          if (blocked) {
            return { allowed: false as const, reason: 'BLOCKED' }
          }
        }

        return { allowed: true as const }
      },
      { isolationLevel: 'Serializable' }
    )

    if (!access.allowed) {
      return respond(
        {
          success: false,
          message: access.reason === 'USER'
            ? 'Akun Anda dibatasi.'
            : access.reason === 'REQUEST'
              ? 'Media baru bisa dikirim setelah permintaan pesan diterima.'
              : access.reason === 'BLOCKED'
                ? 'Pengiriman media tidak diizinkan'
                : 'Akses percakapan ditolak',
        },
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
        { success: false, message: 'Data upload tidak valid' },
        400
      )
    }

    const mimeType = (body as Record<string, unknown>).mimeType

    if (
      typeof mimeType !== 'string' ||
      !Object.prototype.hasOwnProperty.call(mediaLimits, mimeType)
    ) {
      return respond(
        { success: false, message: 'Format media tidak didukung' },
        400
      )
    }

    const storageKey = [
      'dm',
      conversationId,
      userId,
      crypto.randomUUID(),
    ].join('/')

    const upload = await createDirectMessageUploadUrl(
      storageKey,
      mimeType
    )

    return respond({
      success: true,
      data: {
        uploadUrl: upload.uploadUrl,
        storageKey: upload.storageKey,
        mimeType,
        maxSize: mediaLimits[mimeType],
        expiresIn: upload.expiresIn,
      },
    })
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2034'
    ) {
      return respond(
        { success: false, message: 'Akses percakapan berubah. Muat ulang lalu coba lagi.' },
        409
      )
    }

    console.error('CREATE_DM_UPLOAD_URL_ERROR:', error)

    return respond(
      { success: false, message: 'Gagal menyiapkan upload media' },
      500
    )
  }
  })
}
    
