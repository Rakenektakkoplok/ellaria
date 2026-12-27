import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'private, no-store, max-age=0' }

function respond(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers })
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) return respond({ success: false, message: 'Silakan login terlebih dahulu.' }, 401)
    if (!(await isActiveUser(session.user.id))) return respond({ success: false, message: 'Akun Anda dibatasi.' }, 403)

    const items = await prisma.conversation.findMany({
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
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) return respond({ success: false, message: 'Silakan login terlebih dahulu.' }, 401)
    if (!(await isActiveUser(session.user.id))) return respond({ success: false, message: 'Akun Anda dibatasi.' }, 403)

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
    const updateResult = await prisma.conversation.updateMany({
      where: {
        id: conversationId,
        requestStatus: 'PENDING',
        requesterId: { not: session.user.id },
        participants: { some: { userId: session.user.id } },
      },
      data: { requestStatus: nextStatus },
    })

    if (updateResult.count === 0) {
      return respond({ success: false, message: 'Permintaan pesan tidak ditemukan atau sudah diproses.' }, 404)
    }

    const updated = await prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { id: true, requestStatus: true },
    })

    return respond({ success: true, data: updated })
  } catch (error) {
    console.error('UPDATE_DM_REQUEST_ERROR:', error)
    return respond({ success: false, message: 'Gagal memperbarui permintaan pesan.' }, 500)
  }
}
