
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

type Context = {
  params: Promise<{
    id: string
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

function getValidTimezone(timezone?: string | null) {
  if (!timezone) return 'Asia/Jakarta'

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone })
    return timezone
  } catch {
    return 'Asia/Jakarta'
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

export async function GET(_req: Request, { params }: Context) {
  return withRuntimePrisma(async (db) => {
  const routeParams = await params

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
    const conversationId = routeParams.id

    const conversation = await db.conversation.findUnique({
      where: { id: conversationId },
      select: { isGroup: true, requestStatus: true },
    })

    if (!conversation || conversation.isGroup || conversation.requestStatus !== 'ACCEPTED') {
      return jsonResponse(
        { success: false, message: 'Streak hanya tersedia pada percakapan pribadi yang sudah diterima.' },
        403
      )
    }

    const participants = await db.conversationParticipant.findMany({
      where: { conversationId },
      orderBy: { joinedAt: 'asc' },
      select: {
        userId: true,
        joinedAt: true,
        user: {
          select: {
            username: true,
            displayName: true,
            timezone: true,
          },
        },
      },
      take: 3,
    })

    if (
      participants.length !== 2 ||
      !participants.some((item) => item.userId === userId)
    ) {
      return jsonResponse(
        { success: false, message: 'Akses percakapan ditolak' },
        403
      )
    }

    const currentParticipant = participants.find(
      (item) => item.userId === userId
    )

    const other = participants.find(
      (item) => item.userId !== userId
    )

    if (!currentParticipant || !other) {
      return jsonResponse(
        { success: false, message: 'Percakapan tidak valid' },
        403
      )
    }

    const blocked = await db.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: userId, blockedId: other.userId },
          { blockerId: other.userId, blockedId: userId },
        ],
      },
      select: { id: true },
    })

    if (blocked) {
      return jsonResponse(
        { success: false, message: 'Akses percakapan ditolak' },
        403
      )
    }

    const now = new Date()

    // Harus sama dengan zona waktu acuan di lib/messages/streak.ts.
    const conversationTimezone = getValidTimezone(
      participants[0].user.timezone
    )

    const today = getLocalDate(conversationTimezone, now)

    const [streak, days, firstMessage] = await Promise.all([
      db.conversationStreak.findUnique({
        where: { conversationId },
      }),
      db.conversationStreakDay.findMany({
        where: { conversationId },
        orderBy: { localDate: 'desc' },
        take: 30,
        select: {
          userId: true,
          localDate: true,
          qualifiedMessageCount: true,
        },
      }),
      db.directMessage.findFirst({
        where: {
          conversationId,
          isDeleted: false,
        },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      }),
    ])

    const hasStartedChat = Boolean(firstMessage)

    const daysSinceLastQualification = streak?.lastQualifiedDate
      ? differenceInDays(today, streak.lastQualifiedDate)
      : null

    const streakStillValid =
      daysSinceLastQualification !== null &&
      daysSinceLastQualification >= 0 &&
      daysSinceLastQualification <= 1

    const isActive = Boolean(streak?.isActive && streakStillValid)

    const currentUserHasToday = days.some(
      (day) =>
        day.userId === userId &&
        day.localDate.getTime() === today.getTime()
    )

    const otherUserHasToday = days.some(
      (day) =>
        day.userId === other.userId &&
        day.localDate.getTime() === today.getTime()
    )

    let prompt: {
      type: string
      message: string
    } | null = null

    if (!isActive && hasStartedChat) {
      prompt = {
        type: 'BUILD_STREAK',
        message: `Ngobrol terus setiap hari bersama ${
          other.user.displayName || other.user.username
        } untuk membuat Streak!`,
      }
    } else if (
      isActive &&
      (!currentUserHasToday || !otherUserHasToday)
    ) {
      prompt = {
        type: 'KEEP_STREAK',
        message: 'Terus ngobrol hari ini untuk menjaga Streak kalian.',
      }
    }

    return jsonResponse({
      success: true,
      data: {
        currentStreak: isActive ? streak?.currentStreak ?? 0 : 0,
        longestStreak: streak?.longestStreak ?? 0,
        isActive,
        lastQualifiedDate: streak?.lastQualifiedDate ?? null,
        hasStartedChat,
        prompt,
        timezone: conversationTimezone,
        today: {
          currentUserHasSent: currentUserHasToday,
          otherUserHasSent: otherUserHasToday,
        },
        days,
      },
    })
  } catch (error) {
    console.error('GET_CONVERSATION_STREAK_ERROR:', error)

    return jsonResponse(
      { success: false, message: 'Gagal mengambil data streak' },
      500
    )
  }
  })
}
    
