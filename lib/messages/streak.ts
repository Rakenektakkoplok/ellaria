
import 'server-only'

import type { PrismaClient } from '@prisma/client'

type UpdateStreakInput = {
  conversationId: string
  senderId: string
  messageId: string
}

const DEFAULT_TIMEZONE = 'Asia/Jakarta'
const MAX_TRANSACTION_RETRIES = 3

function getValidTimezone(timezone?: string | null) {
  if (!timezone) return DEFAULT_TIMEZONE

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone })
    return timezone
  } catch {
    return DEFAULT_TIMEZONE
  }
}

function getLocalDate(timezone: string, date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: getValidTimezone(timezone),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value])
  )

  return new Date(
    Date.UTC(
      Number(values.year),
      Number(values.month) - 1,
      Number(values.day)
    )
  )
}

function differenceInDays(first: Date, second: Date) {
  const firstDay = Date.UTC(
    first.getUTCFullYear(),
    first.getUTCMonth(),
    first.getUTCDate()
  )

  const secondDay = Date.UTC(
    second.getUTCFullYear(),
    second.getUTCMonth(),
    second.getUTCDate()
  )

  return Math.round((firstDay - secondDay) / 86400000)
}

function isQualifyingContent(content: string) {
  const normalized = content.trim().replace(/\s+/g, ' ')

  if (normalized.length < 2 || normalized.length > 5000) {
    return false
  }

  if (/^(.)\1{9,}$/u.test(normalized)) {
    return false
  }

  return true
}

function isSerializationConflict(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2034'
  )
}

export async function updateConversationStreak(input: UpdateStreakInput, db?: PrismaClient): Promise<{ qualified: boolean; reason?: string; streakUpdated?: boolean; currentStreak?: number; longestStreak?: number; isActive?: boolean }> {
  if (!db) {
    const { withRuntimePrisma } = await import('@/lib/db/cloudflare')
    return withRuntimePrisma((client) => updateConversationStreak(input, client))
  }
  const { conversationId, senderId, messageId } = input
  const message = await db.directMessage.findFirst({
    where: {
      id: messageId,
      conversationId,
      senderId,
      isDeleted: false,
      messageType: 'TEXT',
    },
    select: {
      id: true,
      content: true,
      createdAt: true,
    },
  })

  if (!message || !isQualifyingContent(message.content)) {
    return { qualified: false, reason: 'message_not_qualified' }
  }

  const participants = await db.conversationParticipant.findMany({
    where: { conversationId },
    orderBy: { joinedAt: 'asc' },
    select: {
      userId: true,
      user: {
        select: { timezone: true },
      },
    },
    take: 3,
  })

  if (
    participants.length !== 2 ||
    !participants.some((participant) => participant.userId === senderId)
  ) {
    return { qualified: false, reason: 'invalid_conversation' }
  }

  const other = participants.find(
    (participant) => participant.userId !== senderId
  )

  if (!other) {
    return { qualified: false, reason: 'invalid_participants' }
  }

  const normalizedContent = message.content
    .trim()
    .replace(/\s+/g, ' ')

  const recentMessages = await db.directMessage.findMany({
    where: {
      id: { not: message.id },
      conversationId,
      senderId,
      isDeleted: false,
      messageType: 'TEXT',
      createdAt: {
        gte: new Date(message.createdAt.getTime() - 60 * 1000),
        lt: message.createdAt,
      },
    },
    select: { content: true },
  })

  const duplicate = recentMessages.some(
    (item) =>
      item.content.trim().replace(/\s+/g, ' ') === normalizedContent
  )

  if (duplicate) {
    return { qualified: false, reason: 'repeated_message' }
  }

  // Zona waktu peserta pertama menjadi acuan hari bersama percakapan.
  const conversationTimezone = getValidTimezone(
    participants[0].user.timezone
  )

  const streakDate = getLocalDate(
    conversationTimezone,
    message.createdAt
  )

  for (
    let attempt = 1;
    attempt <= MAX_TRANSACTION_RETRIES;
    attempt++
  ) {
    try {
      return await db.$transaction(
        async (tx) => {
          const currentMessage = await tx.directMessage.findFirst({
            where: {
              id: messageId,
              conversationId,
              senderId,
              isDeleted: false,
              messageType: 'TEXT',
            },
            select: { content: true, createdAt: true },
          })
          if (!currentMessage || !isQualifyingContent(currentMessage.content)) {
            return { qualified: false, reason: 'message_no_longer_qualifies' }
          }

          const currentConversation = await tx.conversation.findUnique({
            where: { id: conversationId },
            select: { isGroup: true, requestStatus: true },
          })
          if (!currentConversation || currentConversation.isGroup || currentConversation.requestStatus !== 'ACCEPTED') {
            return { qualified: false, reason: 'conversation_access_revoked' }
          }

          const currentParticipants = await tx.conversationParticipant.findMany({
            where: { conversationId },
            select: { userId: true },
            take: 3,
          })
          if (
            currentParticipants.length !== 2 ||
            !currentParticipants.some((item) => item.userId === senderId) ||
            !currentParticipants.some((item) => item.userId === other.userId)
          ) {
            return { qualified: false, reason: 'conversation_membership_changed' }
          }

          const currentBlock = await tx.userBlock.findFirst({
            where: {
              OR: [
                { blockerId: senderId, blockedId: other.userId },
                { blockerId: other.userId, blockedId: senderId },
              ],
            },
            select: { id: true },
          })
          if (currentBlock) return { qualified: false, reason: 'conversation_blocked' }

          await tx.conversationStreakDay.upsert({
            where: {
              conversationId_userId_localDate: {
                conversationId,
                userId: senderId,
                localDate: streakDate,
              },
            },
            create: {
              conversationId,
              userId: senderId,
              localDate: streakDate,
              qualifiedMessageCount: 1,
            },
            update: {
              qualifiedMessageCount: { increment: 1 },
            },
          })

          const otherDay = await tx.conversationStreakDay.findUnique({
            where: {
              conversationId_userId_localDate: {
                conversationId,
                userId: other.userId,
                localDate: streakDate,
              },
            },
            select: { id: true },
          })

          if (!otherDay) {
            return {
              qualified: true,
              streakUpdated: false,
              reason: 'waiting_for_other_participant',
            }
          }

          const current = await tx.conversationStreak.findUnique({
            where: { conversationId },
          })

          if (
            current?.lastQualifiedDate &&
            differenceInDays(streakDate, current.lastQualifiedDate) < 0
          ) {
            return {
              qualified: true,
              streakUpdated: false,
              reason: 'stale_message',
            }
          }

          if (
            current?.lastQualifiedDate &&
            differenceInDays(streakDate, current.lastQualifiedDate) === 0
          ) {
            return {
              qualified: true,
              streakUpdated: false,
              currentStreak: current.currentStreak,
              longestStreak: current.longestStreak,
              isActive: current.isActive,
            }
          }

          const continues =
            current?.lastQualifiedDate &&
            differenceInDays(streakDate, current.lastQualifiedDate) === 1

          const nextStreak = continues
            ? (current?.currentStreak ?? 0) + 1
            : 1

          const active = nextStreak >= 1

          const updated = await tx.conversationStreak.upsert({
            where: { conversationId },
            create: {
              conversationId,
              currentStreak: 1,
              longestStreak: 1,
              lastQualifiedDate: streakDate,
              isActive: true,
            },
            update: {
              currentStreak: nextStreak,
              longestStreak: Math.max(
                current?.longestStreak ?? 0,
                nextStreak
              ),
              lastQualifiedDate: streakDate,
              isActive: active,
            },
          })

          return {
            qualified: true,
            streakUpdated: true,
            currentStreak: updated.currentStreak,
            longestStreak: updated.longestStreak,
            isActive: updated.isActive,
          }
        },
        {
          isolationLevel: 'Serializable',
        }
      )
    } catch (error) {
      if (
        !isSerializationConflict(error) ||
        attempt === MAX_TRANSACTION_RETRIES
      ) {
        throw error
      }
    }
  }

  return {
    qualified: false,
    reason: 'transaction_retry_exhausted',
  }
}
    
