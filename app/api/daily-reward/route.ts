
import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import type { PrismaClient } from '@prisma/client'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
import { WalletService } from '@/lib/coins/wallet.service'
import { shouldSendNotification } from '@/lib/notifications/shouldSendNotification'

const DEFAULT_TIMEZONE = 'Asia/Jakarta'
const DAY_MS = 24 * 60 * 60 * 1000

function privateJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers)
  headers.set('Cache-Control', 'private, no-store, max-age=0')
  return NextResponse.json(body, { ...init, headers })
}

function getValidTimezone(timezone?: string | null): string {
  if (!timezone) return DEFAULT_TIMEZONE

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone })
    return timezone
  } catch {
    return DEFAULT_TIMEZONE
  }
}

function getLocalClaimDate(timezone: string, now = new Date()): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)

  const year = Number(parts.find((part) => part.type === 'year')?.value)
  const month = Number(parts.find((part) => part.type === 'month')?.value)
  const day = Number(parts.find((part) => part.type === 'day')?.value)

  return new Date(Date.UTC(year, month - 1, day))
}

function getPreviousDate(date: Date): Date {
  return new Date(date.getTime() - DAY_MS)
}

async function getStreak(
  userId: string,
  referenceDate: Date,
  client: PrismaClient | Prisma.TransactionClient
): Promise<number> {
  const claims = await client.userDailyReward.findMany({
    where: {
      userId,
      claimDate: {
        lt: referenceDate,
      },
    },
    orderBy: {
      claimDate: 'desc',
    },
    select: {
      claimDate: true,
    },
  })

  if (claims.length === 0) return 1

  const yesterday = getPreviousDate(referenceDate)

  if (claims[0].claimDate.getTime() !== yesterday.getTime()) {
    return 1
  }

  let streak = 1

  for (let i = 0; i < claims.length - 1; i++) {
    const current = claims[i].claimDate.getTime()
    const previous = claims[i + 1].claimDate.getTime()

    if (Math.round((current - previous) / DAY_MS) === 1) {
      streak++
    } else {
      break
    }
  }

  return streak + 1
}

async function getUserTimezone(userId: string, db: PrismaClient): Promise<string> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { timezone: true },
  })

  return getValidTimezone(user?.timezone)
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  )
}

async function getRewardDetails(reward: { item: string | null; frame: string | null; title: string | null; banner: string | null }, db: PrismaClient | Prisma.TransactionClient) {
  const [item, frame, title, banner] = await Promise.all([
    reward.item ? db.inventoryItem.findUnique({ where: { id: reward.item }, select: { name: true } }) : null,
    reward.frame ? db.avatarFrame.findUnique({ where: { id: reward.frame }, select: { name: true } }) : null,
    reward.title ? db.title.findUnique({ where: { id: reward.title }, select: { name: true } }) : null,
    reward.banner ? db.profileBanner.findUnique({ where: { id: reward.banner }, select: { name: true } }) : null,
  ])
  return { item: item?.name ?? null, frame: frame?.name ?? null, title: title?.name ?? null, banner: banner?.name ?? null }
}

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return privateJson(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return privateJson(
        { success: false, message: 'Akun tidak dapat melakukan tindakan ini.' },
        { status: 403 }
      )
    }

    const timezone = await getUserTimezone(session.user.id, db)
    const today = getLocalClaimDate(timezone)

    const existingClaim = await db.userDailyReward.findUnique({
      where: {
        userId_claimDate: {
          userId: session.user.id,
          claimDate: today,
        },
      },
      include: {
        reward: true,
      },
    })

    if (existingClaim) {
      // Include today's claim when calculating the current streak.
      const streak = await getStreak(session.user.id, today, db)

      return privateJson({
        success: true,
        data: {
          claimed: true,
          reward: existingClaim.reward,
          rewardDetails: await getRewardDetails(existingClaim.reward, db),
          claimedAt: existingClaim.claimedAt,
          streak,
        },
      })
    }

    const streak = await getStreak(session.user.id, today, db)
    const day = ((streak - 1) % 7) + 1

    const reward = await db.dailyReward.findFirst({
      where: { day },
      orderBy: { createdAt: 'asc' },
    })

    return privateJson({
      success: true,
      data: {
        claimed: false,
        streak,
        day,
        reward,
        rewardDetails: reward ? await getRewardDetails(reward, db) : null,
      },
    })
  } catch (error) {
    console.error('Daily reward GET error:', error)

    return privateJson(
      { success: false, message: 'Gagal memuat daily reward' },
      { status: 500 }
    )
  }
  })
}

export async function POST() {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return privateJson(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return privateJson(
        { success: false, message: 'Akun tidak dapat melakukan tindakan ini.' },
        { status: 403 }
      )
    }

    const timezone = await getUserTimezone(session.user.id, db)
    const today = getLocalClaimDate(timezone)

    const result = await db.$transaction(async (tx) => {
      const account = await tx.user.findUnique({
        where: { id: session.user.id },
        select: { isBanned: true },
      })
      if (!account || account.isBanned) throw new Error('DAILY_REWARD_ACCESS_REVOKED')

      const existingClaim = await tx.userDailyReward.findUnique({
        where: {
          userId_claimDate: {
            userId: session.user.id,
            claimDate: today,
          },
        },
      })

      if (existingClaim) {
        throw new Error('ALREADY_CLAIMED')
      }

      const streak = await getStreak(session.user.id, today, tx)
      const day = ((streak - 1) % 7) + 1

      const reward = await tx.dailyReward.findFirst({
        where: { day },
        orderBy: { createdAt: 'asc' },
      })

      if (!reward) {
        throw new Error('REWARD_NOT_FOUND')
      }

      if (
        !Number.isSafeInteger(reward.coins) || reward.coins < 0 ||
        !Number.isSafeInteger(reward.exp) || reward.exp < 0
      ) {
        throw new Error('INVALID_REWARD_CONFIG')
      }

      await tx.userDailyReward.create({
        data: {
          userId: session.user.id,
          rewardId: reward.id,
          claimDate: today,
        },
      })

      if (reward.coins > 0) {
        await WalletService.addCoinsInTransaction(
          tx,
          session.user.id,
          reward.coins,
          'REWARD',
          reward.id,
          `Daily Reward - Day ${day}`
        )
      }

      if (reward.exp > 0) {
        await tx.user.update({
          where: { id: session.user.id },
          data: {
            exp: {
              increment: reward.exp,
            },
          },
        })
      }

      if (reward.item) {
        const item = await tx.inventoryItem.findUnique({
          where: { id: reward.item },
          select: { id: true },
        })
        if (!item) throw new Error('REWARD_ITEM_NOT_FOUND')
        await tx.userInventory.create({
          data: { userId: session.user.id, itemId: item.id },
        })
      }

      if (reward.frame) {
        await tx.userAvatarFrame.upsert({
          where: { userId_frameId: { userId: session.user.id, frameId: reward.frame } },
          create: { userId: session.user.id, frameId: reward.frame },
          update: {},
        })
      }
      if (reward.title) {
        await tx.userTitle.upsert({
          where: { userId_titleId: { userId: session.user.id, titleId: reward.title } },
          create: { userId: session.user.id, titleId: reward.title },
          update: {},
        })
      }
      if (reward.banner) {
        await tx.userProfileBanner.upsert({
          where: { userId_bannerId: { userId: session.user.id, bannerId: reward.banner } },
          create: { userId: session.user.id, bannerId: reward.banner },
          update: {},
        })
      }

      return { reward, streak, day }
    })

    // Notification failure must not undo a successful reward claim.
    try {
      const shouldNotify = await shouldSendNotification(session.user.id, 'DAILY_REWARD', new Date(), db)

      if (shouldNotify) {
        await db.notification.create({
          data: {
            userId: session.user.id,
            type: 'DAILY_REWARD',
            title: 'Daily Reward',
            message: `Kamu berhasil mengklaim reward hari ke-${result.day}.`,
            data: {
              rewardId: result.reward.id,
              day: result.day,
              streak: result.streak,
            },
          },
        })
      }
    } catch (notificationError) {
      console.error('Daily reward notification error:', notificationError)
    }

    return privateJson({
      success: true,
      message: 'Daily reward berhasil diklaim',
      data: {
        claimed: true,
        reward: result.reward,
        rewardDetails: await getRewardDetails(result.reward, db),
        streak: result.streak,
        day: result.day,
      },
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'DAILY_REWARD_ACCESS_REVOKED') {
      return privateJson({ success: false, message: 'Akun tidak dapat mengklaim Daily Reward.' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'ALREADY_CLAIMED') {
      return privateJson(
        { success: false, message: 'Kamu sudah mengklaim reward hari ini' },
        { status: 409 }
      )
    }

    if (error instanceof Error && error.message === 'REWARD_ITEM_NOT_FOUND') {
      return privateJson(
        { success: false, message: 'Item hadiah sudah tidak tersedia.' },
        { status: 409 }
      )
    }

    if (error instanceof Error && error.message === 'INVALID_REWARD_CONFIG') {
      return privateJson(
        { success: false, message: 'Konfigurasi hadiah tidak valid. Silakan hubungi admin.' },
        { status: 409 }
      )
    }

    if (error instanceof Error && error.message === 'REWARD_NOT_FOUND') {
      return privateJson(
        { success: false, message: 'Reward tidak ditemukan' },
        { status: 404 }
      )
    }

    if (isUniqueConstraintError(error)) {
      return privateJson(
        { success: false, message: 'Kamu sudah mengklaim reward hari ini' },
        { status: 409 }
      )
    }

    console.error('Daily reward POST error:', error)

    return privateJson(
      { success: false, message: 'Gagal mengklaim daily reward' },
      { status: 500 }
    )
  }
  })
}
