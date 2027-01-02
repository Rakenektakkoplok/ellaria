
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Prisma } from '@prisma/client'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

const SETTING_PREFIX = 'notification_preferences:'

const DEFAULT_PREFERENCES = {
  enabled: false,
  categories: {
    privateMessages: false,
    groupMessages: false,
    latestPosts: false,
    commentsReplies: false,
    communityActivity: false,
    comicUpdates: false,
    announcements: false,
    rankingsAchievements: false,
    shopTransactions: false,
  },
  doNotDisturb: {
    enabled: false,
    start: '22:00',
    end: '07:00',
  },
  timeZone: 'UTC',
  sound: false,
  vibration: false,
  hideContent: true,
}

type Preferences = typeof DEFAULT_PREFERENCES

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store, max-age=0',
    },
  })
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

function isValidTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return true
  } catch {
    return false
  }
}

function normalizePreferences(value: unknown): Preferences | null {
  if (!isObject(value)) return null

  const categories = isObject(value.categories) ? value.categories : {}
  const dnd = isObject(value.doNotDisturb) ? value.doNotDisturb : {}

  const readBoolean = (input: unknown, fallback: boolean) =>
    typeof input === 'boolean' ? input : fallback

  return {
    enabled: readBoolean(value.enabled, DEFAULT_PREFERENCES.enabled),

    categories: {
      privateMessages: readBoolean(categories.privateMessages, false),
      groupMessages: readBoolean(categories.groupMessages, false),
      latestPosts: readBoolean(categories.latestPosts, false),
      commentsReplies: readBoolean(categories.commentsReplies, false),
      communityActivity: readBoolean(categories.communityActivity, false),
      comicUpdates: readBoolean(categories.comicUpdates, false),
      announcements: readBoolean(categories.announcements, false),
      rankingsAchievements: readBoolean(categories.rankingsAchievements, false),
      shopTransactions: readBoolean(categories.shopTransactions, false),
    },

    doNotDisturb: {
      enabled: readBoolean(dnd.enabled, false),
      start: isTime(dnd.start) ? dnd.start : '22:00',
      end: isTime(dnd.end) ? dnd.end : '07:00',
    },
    timeZone: typeof value.timeZone === 'string' && value.timeZone.length <= 100
      ? isValidTimeZone(value.timeZone) ? value.timeZone : 'UTC'
      : 'UTC',

    sound: readBoolean(value.sound, false),
    vibration: readBoolean(value.vibration, false),
    hideContent: readBoolean(value.hideContent, true),
  }
}

async function getUserId(db: import('@prisma/client').PrismaClient) {
  const session = await getServerSession(createAuthOptions(db))
  return session?.user?.id || null
}

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const userId = await getUserId(db)

    if (!userId) {
      return json(
        { success: false, message: 'Silakan login terlebih dahulu.' },
        401
      )
    }

    if (!(await isActiveUser(userId, db))) {
      return json(
        { success: false, message: 'Akun tidak dapat mengakses pengaturan notifikasi.' },
        403
      )
    }

    const setting = await db.siteSetting.findUnique({
      where: { key: `${SETTING_PREFIX}${userId}` },
      select: { value: true },
    })

    const preferences = setting
      ? normalizePreferences(setting.value)
      : null

    return json({
      success: true,
      data: preferences || DEFAULT_PREFERENCES,
    })
  } catch (error) {
    console.error('GET NOTIFICATION PREFERENCES ERROR:', error)

    return json(
      { success: false, message: 'Gagal mengambil pengaturan notifikasi.' },
      500
    )
  }
  })
}

export async function PUT(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const userId = await getUserId(db)

    if (!userId) {
      return json(
        { success: false, message: 'Silakan login terlebih dahulu.' },
        401
      )
    }

    if (!(await isActiveUser(userId, db))) {
      return json(
        { success: false, message: 'Akun tidak dapat mengakses pengaturan notifikasi.' },
        403
      )
    }

    let body: unknown

    try {
      body = await req.json()
    } catch {
      return json(
        { success: false, message: 'Format JSON tidak valid.' },
        400
      )
    }

    const preferences = normalizePreferences(body)

    if (!preferences) {
      return json(
        { success: false, message: 'Format pengaturan notifikasi tidak valid.' },
        400
      )
    }

    const key = `${SETTING_PREFIX}${userId}`

    await db.siteSetting.upsert({
      where: { key },
      create: {
        key,
        value: preferences as unknown as Prisma.InputJsonValue,
      },
      update: {
        value: preferences as unknown as Prisma.InputJsonValue,
      },
    })

    return json({
      success: true,
      message: 'Pengaturan notifikasi berhasil disimpan.',
      data: preferences,
    })
  } catch (error) {
    console.error('SAVE NOTIFICATION PREFERENCES ERROR:', error)

    return json(
      { success: false, message: 'Gagal menyimpan pengaturan notifikasi.' },
      500
    )
  }
  })
}
