
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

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

export async function GET(req: Request) {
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
    const { searchParams } = new URL(req.url)

    const limitParam = searchParams.get('limit')
    const cursor = searchParams.get('cursor')?.trim() || undefined

    const limit = limitParam === null ? 20 : Number(limitParam)

    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      return jsonResponse(
        { success: false, message: 'Limit harus antara 1 dan 50' },
        400
      )
    }

    if (cursor) {
      const cursorAccess =
        await db.conversationParticipant.findFirst({
          where: {
            conversationId: cursor,
            userId,
          },
          select: { id: true },
        })

      if (!cursorAccess) {
        return jsonResponse(
          { success: false, message: 'Cursor tidak valid' },
          400
        )
      }
    }

    const conversations = await db.conversation.findMany({
      where: {
        AND: [
          { participants: { some: { userId } } },
          { OR: [{ requestStatus: 'ACCEPTED' }, { AND: [{ requestStatus: 'PENDING' }, { requesterId: userId }] }] },
        ],
      },
      orderBy: [
        { lastMessageAt: { sort: 'desc', nulls: 'last' } },
        { createdAt: 'desc' },
      ],
      take: limit + 1,
      ...(cursor
        ? {
            cursor: { id: cursor },
            skip: 1,
          }
        : {}),
      include: {
        participants: {
          include: {
            user: {
              select: {
                id: true,
                username: true,
                displayName: true,
                avatar: true,
                frames: { where: { isActive: true }, select: { frame: { select: { image: true, name: true } } }, take: 1 },
                role: true,
                userRoles: { select: { role: true } },
                lastActiveAt: true,
              },
            },
          },
        },
        messages: {
          take: 1,
          orderBy: { createdAt: 'desc' },
          include: {
            sender: {
              select: {
                id: true,
                username: true,
                displayName: true,
              },
            },
            media: true,
          },
        },
        streak: true,
      },
    })

    const hasMore = conversations.length > limit
    const items = conversations.slice(0, limit)

    const otherUserIds = items
      .map((conversation) =>
        conversation.participants.find(
          (participant) => participant.userId !== userId
        )?.userId
      )
      .filter((id): id is string => Boolean(id))

    const blocks = otherUserIds.length
      ? await db.userBlock.findMany({
          where: {
            OR: [
              {
                blockerId: userId,
                blockedId: { in: otherUserIds },
              },
              {
                blockerId: { in: otherUserIds },
                blockedId: userId,
              },
            ],
          },
          select: {
            blockerId: true,
            blockedId: true,
          },
        })
      : []

    const blockedUserIds = new Set(
      blocks.map((block) =>
        block.blockerId === userId
          ? block.blockedId
          : block.blockerId
      )
    )

    const data = await Promise.all(
      items.map(async (conversation) => {
        const ownParticipant = conversation.participants.find(
          (participant) => participant.userId === userId
        )

        const otherParticipant = conversation.participants.find(
          (participant) => participant.userId !== userId
        )

        const unreadCount = await db.directMessage.count({
          where: {
            conversationId: conversation.id,
            senderId: { not: userId },
            isDeleted: false,
            ...(ownParticipant?.lastReadAt
              ? {
                  createdAt: {
                    gt: ownParticipant.lastReadAt,
                  },
                }
              : {}),
          },
        })

        return {
          id: conversation.id,
          requestStatus: conversation.requestStatus,
          requesterId: conversation.requesterId,
          createdAt: conversation.createdAt,
          updatedAt: conversation.updatedAt,
          lastMessageAt: conversation.lastMessageAt,
          otherUser: otherParticipant?.user ?? null,
          isGroup: conversation.isGroup,
          groupName: conversation.groupName,
          memberCount: conversation.participants.length,
          createdById: conversation.createdById,
          members: conversation.participants.map((participant) => ({
            ...participant.user,
            role: participant.role,
            isOwner: participant.userId === (conversation.createdById || conversation.participants[0]?.userId),
          })),
          lastMessage: conversation.messages[0] ?? null,
          unreadCount,
          isBlocked: conversation.isGroup ? false : otherParticipant
            ? blockedUserIds.has(otherParticipant.userId)
            : false,
          streak: conversation.isGroup ? null : conversation.streak,
        }
      })
    )

    return jsonResponse({
      success: true,
      data,
      pagination: {
        limit,
        hasMore,
        nextCursor: hasMore
          ? items[items.length - 1]?.id ?? null
          : null,
      },
    })
  } catch (error) {
    console.error('GET_DIRECT_CONVERSATIONS_ERROR:', error)

    return jsonResponse(
      {
        success: false,
        message: 'Gagal mengambil daftar percakapan',
      },
      500
    )
  }
  })
}
    
