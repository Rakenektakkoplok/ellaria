import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

function privateJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers)
  headers.set('Cache-Control', 'private, no-store, max-age=0')
  return NextResponse.json(body, { ...init, headers })
}

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))

    if (!session?.user?.id) {
      return privateJson(
        {
          success: false,
          message: 'Silakan login terlebih dahulu',
        },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id, db))) {
      return privateJson({ success: false, message: 'Akun tidak dapat mengubah notifikasi.' }, { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
    }

    let body: unknown

    try {
      body = await req.json()
    } catch {
      return privateJson(
        {
          success: false,
          message: 'Format permintaan tidak valid',
        },
        { status: 400 }
      )
    }

    const notificationId =
      body &&
      typeof body === 'object' &&
      'notificationId' in body &&
      typeof body.notificationId === 'string'
        ? body.notificationId.trim()
        : null

    if (notificationId !== null) {
      if (!notificationId) {
        return privateJson(
          {
            success: false,
            message: 'ID notifikasi tidak valid',
          },
          { status: 400 }
        )
      }

      const result = await db.notification.updateMany({
        where: {
          id: notificationId,
          userId: session.user.id,
          isRead: false,
        },
        data: {
          isRead: true,
        },
      })

      if (result.count === 0) {
        const exists = await db.notification.findFirst({
          where: {
            id: notificationId,
            userId: session.user.id,
          },
          select: {
            id: true,
          },
        })

        if (!exists) {
          return privateJson(
            {
              success: false,
              message: 'Notifikasi tidak ditemukan',
            },
            { status: 404 }
          )
        }
      }

      return privateJson({
        success: true,
        message: 'Notifikasi ditandai sudah dibaca',
      })
    }

    await db.notification.updateMany({
      where: {
        userId: session.user.id,
        isRead: false,
      },
      data: {
        isRead: true,
      },
    })

    return privateJson({
      success: true,
      message: 'Semua notifikasi ditandai sudah dibaca',
    })
  } catch (error) {
    console.error('MARK NOTIFICATION READ ERROR:', error)

    return privateJson(
      {
        success: false,
        message: 'Gagal memperbarui notifikasi',
      },
      { status: 500 }
    )
  }
  })
}
