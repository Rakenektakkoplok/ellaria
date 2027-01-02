import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, message: 'Silakan login terlebih dahulu.' }, { status: 401 })
    }
    if (!(await isActiveUser(session.user.id, db))) {
      return NextResponse.json({ success: false, message: 'Akun tidak dapat mengakses kosmetik.' }, { status: 403 })
    }

    const frames = await db.userAvatarFrame.findMany({
      where: { userId: session.user.id },
      include: { frame: true },
      orderBy: { awardedAt: 'desc' },
    })

    return NextResponse.json(
      { success: true, data: frames },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    )
  } catch (error) {
    console.error('GET AVATAR FRAMES ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal memuat avatar frame.' }, { status: 500 })
  }
  })
}

export async function PUT(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, message: 'Silakan login terlebih dahulu.' }, { status: 401 })
    }
    const userId = session.user.id

    if (!(await isActiveUser(userId, db))) {
      return NextResponse.json({ success: false, message: 'Akun tidak dapat mengubah kosmetik.' }, { status: 403 })
    }

    let body: Record<string, unknown>
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }

    const frameId = body.frameId
    if (frameId !== null && (typeof frameId !== 'string' || !frameId.trim() || frameId.length > 191)) {
      return NextResponse.json({ success: false, message: 'Avatar frame tidak valid.' }, { status: 400 })
    }

    const result = await db.$transaction(async (tx) => {
      if (typeof frameId === 'string') {
        const owned = await tx.userAvatarFrame.findUnique({
          where: { userId_frameId: { userId, frameId } },
          select: { id: true },
        })
        if (!owned) throw new Error('FRAME_NOT_OWNED')
      }

      await tx.userAvatarFrame.updateMany({
        where: { userId },
        data: { isActive: false },
      })

      if (typeof frameId === 'string') {
        return tx.userAvatarFrame.updateMany({
          where: { userId, frameId },
          data: { isActive: true },
        })
      }
      return { count: 1 }
    })

    if (result.count !== 1) {
      return NextResponse.json({ success: false, message: 'Avatar frame tidak ditemukan di inventory.' }, { status: 404 })
    }

    return NextResponse.json({
      success: true,
      message: frameId === null ? 'Avatar frame dilepas.' : 'Avatar frame berhasil dipakai.',
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'FRAME_NOT_OWNED') {
      return NextResponse.json({ success: false, message: 'Kamu belum memiliki avatar frame ini.' }, { status: 404 })
    }
    console.error('PUT AVATAR FRAME ERROR:', error)
    return NextResponse.json({ success: false, message: 'Gagal mengubah avatar frame.' }, { status: 500 })
  }
  })
}
