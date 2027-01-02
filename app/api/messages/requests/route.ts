import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'private, no-store, max-age=0' }

function respond(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers })
}

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return respond({ success: false, message: 'Silakan login terlebih dahulu.' }, 401)
    if (!(await isActiveUser(session.user.id, db))) return respond({ success: false, message: 'Akun Anda dibatasi.' }, 403)

    const items = await db.conversation.findMany({
      where: {
        requestStatus: 'PENDING',
        requesterId: { not: session.user.id },
        participants: { some: { userId: session.user.id } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      include: {
        participants: {
          include: {
            user: { select: { id: true, username: true, displayName: true, avatar: true, lastActiveAt: true } },
          },
        },
        messages: {
          take: 1,
          orderBy: { createdAt: 'asc' },
          include: {
            sender: { select: { id: true, username: true, displayName: true } },
            media: true,
          },
        },
      },
    })

    return respond({
      success: true,
      data: items.map((item) => ({
        id: item.id,
        createdAt: item.createdAt,
        requester: item.participants.find((participant) => participant.userId === item.requesterId)?.user ?? null,
        firstMessage: item.messages[0] ?? null,
      })),
    })
  } catch (error) {
    console.error('GET_DM_REQUESTS_ERROR:', error)
    return respond({ success: false, message: 'Gagal memuat permintaan pesan.' }, 500)
  }
  })
}

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return respond({ success: false, message: 'Silakan login terlebih dahulu.' }, 401)
    if (!(await isActiveUser(session.user.id, db))) return respond({ success: false, message: 'Akun Anda dibatasi.' }, 403)

    let body: unknown
    try { body = await req.json() } catch { return respond({ success: false, message: 'Format JSON tidak valid.' }, 400) }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return respond({ success: false, message: 'Data permintaan tidak valid.' }, 400)
    }

    const payload = body as Record<string, unknown>
    const conversationId = typeof payload.conversationId === 'string' ? payload.conversationId.trim() : ''
    const action = payload.action
    if (!conversationId || !['accept', 'decline'].includes(String(action))) {
      return respond({ success: false, message: 'Aksi permintaan tidak valid.' }, 400)
    }

    const nextStatus = action === 'accept' ? 'ACCEPTED' : 'DECLINED'
    const result = await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: session.user.id },
        select: { isBanned: true },
      })
      if (!actor || actor.isBanned) return { error: 'USER_UNAVAILABLE' as const }

      const conversation = await tx.conversation.findFirst({
        where: {
          id: conversationId,
          isGroup: false,
          requestStatus: 'PENDING',
          requesterId: { not: session.user.id },
          participants: { some: { userId: session.user.id } },
        },
        select: {
          id: true,
          requesterId: true,
          participants: { select: { userId: true } },
        },
      })
      if (!conversation || conversation.participants.length !== 2) {
        return { error: 'NOT_FOUND' as const }
      }

      if (action === 'accept') {
        const otherUserId = conversation.participants.find(
          (participant) => participant.userId !== session.user.id
        )?.userId
        if (!otherUserId) return { error: 'NOT_FOUND' as const }

        const blocked = await tx.userBlock.findFirst({
          where: {
            OR: [
              { blockerId: session.user.id, blockedId: otherUserId },
              { blockerId: otherUserId, blockedId: session.user.id },
            ],
          },
          select: { id: true },
        })
        if (blocked) return { error: 'BLOCKED' as const }
      }

      const changed = await tx.conversation.updateMany({
        where: {
          id: conversation.id,
          requestStatus: 'PENDING',
          requesterId: { not: session.user.id },
          participants: { some: { userId: session.user.id } },
        },
        data: { requestStatus: nextStatus },
      })
      if (changed.count !== 1) return { error: 'NOT_FOUND' as const }

      return { data: { id: conversation.id, requestStatus: nextStatus } }
    }, { isolationLevel: 'Serializable' })

    if ('error' in result) {
      if (result.error === 'USER_UNAVAILABLE') {
        return respond({ success: false, message: 'Akun Anda dibatasi.' }, 403)
      }
      if (result.error === 'BLOCKED') {
        return respond({ success: false, message: 'Permintaan tidak dapat diterima karena ada hubungan blokir.' }, 403)
      }
      return respond({ success: false, message: 'Permintaan pesan tidak ditemukan atau sudah diproses.' }, 404)
    }

    return respond({ success: true, data: result.data })
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2034'
    ) {
      return respond({ success: false, message: 'Permintaan pesan berubah bersamaan. Muat ulang lalu coba lagi.' }, 409)
    }
    console.error('UPDATE_DM_REQUEST_ERROR:', error)
    return respond({ success: false, message: 'Gagal memperbarui permintaan pesan.' }, 500)
  }
  })
}
