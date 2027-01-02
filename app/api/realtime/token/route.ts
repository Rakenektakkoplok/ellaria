
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createHttpClient } from '@ably/pubsub-server'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Anda harus login' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json({ success: false, message: 'Akun tidak dapat mengakses realtime.' }, { status: 403 })
    }

    const body = await req.json().catch(() => null)
    const conversationId =
      typeof body?.conversationId === 'string'
        ? body.conversationId.trim()
        : ''

    if (!conversationId || conversationId.length > 128) {
      return NextResponse.json(
        { success: false, message: 'Conversation tidak valid' },
        { status: 400 }
      )
    }

    const participant = await db.conversationParticipant.findFirst({
      where: {
        conversationId,
        userId: session.user.id,
      },
      select: {
        conversationId: true,
      },
    })

    if (!participant) {
      return NextResponse.json(
        { success: false, message: 'Akses percakapan ditolak' },
        { status: 403 }
      )
    }

    const conversation = await db.conversation.findUnique({
      where: { id: conversationId },
      select: { isGroup: true },
    })

    const otherParticipants =
      await db.conversationParticipant.findMany({
        where: {
          conversationId,
          userId: { not: session.user.id },
        },
        select: {
          userId: true,
        },
        take: 2,
      })

    if (!conversation || (!conversation.isGroup && otherParticipants.length !== 1)) {
      return NextResponse.json(
        { success: false, message: 'Percakapan tidak valid' },
        { status: 403 }
      )
    }

    const otherUserId = otherParticipants[0]?.userId

    const blocked = conversation.isGroup ? null : await db.userBlock.findFirst({
      where: {
        OR: [
          {
            blockerId: session.user.id,
            blockedId: otherUserId!,
          },
          {
            blockerId: otherUserId!,
            blockedId: session.user.id,
          },
        ],
      },
      select: { id: true },
    })

    if (blocked) {
      return NextResponse.json(
        { success: false, message: 'Akses percakapan dibatasi' },
        { status: 403 }
      )
    }

    const apiKey = process.env.ABLY_API_KEY

    if (!apiKey) {
      console.error('ABLY_API_KEY belum dikonfigurasi')

      return NextResponse.json(
        { success: false, message: 'Realtime belum dikonfigurasi' },
        { status: 503 }
      )
    }

    const ably = createHttpClient({ key: apiKey })
    const channelName = `private-conversation:${conversationId}`

    const tokenRequest = await ably.auth.createTokenRequest({
      clientId: session.user.id,
      capability: JSON.stringify({
        [channelName]: ['subscribe', 'presence'],
      }),
    })

    return NextResponse.json(tokenRequest, {
      headers: {
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) {
    console.error('REALTIME_TOKEN_ERROR:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal membuat token realtime' },
      { status: 500 }
    )
  }
  })
}
    
