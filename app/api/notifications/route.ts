
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Prisma, Role } from '@prisma/client'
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

function isPlainObject(
  value: unknown
): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false

  const prototype = Object.getPrototypeOf(value)

  return prototype === Object.prototype || prototype === null
}

function isJsonValue(
  value: unknown,
  depth = 0
): value is Prisma.InputJsonValue {
  if (depth > 10) return false

  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return true
  }

  if (typeof value === 'number') {
    return Number.isFinite(value)
  }

  if (Array.isArray(value)) {
    return value.every((item) => isJsonValue(item, depth + 1))
  }

  if (isPlainObject(value)) {
    return Object.values(value).every((item) =>
      isJsonValue(item, depth + 1)
    )
  }

  return false
}

async function getAuthenticatedSession(db: import('@prisma/client').PrismaClient) {
  const session = await getServerSession(createAuthOptions(db))

  if (!session?.user?.id) return null

  return session
}

async function hasNotificationPermission(userId: string, db: import('@prisma/client').PrismaClient) {
  const actor = await db.user.findUnique({
    where: { id: userId },
    select: {
      isBanned: true,
      role: true,
      userRoles: { select: { role: true } },
    },
  })

  if (!actor || actor.isBanned) return false

  const roles = new Set<Role>([
    actor.role,
    ...actor.userRoles.map((item) => item.role),
  ])

  return [Role.FOUNDER, Role.ADMIN, Role.MODERATOR].some((role) =>
    roles.has(role)
  )
}

// GET: Mengambil notifikasi milik pengguna yang sedang login.
export async function GET(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getAuthenticatedSession(db)

    if (!session) {
      return jsonResponse(
        {
          success: false,
          message: 'Silakan login terlebih dahulu.',
        },
        401
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return jsonResponse({ success: false, message: 'Akun tidak dapat mengakses notifikasi.' }, 403)
    }

    const { searchParams } = new URL(req.url)
    const unreadParam = searchParams.get('unread')
    const limitParam = searchParams.get('limit')

    if (
      unreadParam !== null &&
      unreadParam !== 'true' &&
      unreadParam !== 'false'
    ) {
      return jsonResponse(
        {
          success: false,
          message: 'Parameter unread tidak valid.',
        },
        400
      )
    }

    const parsedLimit =
      limitParam === null ? 20 : Number(limitParam)

    if (
      !Number.isInteger(parsedLimit) ||
      parsedLimit < 1 ||
      parsedLimit > 50
    ) {
      return jsonResponse(
        {
          success: false,
          message: 'Limit harus berupa angka antara 1 dan 50.',
        },
        400
      )
    }

    const notifications = await db.notification.findMany({
      where: {
        userId: session.user.id,
        ...(unreadParam === 'true' ? { isRead: false } : {}),
        ...(unreadParam === 'false' ? { isRead: true } : {}),
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: parsedLimit,
    })

    const unreadCount = await db.notification.count({
      where: {
        userId: session.user.id,
        isRead: false,
      },
    })

    return jsonResponse({
      success: true,
      notifications,
      unreadCount,
    })
  } catch (error) {
    console.error('GET NOTIFICATIONS ERROR:', error)

    return jsonResponse(
      {
        success: false,
        message: 'Gagal mengambil notifikasi.',
      },
      500
    )
  }
  })
}

// POST: Membuat notifikasi untuk pengguna tertentu.
// Hanya FOUNDER, ADMIN, dan MODERATOR yang boleh menggunakannya.
export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getAuthenticatedSession(db)

    if (!session) {
      return jsonResponse(
        {
          success: false,
          message: 'Silakan login terlebih dahulu.',
        },
        401
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return jsonResponse({ success: false, message: 'Akun tidak dapat mengakses notifikasi.' }, 403)
    }

    if (!(await hasNotificationPermission(session.user.id, db))) {
      return jsonResponse(
        {
          success: false,
          message: 'Anda tidak memiliki izin membuat notifikasi.',
        },
        403
      )
    }

    let body: unknown

    try {
      body = await req.json()
    } catch {
      return jsonResponse(
        {
          success: false,
          message: 'Format JSON tidak valid.',
        },
        400
      )
    }

    if (!isPlainObject(body)) {
      return jsonResponse(
        {
          success: false,
          message: 'Data permintaan tidak valid.',
        },
        400
      )
    }

    const userId =
      typeof body.userId === 'string' ? body.userId.trim() : ''

    const title =
      typeof body.title === 'string' ? body.title.trim() : ''

    const message =
      typeof body.message === 'string' ? body.message.trim() : ''

    const type =
      typeof body.type === 'string'
        ? body.type.trim()
        : 'SYSTEM'

    if (!userId) {
      return jsonResponse(
        {
          success: false,
          message: 'Penerima notifikasi diperlukan.',
        },
        400
      )
    }

    if (!title || title.length > 120) {
      return jsonResponse(
        {
          success: false,
          message: 'Judul wajib diisi dan maksimal 120 karakter.',
        },
        400
      )
    }

    if (!message || message.length > 500) {
      return jsonResponse(
        {
          success: false,
          message: 'Pesan wajib diisi dan maksimal 500 karakter.',
        },
        400
      )
    }

    if (!type || type.length > 50) {
      return jsonResponse(
        {
          success: false,
          message: 'Tipe notifikasi tidak valid.',
        },
        400
      )
    }

    let safeData: Prisma.InputJsonValue | undefined

    if (body.data !== undefined && body.data !== null) {
      if (!isJsonValue(body.data)) {
        return jsonResponse(
          {
            success: false,
            message: 'Data tambahan harus berupa JSON yang valid.',
          },
          400
        )
      }

      let serializedData: string

      try {
        serializedData = JSON.stringify(body.data)
      } catch {
        return jsonResponse(
          {
            success: false,
            message: 'Data tambahan tidak dapat diproses.',
          },
          400
        )
      }

      if (serializedData.length > 4096) {
        return jsonResponse(
          {
            success: false,
            message: 'Data tambahan terlalu besar.',
          },
          400
        )
      }

      safeData = body.data
    }

    const created = await db.$transaction(async (tx) => {
      // Recheck the sender's live account and roles at write time; session
      // claims can outlive a permission change.
      const [actor, recipient] = await Promise.all([
        tx.user.findUnique({
          where: { id: session.user.id },
          select: {
            isBanned: true,
            role: true,
            userRoles: { select: { role: true } },
          },
        }),
        tx.user.findUnique({
          where: { id: userId },
          select: { id: true },
        }),
      ])

      const roles = new Set<Role>([
        ...(actor ? [actor.role, ...actor.userRoles.map((item) => item.role)] : []),
      ])
      const allowed = Boolean(
        actor &&
        !actor.isBanned &&
        [Role.FOUNDER, Role.ADMIN, Role.MODERATOR].some((role) => roles.has(role))
      )

      if (!allowed) return { error: 'FORBIDDEN' as const }
      if (!recipient) return { error: 'RECIPIENT_NOT_FOUND' as const }

      const notification = await tx.notification.create({
        data: {
          userId: recipient.id,
          type,
          title,
          message,
          ...(safeData !== undefined ? { data: safeData } : {}),
        },
      })

      return { notification }
    }, { isolationLevel: 'Serializable' })

    if ('error' in created) {
      return jsonResponse(
        {
          success: false,
          message: created.error === 'FORBIDDEN'
            ? 'Izin membuat notifikasi sudah tidak tersedia.'
            : 'Penerima tidak ditemukan.',
        },
        created.error === 'FORBIDDEN' ? 403 : 404
      )
    }

    const notification = created.notification

    return jsonResponse(
      {
        success: true,
        notification,
      },
      201
    )
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2034'
    ) {
      return jsonResponse(
        {
          success: false,
          message: 'Permintaan notifikasi sedang diproses. Periksa kembali sebelum mencoba lagi.',
        },
        409
      )
    }

    console.error('CREATE NOTIFICATION ERROR:', error)

    return jsonResponse(
      {
        success: false,
        message: 'Gagal membuat notifikasi.',
      },
      500
    )
  }
  })
}

// PATCH: Menandai satu atau semua notifikasi sebagai sudah dibaca.
export async function PATCH(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getAuthenticatedSession(db)

    if (!session) {
      return jsonResponse(
        {
          success: false,
          message: 'Silakan login terlebih dahulu.',
        },
        401
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return jsonResponse({ success: false, message: 'Akun tidak dapat mengakses notifikasi.' }, 403)
    }

    let body: unknown

    try {
      body = await req.json()
    } catch {
      return jsonResponse(
        {
          success: false,
          message: 'Format JSON tidak valid.',
        },
        400
      )
    }

    if (!isPlainObject(body)) {
      return jsonResponse(
        {
          success: false,
          message: 'Data permintaan tidak valid.',
        },
        400
      )
    }

    const notificationId =
      typeof body.notificationId === 'string'
        ? body.notificationId.trim()
        : ''

    if (body.notificationId !== undefined && !notificationId) {
      return jsonResponse(
        {
          success: false,
          message: 'ID notifikasi tidak valid.',
        },
        400
      )
    }

    const result = await db.notification.updateMany({
      where: {
        userId: session.user.id,
        isRead: false,
        ...(notificationId ? { id: notificationId } : {}),
      },
      data: {
        isRead: true,
      },
    })

    if (notificationId && result.count === 0) {
      return jsonResponse(
        {
          success: false,
          message: 'Notifikasi tidak ditemukan atau sudah dibaca.',
        },
        404
      )
    }

    return jsonResponse({
      success: true,
      updatedCount: result.count,
      message: notificationId
        ? 'Notifikasi ditandai sudah dibaca.'
        : 'Semua notifikasi ditandai sudah dibaca.',
    })
  } catch (error) {
    console.error('PATCH NOTIFICATIONS ERROR:', error)

    return jsonResponse(
      {
        success: false,
        message: 'Gagal memperbarui notifikasi.',
      },
      500
    )
  }
  })
}

// DELETE: Menghapus notifikasi milik pengguna yang sedang login.
export async function DELETE(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getAuthenticatedSession(db)

    if (!session) {
      return jsonResponse(
        {
          success: false,
          message: 'Silakan login terlebih dahulu.',
        },
        401
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return jsonResponse({ success: false, message: 'Akun tidak dapat mengakses notifikasi.' }, 403)
    }

    const { searchParams } = new URL(req.url)
    const notificationId = searchParams.get('id')?.trim()

    if (!notificationId) {
      return jsonResponse(
        {
          success: false,
          message: 'ID notifikasi diperlukan.',
        },
        400
      )
    }

    const result = await db.notification.deleteMany({
      where: {
        id: notificationId,
        userId: session.user.id,
      },
    })

    if (result.count === 0) {
      return jsonResponse(
        {
          success: false,
          message: 'Notifikasi tidak ditemukan.',
        },
        404
      )
    }

    return jsonResponse({
      success: true,
      message: 'Notifikasi berhasil dihapus.',
    })
  } catch (error) {
    console.error('DELETE NOTIFICATIONS ERROR:', error)

    return jsonResponse(
      {
        success: false,
        message: 'Gagal menghapus notifikasi.',
      },
      500
    )
  }
  })
}
