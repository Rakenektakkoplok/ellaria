
import { NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { Prisma } from '@prisma/client'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { publishConversationEvent } from '@/lib/realtime/ably'
import { updateConversationStreak } from '@/lib/messages/streak'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

type Context = {
  params: Promise<{
    id: string
  }>
}

function response(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  })
}

export async function POST(req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

  try {
    const session = await getServerSession(createAuthOptions(db))
    const senderId = session?.user?.id

    if (!senderId) {
      return response(
        { success: false, message: 'Silakan login terlebih dahulu.' },
        401
      )
    }

    if (!(await isActiveUser(senderId))) {
      return response(
        { success: false, message: 'Akun tidak dapat membalas Story.' },
        403
      )
    }

    const storyId = routeParams.id

    if (!storyId) {
      return response(
        { success: false, message: 'Story tidak valid.' },
        400
      )
    }

    let body: unknown

    try {
      body = await req.json()
    } catch {
      return response(
        { success: false, message: 'Format permintaan tidak valid.' },
        400
      )
    }

    let rawContent: unknown = ''

    if (body && typeof body === 'object' && !Array.isArray(body)) {
      rawContent = (body as Record<string, unknown>).content
    }

    const content =
      typeof rawContent === 'string' ? rawContent.trim() : ''

    if (!content || content.length > 1000) {
      return response(
        {
          success: false,
          message: 'Balasan wajib diisi dan maksimal 1.000 karakter.',
        },
        400
      )
    }

    const [sender, story] = await Promise.all([
      db.user.findUnique({
        where: { id: senderId },
        select: { id: true, isBanned: true },
      }),
      db.story.findUnique({
        where: { id: storyId },
        select: {
          id: true,
          userId: true,
          mediaUrl: true,
          mediaType: true,
          caption: true,
          visibility: true,
          isArchived: true,
          expiresAt: true,
          user: {
            select: {
              id: true,
              isBanned: true,
            },
          },
        },
      }),
    ])

    if (!sender || sender.isBanned) {
      return response(
        { success: false, message: 'Akun tidak dapat mengirim pesan.' },
        403
      )
    }

    if (
      !story ||
      story.isArchived ||
      story.expiresAt <= new Date() ||
      story.user.isBanned
    ) {
      return response(
        { success: false, message: 'Story sudah tidak tersedia.' },
        404
      )
    }

    if (story.userId === senderId) {
      return response(
        { success: false, message: 'Kamu tidak bisa membalas Story sendiri.' },
        400
      )
    }

    if (story.visibility === 'PRIVATE') {
      return response(
        { success: false, message: 'Story ini tidak menerima balasan.' },
        403
      )
    }

    if (story.visibility === 'FOLLOWERS') {
      const follows = await db.follow.findFirst({
        where: {
          followerId: senderId,
          followingId: story.userId,
        },
        select: { id: true },
      })

      if (!follows) {
        return response(
          { success: false, message: 'Kamu tidak memiliki akses ke Story ini.' },
          403
        )
      }
    }

    const blocked = await db.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: senderId, blockedId: story.userId },
          { blockerId: story.userId, blockedId: senderId },
        ],
      },
      select: { id: true },
    })

    if (blocked) {
      return response(
        { success: false, message: 'DM tidak tersedia karena pembatasan blokir.' },
        403
      )
    }

    const conversation = await db.$transaction(
      async (tx) => {
        const existing = await tx.conversation.findFirst({
          where: {
            isGroup: false,
            participants: {
              some: { userId: senderId },
              every: {
                userId: { in: [senderId, story.userId] },
              },
            },
          },
          select: {
            id: true,
            requestStatus: true,
            requesterId: true,
            _count: { select: { messages: true } },
            participants: {
              select: { userId: true },
            },
          },
        })

        if (
          existing &&
          existing.participants.length === 2 &&
          existing.participants.some(
            (participant) => participant.userId === story.userId
          )
        ) {
          return existing
        }

        return tx.conversation.create({
          data: {
            requestStatus: 'PENDING',
            requesterId: senderId,
            participants: {
              create: [
                { userId: senderId },
                { userId: story.userId },
              ],
            },
          },
          select: {
            id: true,
            requestStatus: true,
            requesterId: true,
            _count: { select: { messages: true } },
            participants: {
              select: { userId: true },
            },
          },
        })
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    )

    const message = await db.$transaction(async (tx) => {
      const currentSender = await tx.user.findUnique({
        where: { id: senderId },
        select: { isBanned: true },
      })
      if (!currentSender || currentSender.isBanned) {
        throw new Error('STORY_REPLY_SENDER_UNAVAILABLE')
      }

      const currentStory = await tx.story.findUnique({
        where: { id: storyId },
        select: {
          id: true,
          userId: true,
          visibility: true,
          isArchived: true,
          expiresAt: true,
          user: { select: { isBanned: true } },
        },
      })
      if (
        !currentStory ||
        currentStory.isArchived ||
        currentStory.expiresAt <= new Date() ||
        currentStory.user.isBanned ||
        currentStory.userId !== story.userId
      ) {
        throw new Error('STORY_REPLY_STORY_UNAVAILABLE')
      }

      if (currentStory.visibility === 'PRIVATE') {
        throw new Error('STORY_REPLY_STORY_UNAVAILABLE')
      }
      if (currentStory.visibility === 'FOLLOWERS') {
        const currentFollow = await tx.follow.findUnique({
          where: {
            followerId_followingId: {
              followerId: senderId,
              followingId: currentStory.userId,
            },
          },
          select: { id: true },
        })
        if (!currentFollow) throw new Error('STORY_REPLY_STORY_UNAVAILABLE')
      }

      const currentBlock = await tx.userBlock.findFirst({
        where: {
          OR: [
            { blockerId: senderId, blockedId: currentStory.userId },
            { blockerId: currentStory.userId, blockedId: senderId },
          ],
        },
        select: { id: true },
      })
      if (currentBlock) throw new Error('STORY_REPLY_BLOCKED')

      const currentConversationParticipants = await tx.conversationParticipant.findMany({
        where: { conversationId: conversation.id },
        select: { userId: true },
      })
      if (
        currentConversationParticipants.length !== 2 ||
        !currentConversationParticipants.some((item) => item.userId === senderId) ||
        !currentConversationParticipants.some((item) => item.userId === currentStory.userId)
      ) {
        throw new Error('STORY_REPLY_CONVERSATION_UNAVAILABLE')
      }

      const currentConversation = await tx.conversation.findUnique({
        where: { id: conversation.id },
        select: {
          requestStatus: true,
          requesterId: true,
          _count: { select: { messages: true } },
        },
      })

      if (
        !currentConversation ||
        currentConversation.requestStatus === 'DECLINED'
      ) {
        throw new Error('STORY_REPLY_REQUEST_UNAVAILABLE')
      }

      const isPendingRequest =
        currentConversation.requestStatus === 'PENDING'

      if (
        isPendingRequest &&
        (currentConversation.requesterId !== senderId ||
          currentConversation._count.messages > 0)
      ) {
        throw new Error('STORY_REPLY_REQUEST_PENDING')
      }

      const created = await tx.directMessage.create({
        data: {
          conversationId: conversation.id,
          senderId,
          content,
          messageType: 'STORY_REPLY',
          ...(!isPendingRequest
            ? {
                media: {
                  create: {
                    id: randomUUID(),
                    type: story.mediaType,
                    url: story.mediaUrl,
                    thumbnailUrl:
                      story.mediaType === 'VIDEO' ? story.mediaUrl : null,
                  },
                },
              }
            : {}),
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

      await tx.conversation.update({
        where: { id: conversation.id },
        data: { lastMessageAt: created.createdAt },
      })

      return created
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })

    let streak: Record<string, unknown> = {
      qualified: false,
      reason: 'not_processed',
    }

    try {
      streak = await updateConversationStreak({
        conversationId: conversation.id,
        senderId,
        messageId: message.id,
      }, db)

      if (streak.streakUpdated) {
        await publishConversationEvent(
          conversation.id,
          'streak:updated',
          { streak }
        )
      }
    } catch (error) {
      console.error('STORY_REPLY_STREAK_ERROR:', error)
    }

    let realtimePublished = true

    try {
      await publishConversationEvent(
        conversation.id,
        'message:new',
        { message }
      )
    } catch (error) {
      realtimePublished = false
      console.error('STORY_REPLY_REALTIME_ERROR:', error)
    }

    return response(
      {
        success: true,
        conversationId: conversation.id,
        data: message,
        streak,
        realtimePublished,
      },
      201
    )
  } catch (error) {
    if (
      error instanceof Error &&
      ['STORY_REPLY_SENDER_UNAVAILABLE', 'STORY_REPLY_STORY_UNAVAILABLE', 'STORY_REPLY_BLOCKED', 'STORY_REPLY_CONVERSATION_UNAVAILABLE'].includes(error.message)
    ) {
      return response(
        { success: false, message: 'Story, akun, atau izin percakapan sudah tidak tersedia. Muat ulang lalu coba lagi.' },
        403
      )
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      return response(
        { success: false, message: 'Percakapan atau izin akses berubah bersamaan. Muat ulang lalu coba lagi.' },
        409
      )
    }

    if (error instanceof Error && error.message === 'STORY_REPLY_REQUEST_PENDING') {
      return response(
        {
          success: false,
          message: 'Balasan pembuka sudah dikirim. Tunggu sampai penerima menerima permintaan pesan sebelum mengirim balasan lagi.',
        },
        403
      )
    }

    if (error instanceof Error && error.message === 'STORY_REPLY_REQUEST_UNAVAILABLE') {
      return response(
        { success: false, message: 'Permintaan pesan ini tidak tersedia.' },
        403
      )
    }

    console.error('CREATE_STORY_REPLY_ERROR:', error)

    return response(
      { success: false, message: 'Gagal mengirim balasan Story.' },
      500
    )
  }
  })
}
    
