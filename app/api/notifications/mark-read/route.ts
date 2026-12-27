import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { isActiveUser } from '@/lib/users/is-active-user'

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        {
          success: false,
          message: 'Silakan login terlebih dahulu',
        },
        { status: 401 }
      )
    }

    if (!(await isActiveUser(session.user.id))) {
      return NextResponse.json({ success: false, message: 'Akun tidak dapat mengubah notifikasi.' }, { status: 403, headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
    }

    let body: unknown

    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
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
        return NextResponse.json(
          {
            success: false,
            message: 'ID notifikasi tidak valid',
          },
          { status: 400 }
        )
      }

      const result = await prisma.notification.updateMany({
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
        const exists = await prisma.notification.findFirst({
          where: {
            id: notificationId,
            userId: session.user.id,
          },
          select: {
            id: true,
          },
        })

        if (!exists) {
          return NextResponse.json(
            {
              success: false,
              message: 'Notifikasi tidak ditemukan',
            },
            { status: 404 }
          )
        }
      }

      return NextResponse.json({
        success: true,
        message: 'Notifikasi ditandai sudah dibaca',
      })
    }

    await prisma.notification.updateMany({
      where: {
        userId: session.user.id,
        isRead: false,
      },
      data: {
        isRead: true,
      },
    })

    return NextResponse.json({
      success: true,
      message: 'Semua notifikasi ditandai sudah dibaca',
    })
  } catch (error) {
    console.error('MARK NOTIFICATION READ ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal memperbarui notifikasi',
      },
      { status: 500 }
    )
  }
}
